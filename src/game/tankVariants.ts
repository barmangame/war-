import * as THREE from "three";
import { buildTankModel, type TankModelRig } from "./tankModel";
import type { ProceduralTextures } from "./textures";
import type { TankId } from "./types";

interface TankVariantBlueprint {
  name: string;
  armorKey: "armorSand" | "armorSlate" | "armorPine" | "armorOliveTech" | "armorHex";
  decalKey: "decalV28" | "decalK88" | "decalS152" | "decalZ30" | "decalT95";
  darkHex: number;
  barrelHex: number;
  tarpHex: number;
  hullWidth: number;
  hullLength: number;
  hullHeight: number;
  frontGlacisY: number;
  trackSpanX: number;
  trackWidth: number;
  wheelCount: number;
  wheelRadius: number;
  turretStyle: "light" | "heavy" | "casemate" | "spaag" | "stealth_mbt";
  twinBarrels?: boolean;
  barrelProfile: Array<[number, number]>;
  muzzleZ: number;
  muzzleBrake: [number, number, number]; // width, height, length
  gunPivotPos: [number, number, number];
  turretPos: [number, number, number];
  ejectPos: [number, number, number];
}

const BLUEPRINTS: Record<Exclude<TankId, "m74">, TankVariantBlueprint> = {
  vanguard: {
    name: "V28_Lynx_LightTank",
    armorKey: "armorSand",
    decalKey: "decalV28",
    darkHex: 0x524838,
    barrelHex: 0x625a4d,
    tarpHex: 0x6e6248,
    hullWidth: 2.02,
    hullLength: 5.9,
    hullHeight: 1.08,
    frontGlacisY: 0.72,
    trackSpanX: 1.32,
    trackWidth: 0.5,
    wheelCount: 6,
    wheelRadius: 0.31,
    turretStyle: "light",
    barrelProfile: [
      [0.045, 0.0],
      [0.125, 0.0],
      [0.12, 0.55],
      [0.088, 0.62],
      [0.082, 1.5],
      [0.125, 1.58],
      [0.125, 2.02],
      [0.072, 2.1],
      [0.064, 4.22],
      [0.095, 4.28],
      [0.095, 4.44],
      [0.045, 4.44],
    ],
    muzzleZ: -4.55,
    muzzleBrake: [0.22, 0.17, 0.32],
    gunPivotPos: [0, 0.44, -1.18],
    turretPos: [0, 1.28, -0.18],
    ejectPos: [0.68, 0.88, 1.0],
  },
  kodiak: {
    name: "K88_Bastion_HeavyTank",
    armorKey: "armorSlate",
    decalKey: "decalK88",
    darkHex: 0x323638,
    barrelHex: 0x45494c,
    tarpHex: 0x42473e,
    hullWidth: 2.74,
    hullLength: 7.45,
    hullHeight: 1.46,
    frontGlacisY: 1.06,
    trackSpanX: 1.76,
    trackWidth: 0.78,
    wheelCount: 8,
    wheelRadius: 0.4,
    turretStyle: "heavy",
    barrelProfile: [
      [0.075, 0.0],
      [0.23, 0.0],
      [0.225, 0.78],
      [0.17, 0.86],
      [0.16, 2.15],
      [0.24, 2.25],
      [0.24, 2.95],
      [0.142, 3.05],
      [0.132, 5.2],
      [0.175, 5.28],
      [0.175, 5.45],
      [0.08, 5.65],
    ],
    muzzleZ: -5.85,
    muzzleBrake: [0.44, 0.32, 0.56],
    gunPivotPos: [0, 0.68, -1.62],
    turretPos: [0, 1.72, -0.02],
    ejectPos: [1.02, 1.32, 1.45],
  },
  strider: {
    name: "S152_Hammer_TankDestroyer",
    armorKey: "armorPine",
    decalKey: "decalS152",
    darkHex: 0x323b2c,
    barrelHex: 0x4a463c,
    tarpHex: 0x5c533c,
    hullWidth: 2.52,
    hullLength: 6.9,
    hullHeight: 1.34,
    frontGlacisY: 0.96,
    trackSpanX: 1.62,
    trackWidth: 0.68,
    wheelCount: 6,
    wheelRadius: 0.38,
    turretStyle: "casemate",
    barrelProfile: [
      [0.105, 0.0],
      [0.28, 0.0],
      [0.275, 0.72],
      [0.21, 0.8],
      [0.2, 2.85],
      [0.245, 2.92],
      [0.245, 3.45],
      [0.195, 3.52],
      [0.185, 3.92],
      [0.115, 4.18],
    ],
    muzzleZ: -4.45,
    muzzleBrake: [0.56, 0.42, 0.68],
    gunPivotPos: [0, 0.68, -1.92],
    turretPos: [0, 1.54, 0.25],
    ejectPos: [0.9, 1.38, 1.2],
  },
  z30: {
    name: "Z30_Raad_SPAAG",
    armorKey: "armorOliveTech",
    decalKey: "decalZ30",
    darkHex: 0x353b31,
    barrelHex: 0x2c2f2d,
    tarpHex: 0x525744,
    hullWidth: 2.26,
    hullLength: 6.35,
    hullHeight: 1.18,
    frontGlacisY: 0.84,
    trackSpanX: 1.46,
    trackWidth: 0.54,
    wheelCount: 6,
    wheelRadius: 0.34,
    turretStyle: "spaag",
    twinBarrels: true,
    barrelProfile: [
      [0.025, 0.0],
      [0.072, 0.0],
      [0.07, 0.65],
      [0.056, 0.72],
      [0.054, 1.75],
      [0.044, 1.82],
      [0.042, 3.35],
      [0.062, 3.42],
      [0.062, 3.68],
      [0.028, 3.74],
    ],
    muzzleZ: -3.85,
    muzzleBrake: [0.12, 0.12, 0.22],
    gunPivotPos: [0, 0.54, -1.1],
    turretPos: [0, 1.38, -0.05],
    ejectPos: [0.95, 0.92, 0.9],
  },
  t95: {
    name: "T95_Shahab_StealthMBT",
    armorKey: "armorHex",
    decalKey: "decalT95",
    darkHex: 0x37342d,
    barrelHex: 0x4b473e,
    tarpHex: 0x494e3f,
    hullWidth: 2.66,
    hullLength: 7.35,
    hullHeight: 1.32,
    frontGlacisY: 0.94,
    trackSpanX: 1.68,
    trackWidth: 0.72,
    wheelCount: 7,
    wheelRadius: 0.38,
    turretStyle: "stealth_mbt",
    barrelProfile: [
      [0.072, 0.0],
      [0.21, 0.0],
      [0.205, 0.85],
      [0.16, 0.94],
      [0.155, 2.3],
      [0.23, 2.4],
      [0.23, 3.15],
      [0.145, 3.25],
      [0.135, 5.42],
      [0.175, 5.5],
      [0.175, 5.66],
      [0.075, 5.85],
    ],
    muzzleZ: -5.95,
    muzzleBrake: [0.4, 0.3, 0.52],
    gunPivotPos: [0, 0.58, -1.62],
    turretPos: [0, 1.56, -0.08],
    ejectPos: [1.05, 1.24, 1.38],
  },
};

