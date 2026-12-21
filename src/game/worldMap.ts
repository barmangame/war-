import * as THREE from "three";
import { Sky } from "three/addons/objects/Sky.js";
import {
  BRIDGE_CROSSING_XS,
  CAPTURE_ZONES,
  groundHeightAt,
  mulberry32,
  PLAYABLE_RADIUS,
  roadFactorAt,
  TERRAIN_SIZE,
  wadiCenterZAt,
  wadiFactorAt,
} from "./terrainMath";
import type { ProceduralTextures } from "./textures";
import type { WorldBoxCollider, ZoneOwner } from "./types";

export interface ReactiveTargetHandle {
  colliderId: string;
  pivot: THREE.Group;
  plateMat: THREE.MeshStandardMaterial;
  hitAngle: number;
  hitVel: number;
  flash: number;
}

export interface DestructiblePropHandle {
  colliderId: string;
  mesh: THREE.Object3D;
  alive: boolean;
  respawnTimer: number;
}

export interface CaptureZoneVisual {
  id: "A" | "B" | "C";
  ringMat: THREE.MeshBasicMaterial;
  beaconMat: THREE.MeshBasicMaterial;
  flagMesh: THREE.Mesh;
  flagMat: THREE.MeshStandardMaterial;
}

export interface WorldMapHandle {
  colliders: WorldBoxCollider[];
  raycastMeshes: THREE.Object3D[];
  reactiveTargets: ReactiveTargetHandle[];
  destructibles: DestructiblePropHandle[];
  terrainMesh: THREE.Mesh;
  radarDish: THREE.Group;
  setZoneVisuals: (zones: Array<{ id: "A" | "B" | "C"; owner: ZoneOwner; progress: number }>) => void;
  setRangeTargetsVisible: (visible: boolean) => void;
  setThermalVisuals: (enabled: boolean) => void;
  hitTarget: (colliderId: string) => "steel" | "prop" | "none";
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

export function buildWorldMap(
  scene: THREE.Scene,
  textures: ProceduralTextures,
  isSoftwareGl: boolean
): WorldMapHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // --- 1. GOLDEN-HOUR SKY & EXPANSIVE 1400m HORIZON FOG ---
  const sky = new Sky();
  sky.scale.setScalar(2400);
  const skyUniforms = sky.material.uniforms;
  skyUniforms["turbidity"].value = 9.5;
  skyUniforms["rayleigh"].value = 3.0;
  skyUniforms["mieCoefficient"].value = 0.007;
  skyUniforms["mieDirectionalG"].value = 0.85;

  const sunElevation = 9.5;
  const sunAzimuth = -132;
  const phi = THREE.MathUtils.degToRad(90 - sunElevation);
  const theta = THREE.MathUtils.degToRad(sunAzimuth);
  const sunVec = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
  skyUniforms["sunPosition"].value.copy(sunVec);
  scene.add(sky);

  const horizonHex = 0xbe865b;
  const fogNormalDensity = isSoftwareGl ? 0.0012 : 0.00105;
  scene.background = new THREE.Color(horizonHex);
  scene.fog = new THREE.FogExp2(horizonHex, fogNormalDensity);

  // --- 2. MASSIVE 1400x1400m VERTEX-COLORED CANYON & WADI TERRAIN ---
  const segs = isSoftwareGl ? 136 : 200;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segs, segs));
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cSand = new THREE.Color(0xa67c52);
  const cRoad = new THREE.Color(0x6c4d30);
  const cWadi = new THREE.Color(0x886a4c);
  const cOasis = new THREE.Color(0x5b6b3a);
  const cOchre = new THREE.Color(0x8e522e);
  const cCliff = new THREE.Color(0x6f3521);
  const cRockDark = new THREE.Color(0x432316);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const h = groundHeightAt(x, z);
    posAttr.setY(i, h);

    const road = roadFactorAt(x, z);
    const wadi = wadiFactorAt(x, z);
    const r = Math.hypot(x, z);
    const nPatch = Math.sin(x * 0.09) * Math.cos(z * 0.1) * 0.5 + 0.5;

    cTmp.copy(cSand);
    cTmp.lerp(cOchre, nPatch * 0.3);
    cTmp.lerp(cWadi, wadi * 0.65);
    // Faint desert oasis moss near the wadi bed
    if (wadi > 0.62 && Math.abs(x) > 14) {
      cTmp.lerp(cOasis, (wadi - 0.62) * 1.1);
    }
    cTmp.lerp(cRoad, road * 0.68);

    // Terraced sandstone strata on flank hills & towering canyon rim
    if (h > 4.6 || r > PLAYABLE_RADIUS - 8) {
      const cliffT = THREE.MathUtils.clamp((h - 4.0) / 28, 0, 1);
      const strata = Math.sin(h * 1.1) * 0.5 + 0.5;
      cTmp.lerp(cCliff, cliffT * (0.62 + strata * 0.38));
      if (strata > 0.72 && h > 10) cTmp.lerp(cRockDark, 0.38);
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  terrainGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      bumpMap: textures.terrainBump,
      bumpScale: 0.22,
      roughnessMap: textures.terrainRough,
      roughness: 0.94,
      metalness: 0.02,
    })
  );

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  scene.add(terrainMesh);

  // Shared materials
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.concreteMap,
      bumpMap: textures.concreteBump,
      bumpScale: 0.05,
      roughness: 0.9,
      metalness: 0.04,
    })
  );
  const adobeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc29e74,
      bumpMap: textures.concreteBump,
      bumpScale: 0.06,
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  const adobeDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b7953,
      bumpMap: textures.concreteBump,
      bumpScale: 0.06,
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  const sandstoneWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f6241,
      bumpMap: textures.concreteBump,
      bumpScale: 0.08,
      roughness: 0.95,
      metalness: 0.02,
    })
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x524c44,
      roughness: 0.36,
      metalness: 0.8,
    })
  );
  const fuelWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4cdc0,
      bumpMap: textures.concreteBump,
      bumpScale: 0.03,
      roughness: 0.56,
      metalness: 0.28,
    })
  );
  const rustSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f4631,
      roughness: 0.72,
      metalness: 0.42,
    })
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x644930,
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  const palmLeafMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x45622e,
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
    })
  );
  const darkVoidMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x16120d }));
  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff5a36,
      emissive: 0xff3b1a,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    })
  );
  const crateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.crateMap,
      roughness: 0.88,
      metalness: 0.05,
    })
  );
  const barrelRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb53c28,
      roughness: 0.52,
      metalness: 0.45,
    })
  );
  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );

  const colliders: WorldBoxCollider[] = [];
  const raycastMeshes: THREE.Object3D[] = [terrainMesh];
  const reactiveTargets: ReactiveTargetHandle[] = [];
  const destructibles: DestructiblePropHandle[] = [];
  const captureVisuals: CaptureZoneVisual[] = [];

  const addShadowDisc = (x: number, z: number, rX: number, rZ: number) => {
    const disc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(rX, rZ)), contactShadowMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, groundHeightAt(x, z) + 0.04, z);
    scene.add(disc);
  };

  // --- 3. CAPTURE ZONES A / B / C (WAR THUNDER GROUND RINGS + FLAGPOLES!) ---
  CAPTURE_ZONES.forEach((cz) => {
    const y = groundHeightAt(cz.x, cz.z);
    const g = new THREE.Group();
    g.position.set(cz.x, y, cz.z);
    scene.add(g);

    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf4e6c8,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const ring = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(cz.radius - 0.8, cz.radius, 48)).rotateX(-Math.PI / 2),
      ringMat
    );
    ring.position.y = 0.14;
    g.add(ring);

    const innerMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe3b459,
        transparent: true,
        opacity: 0.1,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const inner = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(cz.radius - 0.8, 36)).rotateX(-Math.PI / 2),
      innerMat
    );
    inner.position.y = 0.1;
    g.add(inner);

    // Tall central flagpole with fluttering banner visible from air & ground
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.2, 16, 8)), steelMat);
    pole.position.y = 8;
    pole.castShadow = true;
    g.add(pole);

    const flagMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xefe3c8,
        roughness: 0.82,
        side: THREE.DoubleSide,
      })
    );
    const flagMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.2, 2.8, 4, 1)), flagMat);
    flagMesh.position.set(2.65, 14.3, 0);
    g.add(flagMesh);

    const capBeaconMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe4a6,
      })
    );
    const topOrb = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.75, 0)), capBeaconMat);
    topOrb.position.y = 16.8;
    g.add(topOrb);

    captureVisuals.push({
      id: cz.id,
      ringMat,
      beaconMat: capBeaconMat,
      flagMesh,
      flagMat,
    });
  });

  // --- 4. THREE TACTICAL CONCRETE BRIDGES ACROSS THE WADI (x = -210, 0, +210) ---
  for (const bx of BRIDGE_CROSSING_XS) {
    const bz = wadiCenterZAt(bx);
    const by = groundHeightAt(bx, bz);
    const halfSpanX = bx === 0 ? 9.8 : 8.2;
    const deckWidth = halfSpanX * 2;
    const bridge = new THREE.Group();
    bridge.position.set(bx, by + 0.15, bz);
    scene.add(bridge);

    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(deckWidth, 0.72, 28.5)), concreteMat);
    deck.position.y = 0.14;
    deck.receiveShadow = true;
    bridge.add(deck);
    raycastMeshes.push(deck);

    for (const side of [-1, 1]) {
      const pxOffset = side * (halfSpanX - 0.55);
      const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 1.35, 27.6)), concreteMat);
      parapet.position.set(pxOffset, 1.08, 0);
      parapet.castShadow = !isSoftwareGl;
      bridge.add(parapet);
      raycastMeshes.push(parapet);

      colliders.push({
        id: `bridge-${bx}-wall-${side < 0 ? "w" : "e"}`,
        kind: "barrier",
        x: bx + pxOffset,
        z: bz,
        halfW: 0.55,
        halfD: 13.8,
        height: 1.65,
        baseY: by,
      });

      for (const endZ of [-13.6, 13.6]) {
        const pil = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 2.3, 1.5)), sandstoneWallMat);
        pil.position.set(pxOffset, 1.48, endZ);
        pil.castShadow = !isSoftwareGl;
        bridge.add(pil);
      }
    }
  }

  // --- 5. HELPER FOR MULTI-STORY DESERT TOWN BUILDINGS ---
  const addBuilding = (
    id: string,
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    rotY = 0,
    dark = false
  ) => {
    const y = groundHeightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    scene.add(g);

    const mat = dark ? adobeDarkMat : adobeMat;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    body.position.y = h * 0.5;
    body.castShadow = !isSoftwareGl;
    body.receiveShadow = true;
    g.add(body);
    raycastMeshes.push(body);

    // Rooftop parapet trim
    const roofRim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.35, 0.55, d + 0.35)), sandstoneWallMat);
    roofRim.position.y = h + 0.15;
    g.add(roofRim);

    // Dark recessed doorway / windows
    const winW = Math.min(2.2, w * 0.24);
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(winW, Math.min(2.8, h * 0.45), 0.22)), darkVoidMat);
    door.position.set(0, Math.min(1.4, h * 0.25), d * 0.5 + 0.04);
    g.add(door);

    if (h >= 6.5) {
      for (const sx of [-w * 0.26, 0, w * 0.26]) {
        const win = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 1.5, 0.2)), darkVoidMat);
        win.position.set(sx, h * 0.7, d * 0.5 + 0.04);
        g.add(win);
        const winBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 1.5, 0.2)), darkVoidMat);
        winBack.position.set(sx, h * 0.7, -d * 0.5 - 0.04);
        g.add(winBack);
      }
    }

    // Add occasional rooftop water box or AC unit
    if (h > 5 && w > 7) {
      const box = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 1.2, 1.8)), rustSteelMat);
      box.position.set(w * 0.22, h + 0.9, -d * 0.18);
      g.add(box);
    }

    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    colliders.push({
      id,
      kind: "building",
      x,
      z,
      halfW: (w * cos + d * sin) * 0.5,
      halfD: (d * cos + w * sin) * 0.5,
      height: h + 0.5,
      baseY: y,
    });
    addShadowDisc(x, z, w * 1.4, d * 1.4);
  };

  // --- 6. LANDMARK 1: WEST DESERT TOWN / OUTPOST VILLAGE (Zone A: -225, -18) ---
  addBuilding("town-a1", -252, -38, 13, 10, 9.2, 0.08, false);
  addBuilding("town-a2", -200, -44, 14, 9, 6.8, -0.1, true);
  addBuilding("town-a3", -258, 4, 10, 14, 10.6, 0.05, true);
  addBuilding("town-a4", -244, 24, 12, 9, 5.8, 0.22, false);
  addBuilding("town-a5", -198, 16, 12, 8, 5.2, -0.15, false);
  addBuilding("town-a6", -278, -18, 12, 11, 12.2, 0.12, true);
  addBuilding("town-a7", -228, -62, 15, 10, 7.4, 0.04, false);
  addBuilding("town-a8", -188, -64, 9, 9, 6.0, -0.25, true);
  addBuilding("town-a9", -262, -62, 11, 9, 8.0, 0.18, false);
  addBuilding("town-tower", -268, -42, 5.8, 5.8, 24.0, 0.0, false);

  // --- 7. LANDMARK 2: CENTRAL RUINED FORTRESS / CITADEL (Zone B: 0, -48) ---
  const addFortWall = (id: string, x: number, z: number, w: number, d: number, h: number, rotY = 0) => {
    const y = groundHeightAt(x, z);
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), sandstoneWallMat);
    mesh.position.set(x, y + h * 0.5, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    scene.add(mesh);
    raycastMeshes.push(mesh);

    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    colliders.push({
      id,
      kind: "bunker",
      x,
      z,
      halfW: (w * cos + d * sin) * 0.5,
      halfD: (d * cos + w * sin) * 0.5,
      height: h,
      baseY: y,
    });
  };
  addFortWall("fort-nw-a", -26, -70, 18, 3.0, 5.8, 0.12);
  addFortWall("fort-nw-b", -29, -58, 3.0, 14, 4.8, 0);
  addFortWall("fort-ne-a", 26, -70, 18, 3.0, 6.0, -0.12);
  addFortWall("fort-ne-b", 29, -58, 3.0, 14, 4.6, 0);
  addFortWall("fort-sw-a", -25, -24, 15, 2.8, 4.2, -0.1);
  addFortWall("fort-se-a", 25, -24, 15, 2.8, 4.0, 0.1);
  addBuilding("fort-bastion-nw", -36, -72, 7.2, 7.2, 9.6, 0.05, true);
  addBuilding("fort-bastion-ne", 36, -72, 7.2, 7.2, 10.0, -0.05, true);

  // --- 8. LANDMARK 3: EAST FUEL DEPOT & RADAR COMMAND BASE (Zone C: 225, 14) ---
  const addFuelTank = (id: string, x: number, z: number, rad: number, h: number) => {
    const y = groundHeightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    scene.add(g);

    const cyl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rad, rad, h, 20)), fuelWhiteMat);
    cyl.position.y = h * 0.5;
    cyl.castShadow = !isSoftwareGl;
    cyl.receiveShadow = true;
    g.add(cyl);

    const stripe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rad + 0.06, rad + 0.06, 0.9, 20)), barrelRedMat);
    stripe.position.y = h * 0.7;
    g.add(stripe);

    const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rad * 0.96, rad, 0.65, 20)), steelMat);
    cap.position.y = h + 0.25;
    g.add(cap);

    raycastMeshes.push(cyl, cap);
    colliders.push({
      id,
      kind: "fueltank",
      x,
      z,
      halfW: rad,
      halfD: rad,
      height: h + 0.6,
      baseY: y,
    });
    addShadowDisc(x, z, rad * 2.5, rad * 2.5);
  };

  addFuelTank("tank-c1", 250, -8, 6.0, 9.8);
  addFuelTank("tank-c2", 268, -2, 6.0, 9.8);
  addFuelTank("tank-c3", 256, 26, 5.0, 8.2);
  addFuelTank("tank-c4", 274, 22, 5.0, 8.2);
  addFuelTank("tank-c5", 196, -12, 4.4, 7.2);
  addFuelTank("tank-c6", 194, 34, 4.8, 7.6);

  addBuilding("depot-hangar-1", 238, 46, 20, 12, 7.4, 0.08, true);
  addBuilding("depot-hangar-2", 196, 48, 16, 10, 6.2, -0.1, false);
  addBuilding("depot-ops", 242, -32, 14, 9, 8.0, 0.0, false);

  // HERO RADAR WATCHTOWER (Elevated East Command overlook)
  const towerX = 130;
  const towerZ = -108;
  const towerY = groundHeightAt(towerX, towerZ);
  const towerGroup = new THREE.Group();
  towerGroup.position.set(towerX, towerY, towerZ);
  scene.add(towerGroup);

  const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 2.4, 7.2)), concreteMat);
  plinth.position.y = 1.1;
  plinth.castShadow = !isSoftwareGl;
  plinth.receiveShadow = true;
  towerGroup.add(plinth);

  const legGeo = trackGeo(new THREE.BoxGeometry(0.48, 16, 0.48));
  for (const [lx, lz] of [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]]) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(lx * 0.85, 9.2, lz * 0.85);
    leg.rotation.z = lx > 0 ? 0.075 : -0.075;
    leg.rotation.x = lz > 0 ? -0.075 : 0.075;
    towerGroup.add(leg);
  }
  for (const dy of [6.0, 11.2, 16.4]) {
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.8 - dy * 0.06, 0.35, 4.8 - dy * 0.06)), rustSteelMat);
    deck.position.y = dy;
    towerGroup.add(deck);
  }
  const cab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.6, 2.6, 3.6)), concreteMat);
  cab.position.y = 17.8;
  towerGroup.add(cab);
  raycastMeshes.push(plinth, cab);

  const radarDish = new THREE.Group();
  radarDish.position.set(0, 20.2, 0);
  towerGroup.add(radarDish);
  radarDish.add(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.3, 0.4, 2.2, 10)), steelMat).translateY(-0.7));
  const dishBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.4, 1.05, 0.38)), rustSteelMat);
  dishBar.position.y = 0.5;
  radarDish.add(dishBar);
  const dishCurve = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.46, 0.46, 5.8, 10, 1, false, 0, Math.PI)), steelMat);
  dishCurve.rotation.z = Math.PI / 2;
  dishCurve.position.set(0, 0.5, 0.25);
  radarDish.add(dishCurve);
  const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 10, 10)), beaconMat);
  beacon.position.set(0, 1.45, 0);
  radarDish.add(beacon);

  colliders.push({
    id: "tower-main",
    kind: "tower",
    x: towerX,
    z: towerZ,
    halfW: 3.7,
    halfD: 3.7,
    height: 19,
    baseY: towerY,
  });
  addShadowDisc(towerX, towerZ, 12, 12);

  // --- 9. REINFORCED CONCRETE BUNKERS & SOUTH PROVING-GROUND BASE ---
  const addBunker = (id: string, x: number, z: number, rotY = 0) => {
    const y = groundHeightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    scene.add(g);

    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.8, 3.2, 5.2)), concreteMat);
    base.position.y = 1.4;
    base.castShadow = !isSoftwareGl;
    base.receiveShadow = true;
    g.add(base);

    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.6, 0.65, 6.0)), concreteMat);
    roof.position.y = 3.25;
    g.add(roof);
    raycastMeshes.push(base, roof);

    const slit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.0, 0.65, 0.35)), darkVoidMat);
    slit.position.set(0, 2.05, 2.58);
    g.add(slit);

    colliders.push({
      id,
      kind: "bunker",
      x,
      z,
      halfW: 4.5,
      halfD: 2.7,
      height: 3.6,
      baseY: y,
    });
    addShadowDisc(x, z, 11.5, 8.5);
  };

  addBunker("bunker-south-w", -54, 245, 0.25);
  addBunker("bunker-south-e", 54, 248, -0.25);
  addBunker("bunker-north-w", -165, -220, 0.14);
  addBunker("bunker-north-e", 165, -220, -0.14);
  addBunker("bunker-north-mid", -38, -235, 0.12);
  addBunker("bunker-north-mid-e", 38, -235, -0.12);

  // Allied Forward Hangar Shelter (beside South FOB spawn!)
  {
    const sx = 64, sz = 320;
    const sy = groundHeightAt(sx, sz);
    const g = new THREE.Group();
    g.position.set(sx, sy, sz);
    scene.add(g);
    const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.5, 0.5, 13.0)), concreteMat);
    slab.position.y = 0.2;
    slab.receiveShadow = true;
    g.add(slab);
    const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.0, 4.6, 0.4)), rustSteelMat);
    backWall.position.set(0, 2.5, -6.0);
    g.add(backWall);
    const sideWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 4.6, 12.2)), rustSteelMat);
    sideWall.position.set(4.8, 2.5, 0);
    g.add(sideWall);
    const roofCanopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.2, 0.35, 13.4)), steelMat);
    roofCanopy.position.set(0, 4.9, 0);
    roofCanopy.rotation.z = 0.04;
    g.add(roofCanopy);
    raycastMeshes.push(slab, backWall, sideWall, roofCanopy);

    colliders.push({
      id: "shelter-base",
      kind: "shelter",
      x: sx,
      z: sz,
      halfW: 5.3,
      halfD: 6.5,
      height: 5.1,
      baseY: sy,
    });
  }

  // --- 10. JERSEY BARRIERS & ROAD CHECKPOINTS (off main highways) ---
  const barrierPositions: Array<[number, number, number]> = [
    [-30, 260, 0.22], [30, 260, -0.22],
    [-32, 135, 0.25], [32, 135, -0.25],
    [-195, -5, 0.35], [-238, -28, 0.18],
    [195, 10, -0.22], [238, 12, 0.12],
    [-32, -140, 0.22], [32, -140, -0.22],
    [-42, -185, 0.28], [42, -185, -0.28],
  ];
  barrierPositions.forEach(([bx, bz, rot], idx) => {
    const by = groundHeightAt(bx, bz);
    const bar = new THREE.Group();
    bar.position.set(bx, by, bz);
    bar.rotation.y = rot;
    scene.add(bar);
    const low = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.6, 0.65, 1.0)), concreteMat);
    low.position.y = 0.3;
    bar.add(low);
    const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.55, 0.72, 0.56)), concreteMat);
    top.position.y = 0.92;
    bar.add(top);
    raycastMeshes.push(low, top);

    colliders.push({
      id: `barrier-${idx}`,
      kind: "barrier",
      x: bx,
      z: bz,
      halfW: 2.3,
      halfD: 0.65,
      height: 1.35,
      baseY: by,
    });
  });

  // --- 11. REACTIVE PROVING-GROUND TARGETS (South range lane, visible in range mode only) ---
  const rangeTargetsGroup = new THREE.Group();
  scene.add(rangeTargetsGroup);
  const rangeTargetBaseHeights = new Map<string, number>();

  const targetCoords: Array<[number, number, number, number]> = [
    [0, 282, 0, 1.0],
    [-12, 266, 0.12, 1.15],
    [12, 264, -0.14, 1.15],
    [0, 246, 0, 1.3],
    [-28, 268, 0.28, 1.2],
    [28, 268, -0.28, 1.2],
  ];
  targetCoords.forEach(([tx, tz, rot, scale], idx) => {
    const ty = groundHeightAt(tx, tz);
    const base = new THREE.Group();
    base.position.set(tx, ty, tz);
    base.rotation.y = rot;
    rangeTargetsGroup.add(base);

    const plinthMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8 * scale, 0.55, 1.4)), concreteMat);
    plinthMesh.position.y = 0.25;
    base.add(plinthMesh);

    const pivot = new THREE.Group();
    pivot.position.set(0, 0.5, 0);
    base.add(pivot);

    const plateMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.targetMap,
        emissive: 0xff6a1a,
        emissiveIntensity: 0,
        roughness: 0.42,
        metalness: 0.62,
      })
    );
    const plate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.6 * scale, 2.8 * scale, 0.28)),
      [steelMat, steelMat, steelMat, steelMat, plateMat, steelMat]
    );
    plate.position.y = 1.4 * scale;
    pivot.add(plate);
    raycastMeshes.push(plinthMesh, plate);

    const strutGeo = trackGeo(new THREE.BoxGeometry(0.18, 1.4 * scale, 0.22));
    for (const sx of [-0.7 * scale, 0.7 * scale]) {
      const s = new THREE.Mesh(strutGeo, rustSteelMat);
      s.position.set(sx, 0.7 * scale, -0.28);
      s.rotation.x = 0.35;
      pivot.add(s);
    }

    const id = `target-${idx}`;
    const fullH = 3.3 * scale;
    rangeTargetBaseHeights.set(id, fullH);
    colliders.push({
      id,
      kind: "target",
      x: tx,
      z: tz,
      halfW: 1.45 * scale,
      halfD: 0.45,
      height: fullH,
      baseY: ty,
      reactiveTarget: true,
    });
    reactiveTargets.push({
      colliderId: id,
      pivot,
      plateMat,
      hitAngle: 0,
      hitVel: 0,
      flash: 0,
    });
  });

  // --- 12. DESTRUCTIBLE SUPPLY CRATES & FUEL BARRELS ACROSS ALL SECTORS ---
  const propClusters: Array<{ kind: "crate" | "barrel"; x: number; z: number }> = [
    { kind: "barrel", x: -14, z: 288 }, { kind: "barrel", x: -15.2, z: 287.5 },
    { kind: "crate", x: 14, z: 290 }, { kind: "crate", x: 15.3, z: 290.5 },
    { kind: "barrel", x: -214, z: -26 }, { kind: "crate", x: -234, z: -6 },
    { kind: "barrel", x: -235.2, z: -5.5 }, { kind: "crate", x: -216, z: 4 },
    { kind: "barrel", x: 212, z: 6 }, { kind: "barrel", x: 213.2, z: 6.5 },
    { kind: "crate", x: 234, z: 24 }, { kind: "crate", x: 235.3, z: 24.5 },
    { kind: "barrel", x: -12, z: -34 }, { kind: "barrel", x: 12, z: -34 },
    { kind: "crate", x: 14, z: -62 }, { kind: "barrel", x: -14, z: -62 },
  ];
  const crateGeo = trackGeo(new THREE.BoxGeometry(1.18, 1.18, 1.18));
  const barrelGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 1.25, 12));
  propClusters.forEach((p, idx) => {
    const py = groundHeightAt(p.x, p.z);
    const id = `${p.kind}-${idx}`;
    const mesh =
      p.kind === "crate"
        ? new THREE.Mesh(crateGeo, crateMat)
        : new THREE.Mesh(barrelGeo, barrelRedMat);
    mesh.position.set(p.x, py + (p.kind === "crate" ? 0.59 : 0.62), p.z);
    mesh.rotation.y = (idx * 1.17) % Math.PI;
    scene.add(mesh);
    raycastMeshes.push(mesh);
    addShadowDisc(p.x, p.z, p.kind === "crate" ? 2.2 : 1.7, p.kind === "crate" ? 2.2 : 1.7);

    colliders.push({
      id,
      kind: p.kind,
      x: p.x,
      z: p.z,
      halfW: p.kind === "crate" ? 0.62 : 0.45,
      halfD: p.kind === "crate" ? 0.62 : 0.45,
      height: 1.28,
      baseY: py,
      destructible: true,
    });
    destructibles.push({
      colliderId: id,
      mesh,
      alive: true,
      respawnTimer: 0,
    });
  });

  // --- 13. DESERT TELEGRAPH POLES ALONG MAIN CENTRAL HIGHWAY ---
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 7.2, 6));
  const crossGeo = trackGeo(new THREE.BoxGeometry(2.2, 0.14, 0.14));
  const poleInst = new THREE.InstancedMesh(poleGeo, woodMat, 34);
  const crossInst = new THREE.InstancedMesh(crossGeo, woodMat, 34);
  const dummy = new THREE.Object3D();
  let pIdx = 0;
  for (let z = -290; z <= 310 && pIdx < 34; z += 18) {
    if (Math.abs(z - wadiCenterZAt(13.5)) < 18) continue;
    const px = 13.5;
    const py = groundHeightAt(px, z);
    dummy.position.set(px, py + 3.6, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(pIdx, dummy.matrix);
    dummy.position.set(px, py + 6.7, z);
    dummy.updateMatrix();
    crossInst.setMatrixAt(pIdx, dummy.matrix);
    pIdx++;
  }
  poleInst.count = pIdx;
  crossInst.count = pIdx;
  poleInst.instanceMatrix.needsUpdate = true;
  crossInst.instanceMatrix.needsUpdate = true;
  scene.add(poleInst, crossInst);

  // --- 14. OASIS DATE PALM TREES ALONG THE WADI & WEST VILLAGE ---
  const palmCount = 72;
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.36, 7.5, 6));
  const frondGeo = trackGeo(new THREE.ConeGeometry(2.4, 2.2, 6));
  const trunkInst = new THREE.InstancedMesh(trunkGeo, woodMat, palmCount);
  const frondInst = new THREE.InstancedMesh(frondGeo, palmLeafMat, palmCount);
  const rand = mulberry32(4207);
  let tPlaced = 0;
  for (let attempt = 0; attempt < 420 && tPlaced < palmCount; attempt++) {
    const px = (rand() - 0.5) * 780;
    const nearWadi = Math.abs(px) > 18 && Math.abs(px + 210) > 18 && Math.abs(px - 210) > 18;
    const pz = nearWadi
      ? wadiCenterZAt(px) + (rand() - 0.5) * 24
      : -18 + (rand() - 0.5) * 72;
    if (!nearWadi && Math.abs(px + 225) > 48) continue;
    if (roadFactorAt(px, pz) > 0.25) continue;
    const py = groundHeightAt(px, pz);
    const sc = 0.8 + rand() * 0.56;
    const lean = (rand() - 0.5) * 0.14;
    dummy.position.set(px, py + 3.6 * sc, pz);
    dummy.rotation.set(lean, rand() * Math.PI * 2, lean * 0.6);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(tPlaced, dummy.matrix);

    dummy.position.set(px + Math.sin(lean) * 1.2, py + 7.2 * sc, pz);
    dummy.scale.set(sc * 1.25, sc * 0.72, sc * 1.25);
    dummy.updateMatrix();
    frondInst.setMatrixAt(tPlaced, dummy.matrix);
    tPlaced++;
  }
  trunkInst.count = tPlaced;
  frondInst.count = tPlaced;
  trunkInst.instanceMatrix.needsUpdate = true;
  frondInst.instanceMatrix.needsUpdate = true;
  scene.add(trunkInst, frondInst);

  // --- 15. EXPANSIVE INSTANCED DESERT BOULDERS & SCRUB BUSHES ACROSS 1400m ---
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 1));
  {
    const rp = rockGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const vx = rp.getX(i);
      const vy = rp.getY(i);
      const vz = rp.getZ(i);
      const n = 0.8 + Math.sin(vx * 3.1 + vz * 2.4) * 0.16 + Math.cos(vy * 4.2) * 0.1;
      rp.setXYZ(i, vx * n, vy * n * 0.74, vz * n);
    }
    rockGeo.computeVertexNormals();
  }
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.04,
      bumpMap: textures.concreteBump,
      bumpScale: 0.08,
    })
  );
  const rockCount = isSoftwareGl ? 170 : 280;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const rockTint = new THREE.Color();
  let placed = 0;
  for (let attempt = 0; attempt < 1200 && placed < rockCount; attempt++) {
    const angle = rand() * Math.PI * 2;
    const rad = 38 + rand() * 455;
    const rx = Math.cos(angle) * rad;
    const rz = Math.sin(angle) * rad;
    if (roadFactorAt(rx, rz) > 0.22) continue;
    if (Math.hypot(rx, rz - 315) < 55) continue;
    if (CAPTURE_ZONES.some((cz) => Math.hypot(rx - cz.x, rz - cz.z) < cz.radius + 10)) continue;
    const ry = groundHeightAt(rx, rz);
    const s = 1.0 + rand() * 4.4;
    dummy.position.set(rx, ry + s * 0.25, rz);
    dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
    dummy.scale.set(s * (0.9 + rand() * 0.4), s * (0.7 + rand() * 0.6), s * (0.85 + rand() * 0.4));
    dummy.updateMatrix();
    rocks.setMatrixAt(placed, dummy.matrix);
    const shade = 0.7 + rand() * 0.36;
    rockTint.setRGB(0.6 * shade, 0.36 * shade, 0.22 * shade);
    rocks.setColorAt(placed, rockTint);
    placed++;
  }
  rocks.count = placed;
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  scene.add(rocks);

  const scrubGeo = trackGeo(new THREE.IcosahedronGeometry(0.62, 0));
  const scrubMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
      flatShading: true,
    })
  );
  const scrubCount = isSoftwareGl ? 190 : 300;
  const scrubs = new THREE.InstancedMesh(scrubGeo, scrubMat, scrubCount);
  let sPlaced = 0;
  for (let attempt = 0; attempt < 1250 && sPlaced < scrubCount; attempt++) {
    const angle = rand() * Math.PI * 2;
    const rad = 28 + rand() * 440;
    const sx = Math.cos(angle) * rad;
    const sz = Math.sin(angle) * rad;
    if (roadFactorAt(sx, sz) > 0.2) continue;
    const sy = groundHeightAt(sx, sz);
    const s = 0.7 + rand() * 1.3;
    dummy.position.set(sx, sy + s * 0.26, sz);
    dummy.rotation.set(rand() * 0.3, rand() * Math.PI * 2, rand() * 0.3);
    dummy.scale.set(s * 1.3, s * 0.68, s * 1.2);
    dummy.updateMatrix();
    scrubs.setMatrixAt(sPlaced, dummy.matrix);
    const gShade = 0.76 + rand() * 0.34;
    rockTint.setRGB(0.3 * gShade, 0.34 * gShade, 0.17 * gShade);
    scrubs.setColorAt(sPlaced, rockTint);
    sPlaced++;
  }
  scrubs.count = sPlaced;
  scrubs.instanceMatrix.needsUpdate = true;
  if (scrubs.instanceColor) scrubs.instanceColor.needsUpdate = true;
  scrubs.computeBoundingSphere();
  scene.add(scrubs);

  return {
    colliders,
    raycastMeshes,
    reactiveTargets,
    destructibles,
    terrainMesh,
    radarDish,
    setZoneVisuals: (zones) => {
      for (let i = 0; i < captureVisuals.length; i++) {
        const vis = captureVisuals[i];
        const st = zones.find((z) => z.id === vis.id);
        if (!st) continue;
        const hex =
          st.owner === "ally" ? 0x45d68a : st.owner === "enemy" ? 0xff4b38 : 0xf4e6c8;
        vis.ringMat.color.setHex(hex);
        vis.beaconMat.color.setHex(hex);
        vis.flagMat.color.setHex(hex);
      }
    },
    setRangeTargetsVisible: (visible: boolean) => {
      rangeTargetsGroup.visible = visible;
      for (const [id, fullH] of rangeTargetBaseHeights) {
        const col = colliders.find((c) => c.id === id);
        if (col) col.height = visible ? fullH : -10;
      }
    },
    setThermalVisuals: (enabled: boolean) => {
      sky.visible = !enabled;
      const bgHex = enabled ? 0x10171d : horizonHex;
      if (scene.background instanceof THREE.Color) {
        scene.background.setHex(bgHex);
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.setHex(bgHex);
        scene.fog.density = enabled ? 0.00075 : fogNormalDensity;
      }
      terrainMat.color.setHex(enabled ? 0x2d3a46 : 0xffffff);
      adobeMat.color.setHex(enabled ? 0x3a4856 : 0xc29e74);
      adobeDarkMat.color.setHex(enabled ? 0x2c3744 : 0x9b7953);
      sandstoneWallMat.color.setHex(enabled ? 0x384654 : 0x8f6241);
      rockMat.color.setHex(enabled ? 0x465463 : 0xffffff);
      scrubMat.color.setHex(enabled ? 0x384b52 : 0xffffff);
    },
    hitTarget: (colliderId: string) => {
      const rt = reactiveTargets.find((t) => t.colliderId === colliderId);
      if (rt) {
        rt.hitVel = -7.2;
        rt.flash = 1.0;
        return "steel";
      }
      const dp = destructibles.find((d) => d.colliderId === colliderId && d.alive);
      if (dp) {
        dp.alive = false;
        dp.respawnTimer = 6.5;
        dp.mesh.visible = false;
        const col = colliders.find((c) => c.id === colliderId);
        if (col) col.height = -10;
        return "prop";
      }
      return "none";
    },
    update: (dt: number, elapsed: number) => {
      radarDish.rotation.y += dt * 0.85;
      beaconMat.emissiveIntensity = 1.4 + Math.sin(elapsed * 3.8) * 1.1;

      // Gentle breeze rippling capture zone flags
      for (let i = 0; i < captureVisuals.length; i++) {
        captureVisuals[i].flagMesh.rotation.y = Math.sin(elapsed * 2.4 + i * 1.3) * 0.22;
      }

      for (let i = 0; i < reactiveTargets.length; i++) {
        const t = reactiveTargets[i];
        if (Math.abs(t.hitAngle) > 0.001 || Math.abs(t.hitVel) > 0.001) {
          t.hitVel += (-t.hitAngle * 24 - t.hitVel * 4.5) * dt;
          t.hitAngle = Math.max(-1.35, Math.min(0.25, t.hitAngle + t.hitVel * dt));
          t.pivot.rotation.x = t.hitAngle;
        }
        if (t.flash > 0) {
          t.flash = Math.max(0, t.flash - dt * 3.2);
          t.plateMat.emissiveIntensity = t.flash * 2.8;
        }
      }

      for (let i = 0; i < destructibles.length; i++) {
        const d = destructibles[i];
        if (!d.alive) {
          d.respawnTimer -= dt;
          if (d.respawnTimer <= 0) {
            d.alive = true;
            d.mesh.visible = true;
            const col = colliders.find((c) => c.id === d.colliderId);
            if (col) col.height = 1.28;
          }
        }
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