export function buildTankById(id: TankId, textures: ProceduralTextures): TankModelRig {
  if (id === "m74") {
    return buildTankModel(textures);
  }
  return buildVariantRig(BLUEPRINTS[id], textures);
}

function buildVariantRig(bp: TankVariantBlueprint, textures: ProceduralTextures): TankModelRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const trackMapL = textures.trackMap.clone();
  trackMapL.needsUpdate = true;
  trackMapL.repeat.set(1, 14);
  const trackBumpL = textures.trackBump.clone();
  trackBumpL.needsUpdate = true;
  trackBumpL.repeat.set(1, 14);

  const trackMapR = textures.trackMap.clone();
  trackMapR.needsUpdate = true;
  trackMapR.repeat.set(1, 14);
  const trackBumpR = textures.trackBump.clone();
  trackBumpR.needsUpdate = true;
  trackBumpR.repeat.set(1, 14);
  disposables.push(trackMapL, trackBumpL, trackMapR, trackBumpR);

  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures[bp.armorKey],
      bumpMap: textures.armorBump,
      bumpScale: 0.032,
      roughnessMap: textures.armorRough,
      roughness: 0.86,
      metalness: 0.24,
    })
  );
  const armorDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: bp.darkHex,
      bumpMap: textures.armorBump,
      bumpScale: 0.025,
      roughness: 0.78,
      metalness: 0.35,
    })
  );
  const eraMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.eraMap,
      bumpMap: textures.armorBump,
      bumpScale: 0.022,
      roughness: 0.72,
      metalness: 0.28,
    })
  );
  const gunmetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x383734,
      roughness: 0.3,
      metalness: 0.86,
    })
  );
  const barrelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: bp.barrelHex,
      roughness: 0.34,
      metalness: 0.72,
    })
  );
  const chromeSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbcb7ad,
      roughness: 0.2,
      metalness: 0.92,
    })
  );
  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e1d1b,
      roughness: 0.95,
      metalness: 0.04,
    })
  );
  const tarpMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: bp.tarpHex,
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  const rustTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b452f,
      roughness: 0.78,
      metalness: 0.32,
    })
  );
  const opticGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e4c5c,
      emissive: 0x0a2e38,
      emissiveIntensity: 0.7,
      roughness: 0.06,
      metalness: 0.25,
      clearcoat: 1.0,
    })
  );
  const gunnerAmberGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd98a29,
      emissive: 0x6b3a08,
      emissiveIntensity: 0.65,
      roughness: 0.05,
      metalness: 0.35,
      clearcoat: 1.0,
    })
  );
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff2d2,
      emissive: 0xffd280,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    })
  );
  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x771c15,
      emissive: 0xff2b1c,
      emissiveIntensity: 0.6,
      roughness: 0.22,
    })
  );
  const heatGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x221a14,
      emissive: 0xff5a12,
      emissiveIntensity: 0.0,
      roughness: 0.4,
      metalness: 0.7,
    })
  );
  const boreDarkMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x080706 }));
  const trackMatL = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: trackMapL,
      bumpMap: trackBumpL,
      bumpScale: 0.05,
      roughness: 0.92,
      metalness: 0.22,
    })
  );
  const trackMatR = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: trackMapR,
      bumpMap: trackBumpR,
      bumpScale: 0.05,
      roughness: 0.92,
      metalness: 0.22,
    })
  );
  const decalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures[bp.decalKey],
      transparent: true,
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    })
  );

  const shadowMesh = (mesh: THREE.Mesh, cast = true, receive = true) => {
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  };

  const root = new THREE.Group();
  root.name = bp.name;

  const contactShadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(bp.hullWidth + bp.trackWidth * 2 + 2.4, bp.hullLength + 1.8)),
    shadowMat
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.03, 0.1);
  root.add(contactShadow);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // --- 1. CUSTOM BEVELED HULL SILHOUETTE ---
  const halfL = bp.hullLength * 0.5;
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-halfL + 0.15, 0.38);
  hullShape.lineTo(-halfL + 0.72, 0.16);
  hullShape.lineTo(halfL - 0.68, 0.16);
  hullShape.lineTo(halfL - 0.12, 0.52);
  hullShape.lineTo(halfL, bp.hullHeight - 0.14);
  hullShape.lineTo(halfL - 0.62, bp.hullHeight);
  hullShape.lineTo(-halfL + 1.35, bp.hullHeight);
  hullShape.lineTo(-halfL, bp.frontGlacisY);
  hullShape.lineTo(-halfL + 0.15, 0.38);

  const hullGeo = trackGeo(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: bp.hullWidth,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.06,
      bevelThickness: 0.06,
    })
  );
  hullGeo.translate(0, 0, -bp.hullWidth * 0.5);
  hullGeo.rotateY(-Math.PI / 2);
  hullGeo.computeVertexNormals();
  const hullMesh = shadowMesh(new THREE.Mesh(hullGeo, armorMat));
  hullMesh.position.y = 0.24;
  bodyGroup.add(hullMesh);

  // Rear engine deck louvers
  const deckY = bp.hullHeight + 0.28;
  const grilleGeo = trackGeo(new THREE.BoxGeometry(bp.hullWidth * 0.78, 0.08, bp.hullLength * 0.26));
  const grille = shadowMesh(new THREE.Mesh(grilleGeo, armorDarkMat));
  grille.position.set(0, deckY, halfL * 0.56);
  bodyGroup.add(grille);

  const exhaustLeft = new THREE.Object3D();
  exhaustLeft.position.set(-bp.hullWidth * 0.34, bp.hullHeight * 0.75 + 0.2, halfL + 0.24);
  bodyGroup.add(exhaustLeft);
  const exhaustRight = new THREE.Object3D();
  exhaustRight.position.set(bp.hullWidth * 0.34, bp.hullHeight * 0.75 + 0.2, halfL + 0.24);
  bodyGroup.add(exhaustRight);

  const exPipeGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.095, 0.32, 12));
  exPipeGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(exPipeGeo, gunmetalMat);
    pipe.position.set(side * bp.hullWidth * 0.34, bp.hullHeight * 0.75 + 0.2, halfL + 0.14);
    bodyGroup.add(pipe);
  }

  // Headlights & brake lights
  const lampGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 12));
  lampGeo.rotateX(Math.PI / 2);
  const tailGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.1, 0.07));
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(lampGeo, headlightMat);
    lamp.position.set(side * bp.hullWidth * 0.42, bp.frontGlacisY + 0.32, -halfL + 0.05);
    bodyGroup.add(lamp);
    const tail = new THREE.Mesh(tailGeo, brakeLightMat);
    tail.position.set(side * bp.hullWidth * 0.42, bp.hullHeight * 0.72 + 0.25, halfL + 0.06);
    bodyGroup.add(tail);
  }

  // Front hull tow shackles + armored cable bar (adds rugged tank realism to every vehicle)
  const shackleGeo = trackGeo(new THREE.TorusGeometry(0.11, 0.032, 6, 12));
  for (const side of [-1, 1]) {
    const sh = shadowMesh(new THREE.Mesh(shackleGeo, gunmetalMat));
    sh.position.set(side * bp.hullWidth * 0.32, 0.56, -halfL + 0.06);
    sh.rotation.y = Math.PI / 2;
    bodyGroup.add(sh);
  }
  const towCable = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.03, 0.03, bp.hullWidth * 0.68, 8)).rotateZ(Math.PI / 2),
    chromeSteelMat
  );
  towCable.position.set(0, 0.56, -halfL + 0.02);
  bodyGroup.add(towCable);

  // Extra hull flavor by vehicle class
  if (bp.turretStyle === "heavy" || bp.turretStyle === "stealth_mbt") {
    // Bolted spare track links or ERA glacis bricks + twin rear fuel drums
    if (bp.turretStyle === "stealth_mbt") {
      const eraGlacisGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.14, 0.34));
      for (const gx of [-0.72, -0.24, 0.24, 0.72]) {
        const brick = shadowMesh(new THREE.Mesh(eraGlacisGeo, eraMat));
        brick.position.set(gx, bp.frontGlacisY + 0.18, -halfL + 0.55);
        brick.rotation.x = 0.22;
        bodyGroup.add(brick);
      }
    } else {
      const spareLinkGeo = trackGeo(new THREE.BoxGeometry(bp.hullWidth * 0.62, 0.14, 0.28));
      const spareLink = shadowMesh(new THREE.Mesh(spareLinkGeo, gunmetalMat));
      spareLink.position.set(0, bp.frontGlacisY + 0.12, -halfL + 0.22);
      spareLink.rotation.x = 0.28;
      bodyGroup.add(spareLink);
    }

    const drumGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.92, 16));
    drumGeo.rotateZ(Math.PI / 2);
    for (const side of [-1, 1]) {
      const d = shadowMesh(new THREE.Mesh(drumGeo, rustTrimMat));
      d.position.set(side * 0.72, deckY + 0.14, halfL + 0.12);
      bodyGroup.add(d);
    }
  } else if (bp.turretStyle === "light" || bp.turretStyle === "spaag") {
    // Front glacis reactive vane & spare road wheel / optical sensor strip
    const spareWheel = shadowMesh(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 16)), rubberMat)
    );
    spareWheel.position.set(0.32, bp.frontGlacisY + 0.38, -halfL + 0.56);
    spareWheel.rotation.x = 0.18;
    bodyGroup.add(spareWheel);
  } else {
    // Side cylindrical auxiliary fuel tanks for the S-152 assault TD
    const tankGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 1.35, 14));
    tankGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const ft = shadowMesh(new THREE.Mesh(tankGeo, rustTrimMat));
      ft.position.set(side * (bp.hullWidth * 0.5 + 0.22), deckY - 0.08, halfL * 0.45);
      bodyGroup.add(ft);
    }
  }

  // --- 2. TRACKS, WHEELS & FENDERS ---
  const wheelMeshes: THREE.Object3D[] = [];
  const wheelTireGeo = trackGeo(
    new THREE.CylinderGeometry(bp.wheelRadius, bp.wheelRadius, bp.trackWidth * 0.82, 18)
  );
  wheelTireGeo.rotateZ(Math.PI / 2);
  const wheelRimGeo = trackGeo(
    new THREE.CylinderGeometry(bp.wheelRadius * 0.72, bp.wheelRadius * 0.72, bp.trackWidth * 0.88, 14)
  );
  wheelRimGeo.rotateZ(Math.PI / 2);

  const trackShape = new THREE.Shape();
  trackShape.moveTo(-halfL + 0.7, 0.02);
  trackShape.lineTo(halfL - 0.7, 0.02);
  trackShape.lineTo(halfL - 0.04, bp.wheelRadius * 2 + 0.05);
  trackShape.lineTo(halfL - 0.18, bp.wheelRadius * 2 + 0.36);
  trackShape.lineTo(-halfL + 0.18, bp.wheelRadius * 2 + 0.36);
  trackShape.lineTo(-halfL + 0.04, bp.wheelRadius * 2 + 0.05);
  trackShape.lineTo(-halfL + 0.7, 0.02);

  const trackHole = new THREE.Path();
  trackHole.moveTo(-halfL + 0.78, 0.14);
  trackHole.lineTo(halfL - 0.78, 0.14);
  trackHole.lineTo(halfL - 0.18, bp.wheelRadius * 2 + 0.08);
  trackHole.lineTo(halfL - 0.28, bp.wheelRadius * 2 + 0.24);
  trackHole.lineTo(-halfL + 0.28, bp.wheelRadius * 2 + 0.24);
  trackHole.lineTo(-halfL + 0.18, bp.wheelRadius * 2 + 0.08);
  trackHole.lineTo(-halfL + 0.78, 0.14);
  trackShape.holes.push(trackHole);

  const beltGeo = trackGeo(
    new THREE.ExtrudeGeometry(trackShape, {
      depth: bp.trackWidth,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.015,
      bevelThickness: 0.015,
    })
  );
  beltGeo.translate(0, 0, -bp.trackWidth * 0.5);
  beltGeo.rotateY(-Math.PI / 2);
  {
    const pos = beltGeo.attributes.position;
    const uv = beltGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(
        i,
        pos.getX(i) * 1.45 + 0.5,
        Math.atan2(pos.getY(i) - 0.55, pos.getZ(i)) / (Math.PI * 2) + 0.5
      );
    }
    uv.needsUpdate = true;
  }

  const fenderGeo = trackGeo(new THREE.BoxGeometry(bp.trackWidth + 0.18, 0.09, bp.hullLength + 0.1));
  const skirtGeo = trackGeo(new THREE.BoxGeometry(0.11, bp.turretStyle === "heavy" ? 0.62 : 0.42, bp.hullLength * 0.88));

  for (const side of [-1, 1]) {
    const xPos = side * bp.trackSpanX;
    const belt = shadowMesh(new THREE.Mesh(beltGeo, side === -1 ? trackMatL : trackMatR));
    belt.position.set(xPos, 0.01, 0);
    bodyGroup.add(belt);

    const spanZ = bp.hullLength - 1.85;
    for (let i = 0; i < bp.wheelCount; i++) {
      const t = bp.wheelCount > 1 ? i / (bp.wheelCount - 1) : 0.5;
      const zW = -spanZ * 0.5 + t * spanZ;
      const wg = new THREE.Group();
      wg.position.set(xPos, bp.wheelRadius + 0.04, zW);
      wg.add(shadowMesh(new THREE.Mesh(wheelTireGeo, bp.turretStyle === "heavy" ? gunmetalMat : rubberMat), true, false));
      wg.add(new THREE.Mesh(wheelRimGeo, armorMat));
      bodyGroup.add(wg);
      wheelMeshes.push(wg);
    }

    const fender = shadowMesh(new THREE.Mesh(fenderGeo, armorMat));
    fender.position.set(xPos, bp.wheelRadius * 2 + 0.42, 0);
    bodyGroup.add(fender);

    if (bp.turretStyle !== "light") {
      const skirt = shadowMesh(new THREE.Mesh(skirtGeo, armorDarkMat));
      skirt.position.set(side * (bp.trackSpanX + bp.trackWidth * 0.54), bp.wheelRadius * 2 + 0.14, 0);
      bodyGroup.add(skirt);
    }
  }

  // --- 3. TURRET OR CASEMATE SUPERSTRUCTURE ---
  const turretGroup = new THREE.Group();
  turretGroup.position.set(...bp.turretPos);
  bodyGroup.add(turretGroup);

  const decalGeo = trackGeo(new THREE.PlaneGeometry(1.06, 0.5));
  const antennaPivots: THREE.Group[] = [];
  let radarMast: THREE.Group | null = null;

  // Helper to attach 4-tube smoke grenade launcher pods on any turret
  const addSmokePods = (parent: THREE.Object3D, spanX: number, py: number, pz: number) => {
    const tubeGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.052, 0.26, 8));
    for (const side of [-1, 1]) {
      const pod = new THREE.Group();
      pod.position.set(side * spanX, py, pz);
      pod.rotation.y = side * 0.28;
      for (let t = 0; t < 4; t++) {
        const tube = new THREE.Mesh(tubeGeo, gunmetalMat);
        tube.rotation.x = -Math.PI * 0.32;
        tube.position.set(0, (t % 2) * 0.09, Math.floor(t / 2) * 0.11);
        pod.add(tube);
      }
      parent.add(pod);
    }
  };

  if (bp.turretStyle === "light") {
    // Sleek angled wedge recon turret
    const tShape = new THREE.Shape();
    tShape.moveTo(0, -1.55);
    tShape.lineTo(1.0, -0.78);
    tShape.lineTo(1.08, 0.55);
    tShape.lineTo(0.92, 1.62);
    tShape.lineTo(-0.92, 1.62);
    tShape.lineTo(-1.08, 0.55);
    tShape.lineTo(-1.0, -0.78);
    tShape.lineTo(0, -1.55);
    const tGeo = trackGeo(
      new THREE.ExtrudeGeometry(tShape, {
        depth: 0.56,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.06,
        bevelThickness: 0.08,
      })
    );
    tGeo.rotateX(Math.PI / 2);
    tGeo.computeVertexNormals();
    const th = shadowMesh(new THREE.Mesh(tGeo, armorMat));
    th.position.y = 0.7;
    turretGroup.add(th);
    addSmokePods(turretGroup, 1.12, 0.45, -0.35);

    const sight = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.28, 0.44)), armorDarkMat));
    sight.position.set(0.55, 0.88, -0.58);
    turretGroup.add(sight);
    const lens = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.16, 0.06)), gunnerAmberGlassMat);
    lens.position.set(0.55, 0.88, -0.82);
    turretGroup.add(lens);

    const basket = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.64, 0.24, 0.44)), armorDarkMat));
    basket.position.set(0, 0.44, 1.8);
    turretGroup.add(basket);
    const vTarp = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 1.18, 12)), tarpMat));
    vTarp.rotation.z = Math.PI / 2;
    vTarp.position.set(0, 0.64, 1.8);
    turretGroup.add(vTarp);
    const vRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.72, 0.04, 0.04)), gunmetalMat);
    vRail.position.set(0, 0.68, 2.02);
    turretGroup.add(vRail);

    for (const side of [-1, 1]) {
      const dm = new THREE.Mesh(decalGeo, decalMat);
      dm.position.set(side * 1.13, 0.46, 0.25);
      dm.rotation.y = side * (Math.PI / 2);
      turretGroup.add(dm);
    }
  } else if (bp.turretStyle === "spaag") {
    // Z-30 Twin-30mm SPAAG Turret with rotating search radar dish & ATGM twin-pod!
    const tShape = new THREE.Shape();
    tShape.moveTo(-0.98, -1.35);
    tShape.lineTo(0.98, -1.35);
    tShape.lineTo(1.18, -0.35);
    tShape.lineTo(1.14, 1.38);
    tShape.lineTo(-1.14, 1.38);
    tShape.lineTo(-1.18, -0.35);
    tShape.lineTo(-0.98, -1.35);
    const tGeo = trackGeo(
      new THREE.ExtrudeGeometry(tShape, {
        depth: 0.78,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.07,
        bevelThickness: 0.07,
      })
    );
    tGeo.rotateX(Math.PI / 2);
    tGeo.computeVertexNormals();
    const th = shadowMesh(new THREE.Mesh(tGeo, armorMat));
    th.position.y = 0.86;
    turretGroup.add(th);
    addSmokePods(turretGroup, 1.22, 0.52, -0.45);

    // Side-mounted ATGM dual missile box on right turret cheek
    const atgmPod = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.56, 1.35)), armorDarkMat));
    atgmPod.position.set(1.4, 0.62, 0.12);
    turretGroup.add(atgmPod);
    for (const my of [0.48, 0.76]) {
      const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10)).rotateX(Math.PI / 2), rustTrimMat);
      cap.position.set(1.4, my, -0.56);
      turretGroup.add(cap);
    }

    // Tracking electro-optical ball on front-left roof
    const optPod = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.34, 12)), armorDarkMat));
    optPod.position.set(-0.55, 1.08, -0.68);
    turretGroup.add(optPod);
    const optLens = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.15, 10, 8)), gunnerAmberGlassMat);
    optLens.position.set(-0.55, 1.12, -0.84);
    turretGroup.add(optLens);

    // Rotating Search Radar Mast & Curved Dish at turret rear
    radarMast = new THREE.Group();
    radarMast.position.set(0, 1.12, 0.92);
    const basePost = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.22, 0.45, 12)), gunmetalMat));
    radarMast.add(basePost);
    const dishBar = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.55, 0.36, 0.14)), chromeSteelMat));
    dishBar.position.set(0, 0.36, 0);
    radarMast.add(dishBar);
    const dishLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.12, 0.2)), armorDarkMat);
    dishLip.position.set(0, 0.56, 0.06);
    radarMast.add(dishLip);
    turretGroup.add(radarMast);

    for (const side of [-1, 1]) {
      const dm = new THREE.Mesh(decalGeo, decalMat);
      dm.position.set(side * 1.24, 0.54, 0.28);
      dm.rotation.y = side * (Math.PI / 2);
      turretGroup.add(dm);
    }
  } else if (bp.turretStyle === "stealth_mbt") {
    // T-95 Sleek Angular Stealth MBT Turret with ERA cheek bricks + RCWS roof MG station!
    const tShape = new THREE.Shape();
    tShape.moveTo(-0.92, -1.88);
    tShape.lineTo(0.92, -1.88);
    tShape.lineTo(1.56, -0.58);
    tShape.lineTo(1.48, 1.55);
    tShape.lineTo(1.06, 2.38);
    tShape.lineTo(-1.06, 2.38);
    tShape.lineTo(-1.48, 1.55);
    tShape.lineTo(-1.56, -0.58);
    tShape.lineTo(-0.92, -1.88);
    const tGeo = trackGeo(
      new THREE.ExtrudeGeometry(tShape, {
        depth: 0.78,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.1,
        bevelThickness: 0.1,
      })
    );
    tGeo.rotateX(Math.PI / 2);
    tGeo.computeVertexNormals();
    const th = shadowMesh(new THREE.Mesh(tGeo, armorMat));
    th.position.y = 0.88;
    turretGroup.add(th);

    // Angled ERA Explosive Reactive Armor cheek wedge plates
    const eraCheekGeo = trackGeo(new THREE.BoxGeometry(0.62, 0.42, 0.92));
    for (const side of [-1, 1]) {
      const cheek = shadowMesh(new THREE.Mesh(eraCheekGeo, eraMat));
      cheek.position.set(side * 1.05, 0.54, -1.28);
      cheek.rotation.y = side * -0.44;
      turretGroup.add(cheek);
    }
    addSmokePods(turretGroup, 1.56, 0.52, -0.32);

    // Gunner thermal sight + Commander panoramic CITV sight
    const citv = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.36, 12)), armorDarkMat));
    citv.position.set(-0.62, 1.12, -0.35);
    turretGroup.add(citv);
    const citvLens = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.14, 0.12)), opticGlassMat);
    citvLens.position.set(-0.62, 1.18, -0.54);
    turretGroup.add(citvLens);

    // Roof Remote-Controlled Weapon Station (RCWS 12.7mm)
    const rcwsBase = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.26, 0.22, 12)), gunmetalMat));
    rcwsBase.position.set(0.58, 1.08, 0.15);
    turretGroup.add(rcwsBase);
    const rcwsGun = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.038, 1.05, 8)).rotateX(Math.PI / 2), gunmetalMat));
    rcwsGun.position.set(0.58, 1.24, -0.32);
    turretGroup.add(rcwsGun);
    const rcwsOpt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.14, 0.18)), gunnerAmberGlassMat);
    rcwsOpt.position.set(0.76, 1.24, 0.02);
    turretGroup.add(rcwsOpt);

    // Armored rear bustle rack
    const bustle = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.02, 0.54, 0.72)), armorDarkMat));
    bustle.position.set(0, 0.6, 2.52);
    turretGroup.add(bustle);

    for (const side of [-1, 1]) {
      const dm = new THREE.Mesh(decalGeo, decalMat);
      dm.position.set(side * 1.62, 0.58, 0.42);
      dm.rotation.y = side * (Math.PI / 2);
      turretGroup.add(dm);
    }
  } else if (bp.turretStyle === "heavy") {
    // Classic fortress horseshoe heavy turret with chunky rounded cheeks
    const tShape = new THREE.Shape();
    tShape.moveTo(-1.18, -1.55);
    tShape.lineTo(1.18, -1.55);
    tShape.lineTo(1.58, -0.65);
    tShape.lineTo(1.55, 1.45);
    tShape.lineTo(1.15, 2.28);
    tShape.lineTo(-1.15, 2.28);
    tShape.lineTo(-1.55, 1.45);
    tShape.lineTo(-1.58, -0.65);
    tShape.lineTo(-1.18, -1.55);
    const tGeo = trackGeo(
      new THREE.ExtrudeGeometry(tShape, {
        depth: 1.05,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.1,
        bevelThickness: 0.1,
      })
    );
    tGeo.rotateX(Math.PI / 2);
    tGeo.computeVertexNormals();
    const th = shadowMesh(new THREE.Mesh(tGeo, armorMat));
    th.position.y = 1.08;
    turretGroup.add(th);
    addSmokePods(turretGroup, 1.62, 0.66, -0.45);

    const cup = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.46, 0.52, 0.34, 16)), armorDarkMat));
    cup.position.set(-0.62, 1.3, 0.35);
    turretGroup.add(cup);
    const cupGlass = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.43, 0.43, 0.08, 12)), opticGlassMat);
    cupGlass.position.set(-0.62, 1.36, 0.35);
    turretGroup.add(cupGlass);

    const bin = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.88, 0.52, 0.64)), armorMat));
    bin.position.set(0, 0.66, 2.48);
    turretGroup.add(bin);
    const binLid = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.94, 0.09, 0.68)), armorDarkMat));
    binLid.position.set(0, 0.94, 2.48);
    turretGroup.add(binLid);
    const kTarp = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 1.4, 12)), tarpMat));
    kTarp.rotation.z = Math.PI / 2;
    kTarp.position.set(0, 1.12, 2.46);
    turretGroup.add(kTarp);
    for (const sx of [-0.55, 0.55]) {
      const strap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.54, 0.06)), gunmetalMat);
      strap.position.set(sx, 0.66, 2.81);
      turretGroup.add(strap);
    }

    for (const side of [-1, 1]) {
      const dm = new THREE.Mesh(decalGeo, decalMat);
      dm.position.set(side * 1.66, 0.68, 0.35);
      dm.rotation.y = side * (Math.PI / 2);
      turretGroup.add(dm);
    }
  } else {
    // S-152 Casemate Assault Tank Destroyer: HUGE static armored superstructure bolted directly on hull!
    const casemateShape = new THREE.Shape();
    casemateShape.moveTo(-1.35, -1.75);
    casemateShape.lineTo(1.35, -1.75);
    casemateShape.lineTo(1.52, 0.1);
    casemateShape.lineTo(1.42, 1.72);
    casemateShape.lineTo(-1.42, 1.72);
    casemateShape.lineTo(-1.52, 0.1);
    casemateShape.lineTo(-1.35, -1.75);
    const cGeo = trackGeo(
      new THREE.ExtrudeGeometry(casemateShape, {
        depth: 1.24,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.14,
        bevelThickness: 0.12,
      })
    );
    cGeo.rotateX(Math.PI / 2);
    cGeo.computeVertexNormals();
    const ch = shadowMesh(new THREE.Mesh(cGeo, armorMat));
    ch.position.set(0, 2.84, 0.25);
    bodyGroup.add(ch);
    addSmokePods(bodyGroup, 1.56, 2.28, -0.55);

    const rearHatch = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 0.72, 0.14)), armorDarkMat));
    rearHatch.position.set(0, 2.26, 2.08);
    bodyGroup.add(rearHatch);
    const tdTarp = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 1.38, 12)), tarpMat));
    tdTarp.rotation.z = Math.PI / 2;
    tdTarp.position.set(0.32, 2.98, 1.35);
    bodyGroup.add(tdTarp);
    const tdShield = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.86, 0.96, 0.22)), armorDarkMat));
    tdShield.position.set(0, 2.22, -1.62);
    bodyGroup.add(tdShield);

    for (const side of [-1, 1]) {
      const dm = new THREE.Mesh(decalGeo, decalMat);
      dm.position.set(side * 1.66, 2.28, 0.25);
      dm.rotation.y = side * (Math.PI / 2);
      bodyGroup.add(dm);
    }

    const cup = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.4, 0.46, 0.26, 14)), armorDarkMat));
    cup.position.set(-0.62, 3.0, 0.1);
    bodyGroup.add(cup);
    const cupG = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 12)), opticGlassMat);
    cupG.position.set(-0.62, 3.08, 0.1);
    bodyGroup.add(cupG);

    const collar = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.68, 0.72, 0.78, 16)), armorDarkMat));
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.68, -1.58);
    turretGroup.add(collar);
  }

  // Antennas mounted on turret (or casemate roof)
  const antGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.022, bp.turretStyle === "light" ? 2.65 : 2.1, 6));
  antGeo.translate(0, bp.turretStyle === "light" ? 1.325 : 1.05, 0);
  const antParent = bp.turretStyle === "casemate" ? bodyGroup : turretGroup;
  const antY = bp.turretStyle === "casemate" ? 2.86 : bp.turretStyle === "heavy" ? 1.24 : 0.92;
  const antZ = bp.turretStyle === "casemate" ? 1.3 : 1.45;
  for (const side of bp.turretStyle === "light" || bp.turretStyle === "spaag" ? [-1, 1] : [-1]) {
    const piv = new THREE.Group();
    piv.position.set(side * (bp.turretStyle === "light" ? 0.86 : 1.15), antY, antZ);
    piv.add(new THREE.Mesh(antGeo, rubberMat));
    antParent.add(piv);
    antennaPivots.push(piv);
  }

  const ejectPoint = new THREE.Object3D();
  ejectPoint.position.set(...bp.ejectPos);
  turretGroup.add(ejectPoint);

  // --- 4. MAIN CANNON(S) & RECOIL ASSEMBLY ---
  const gunPivot = new THREE.Group();
  gunPivot.position.set(...bp.gunPivotPos);
  turretGroup.add(gunPivot);

  const mantlet = shadowMesh(
    new THREE.Mesh(
      trackGeo(
        new THREE.BoxGeometry(
          bp.turretStyle === "heavy" || bp.turretStyle === "stealth_mbt" ? 1.38 : 0.92,
          bp.turretStyle === "casemate" ? 0.76 : 0.56,
          0.66
        )
      ),
      armorDarkMat
    )
  );
  mantlet.position.set(0, 0, -0.18);
  gunPivot.add(mantlet);

  const recoilGroup = new THREE.Group();
  gunPivot.add(recoilGroup);

  const pts = bp.barrelProfile.map(([r, y]) => new THREE.Vector2(r, y));
  const barrelGeo = trackGeo(new THREE.LatheGeometry(pts, 24));
  barrelGeo.rotateX(-Math.PI / 2);
  const [mw, mh, ml] = bp.muzzleBrake;
  const brakeZ = bp.muzzleZ + ml * 0.45;

  const barrelOffsetsX = bp.twinBarrels ? [-0.24, 0.24] : [0];
  for (const bx of barrelOffsetsX) {
    const barrelMesh = shadowMesh(new THREE.Mesh(barrelGeo, barrelMat));
    barrelMesh.position.x = bx;
    recoilGroup.add(barrelMesh);

    const brake = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(mw, mh, ml)), gunmetalMat));
    brake.position.set(bx, 0, brakeZ);
    recoilGroup.add(brake);

    const ventGeo = trackGeo(new THREE.BoxGeometry(mw + 0.03, mh * 0.55, ml * 0.28));
    for (const vz of [brakeZ + ml * 0.2, brakeZ - ml * 0.2]) {
      const vent = new THREE.Mesh(ventGeo, boreDarkMat);
      vent.position.set(bx, 0, vz);
      recoilGroup.add(vent);
    }

    const heatCollar = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(mh * 0.42, 0.024, 8, 20)),
      heatGlowMat
    );
    heatCollar.position.set(bx, 0, bp.muzzleZ + 0.04);
    recoilGroup.add(heatCollar);
  }

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0, bp.muzzleZ - 0.06);
  recoilGroup.add(muzzlePoint);

  const _tmpQuat = new THREE.Quaternion();

  return {
    root,
    bodyGroup,
    turretGroup,
    gunPivot,
    recoilGroup,
    muzzlePoint,
    ejectPoint,
    exhaustLeft,
    exhaustRight,
    setTrackScroll: (leftMeters: number, rightMeters: number) => {
      trackMapL.offset.y = -(leftMeters * 0.48) % 1;
      trackBumpL.offset.y = -(leftMeters * 0.48) % 1;
      trackMapR.offset.y = -(rightMeters * 0.48) % 1;
      trackBumpR.offset.y = -(rightMeters * 0.48) % 1;
    },
    setWheelRotation: (angleRad: number) => {
      for (let i = 0; i < wheelMeshes.length; i++) {
        wheelMeshes[i].rotation.x = -angleRad;
      }
    },
    setSuspension: (pitch: number, roll: number) => {
      bodyGroup.rotation.x = pitch;
      bodyGroup.rotation.z = roll;
    },
    setTurretYawLocal: (yawRad: number) => {
      turretGroup.rotation.y = yawRad;
    },
    setBarrelPitch: (pitchRad: number) => {
      gunPivot.rotation.x = pitchRad;
    },
    setRecoilOffset: (normOffset: number) => {
      recoilGroup.position.z = normOffset * 0.62;
    },
    setBarrelHeat: (heat01: number) => {
      const h = Math.max(0, Math.min(1, heat01));
      heatGlowMat.emissiveIntensity = h * h * 4.5;
    },
    setBrakeLights: (active: boolean) => {
      brakeLightMat.emissiveIntensity = active ? 3.2 : 0.45;
    },
    setAntennaSway: (pitchSway: number, rollSway: number) => {
      for (let i = 0; i < antennaPivots.length; i++) {
        antennaPivots[i].rotation.x = pitchSway;
        antennaPivots[i].rotation.z = rollSway + (i === 0 ? 0.04 : -0.04);
      }
    },
    updateAux: (dt: number) => {
      if (radarMast) {
        radarMast.rotation.y += dt * 3.8;
      }
    },
    getMuzzleWorld: (pos: THREE.Vector3, dir: THREE.Vector3) => {
      root.updateMatrixWorld(true);
      muzzlePoint.getWorldPosition(pos);
      muzzlePoint.getWorldQuaternion(_tmpQuat);
      dir.set(0, 0, -1).applyQuaternion(_tmpQuat).normalize();
    },
    getEjectWorld: (pos: THREE.Vector3, dir: THREE.Vector3, right: THREE.Vector3) => {
      root.updateMatrixWorld(true);
      ejectPoint.getWorldPosition(pos);
      ejectPoint.getWorldQuaternion(_tmpQuat);
      dir.set(0.75, 0.9, 0.35).applyQuaternion(_tmpQuat).normalize();
      right.set(1, 0, 0).applyQuaternion(_tmpQuat).normalize();
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
