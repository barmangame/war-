import * as THREE from "three";
import type { ProceduralTextures } from "./textures";

export interface TankModelRig {
  root: THREE.Group;
  bodyGroup: THREE.Group; // pitches & rolls with suspension relative to terrain
  turretGroup: THREE.Group; // rotates around Y independently
  gunPivot: THREE.Group; // pitches up/down around X
  recoilGroup: THREE.Group; // slides back along +Z on fire
  muzzlePoint: THREE.Object3D;
  ejectPoint: THREE.Object3D;
  exhaustLeft: THREE.Object3D;
  exhaustRight: THREE.Object3D;
  setTrackScroll: (leftMeters: number, rightMeters: number) => void;
  setWheelRotation: (angleRad: number) => void;
  setSuspension: (pitch: number, roll: number) => void;
  setTurretYawLocal: (yawRad: number) => void;
  setBarrelPitch: (pitchRad: number) => void;
  setRecoilOffset: (normOffset: number) => void;
  setBarrelHeat: (heat01: number) => void;
  setBrakeLights: (active: boolean) => void;
  setAntennaSway: (pitchSway: number, rollSway: number) => void;
  updateAux?: (dt: number) => void;
  getMuzzleWorld: (pos: THREE.Vector3, dir: THREE.Vector3) => void;
  getEjectWorld: (pos: THREE.Vector3, dir: THREE.Vector3, right: THREE.Vector3) => void;
  dispose: () => void;
}

export function buildTankModel(textures: ProceduralTextures): TankModelRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Clone track textures so left & right treads scroll independently!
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

  // Calibrated PBR materials with strong roughness/metalness contrast between adjacent parts
  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.armorMap,
      bumpMap: textures.armorBump,
      bumpScale: 0.032,
      roughnessMap: textures.armorRough,
      roughness: 0.88,
      metalness: 0.22,
    })
  );

  const armorDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x454137,
      bumpMap: textures.armorBump,
      bumpScale: 0.025,
      roughness: 0.78,
      metalness: 0.34,
    })
  );

  const eraMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.eraMap,
      bumpMap: textures.armorBump,
      bumpScale: 0.02,
      roughness: 0.74,
      metalness: 0.26,
    })
  );

  const gunmetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3f3e3b,
      roughness: 0.28,
      metalness: 0.86,
    })
  );

  const barrelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c584e,
      roughness: 0.36,
      metalness: 0.68,
    })
  );

  const chromeSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbcb7ad,
      roughness: 0.18,
      metalness: 0.94,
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
      color: 0x4f5642,
      roughness: 0.92,
      metalness: 0.02,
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
      clearcoatRoughness: 0.05,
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
      clearcoatRoughness: 0.04,
    })
  );

  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff2d2,
      emissive: 0xffd280,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.1,
    })
  );

  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x771c15,
      emissive: 0xff2b1c,
      emissiveIntensity: 0.6,
      roughness: 0.22,
      metalness: 0.2,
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

  const boreDarkMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x080706 })
  );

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
      map: textures.hullNumberDecal,
      transparent: true,
      roughness: 0.65,
      metalness: 0.1,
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

  // Root pivoted at bottom-center (y = 0 sits flush on ground)
  const root = new THREE.Group();
  root.name = "M74_Ironclad_Tank";

  // Soft radial contact shadow grounded beneath hull
  const contactShadow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.6, 8.6)), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.03, 0.1);
  root.add(contactShadow);

  // Body group rocks with suspension pitch/roll
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // --- 1. HULL PRIMARY SILHOUETTE (Beveled ExtrudeGeometry side profile) ---
  // Draw profile in (x = -z, y = height) then rotate so -Z is front!
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-3.45, 0.45); // lower front tip
  hullShape.lineTo(-2.7, 0.18);  // belly front bevel
  hullShape.lineTo(2.85, 0.18);  // belly rear
  hullShape.lineTo(3.4, 0.56);   // rear lower slope
  hullShape.lineTo(3.52, 1.24);  // rear engine transom
  hullShape.lineTo(2.75, 1.38);  // engine deck rear
  hullShape.lineTo(0.85, 1.32);  // turret deck
  hullShape.lineTo(-1.35, 1.32); // forward deck
  hullShape.lineTo(-3.55, 0.86); // sharp sloped glacis!
  hullShape.lineTo(-3.45, 0.45);

  const hullGeo = trackGeo(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 2.38,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.06,
      bevelThickness: 0.06,
    })
  );
  // Center depth along Z then rotate Y so profile X maps to Z (+profileX -> +Z rear, -profileX -> -Z front)
  hullGeo.translate(0, 0, -1.19);
  hullGeo.rotateY(-Math.PI / 2);
  hullGeo.computeVertexNormals();

  const hullMesh = shadowMesh(new THREE.Mesh(hullGeo, armorMat));
  hullMesh.position.y = 0.24;
  bodyGroup.add(hullMesh);

  // Upper glacis heavy add-on composite wedge plate
  const glacisAddGeo = trackGeo(new THREE.BoxGeometry(2.15, 0.14, 1.55));
  const glacisAdd = shadowMesh(new THREE.Mesh(glacisAddGeo, eraMat));
  glacisAdd.position.set(0, 1.34, -2.52);
  glacisAdd.rotation.x = 0.21;
  bodyGroup.add(glacisAdd);

  // Driver's armored hood & periscope glass
  const driverHoodGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.16, 0.54));
  const driverHood = shadowMesh(new THREE.Mesh(driverHoodGeo, armorDarkMat));
  driverHood.position.set(0, 1.52, -1.85);
  bodyGroup.add(driverHood);

  const driverGlassGeo = trackGeo(new THREE.BoxGeometry(0.52, 0.065, 0.08));
  for (const dx of [-0.17, 0, 0.17]) {
    const dg = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.14, 0.055, 0.05)),
      opticGlassMat
    );
    dg.position.set(dx, 1.54, -2.12);
    bodyGroup.add(dg);
  }
  driverGlassGeo.dispose();

  // Rear engine deck louvered radiator grilles & exhaust manifolds
  const grilleFrameGeo = trackGeo(new THREE.BoxGeometry(1.96, 0.07, 1.65));
  const grilleFrame = shadowMesh(new THREE.Mesh(grilleFrameGeo, armorDarkMat));
  grilleFrame.position.set(0, 1.63, 2.38);
  bodyGroup.add(grilleFrame);

  const slatGeo = trackGeo(new THREE.BoxGeometry(0.84, 0.04, 0.11));
  for (let i = 0; i < 6; i++) {
    const slatL = new THREE.Mesh(slatGeo, gunmetalMat);
    slatL.position.set(-0.48, 1.67, 1.82 + i * 0.22);
    slatL.rotation.x = 0.28;
    bodyGroup.add(slatL);
    const slatR = new THREE.Mesh(slatGeo, gunmetalMat);
    slatR.position.set(0.48, 1.67, 1.82 + i * 0.22);
    slatR.rotation.x = 0.28;
    bodyGroup.add(slatR);
  }

  // Twin armored exhaust ports
  const exhaustPortGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.24, 0.28));
  const exhaustPipeGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.095, 0.22, 12));
  exhaustPipeGeo.rotateX(Math.PI / 2);

  const exhaustLeft = new THREE.Object3D();
  exhaustLeft.position.set(-0.82, 1.18, 3.68);
  bodyGroup.add(exhaustLeft);
  const exhaustRight = new THREE.Object3D();
  exhaustRight.position.set(0.82, 1.18, 3.68);
  bodyGroup.add(exhaustRight);

  for (const side of [-1, 1]) {
    const housing = shadowMesh(new THREE.Mesh(exhaustPortGeo, armorDarkMat));
    housing.position.set(side * 0.82, 1.18, 3.55);
    bodyGroup.add(housing);
    const pipe = new THREE.Mesh(exhaustPipeGeo, gunmetalMat);
    pipe.position.set(side * 0.82, 1.18, 3.67);
    bodyGroup.add(pipe);
  }

  // Rear auxiliary fuel drums / armored canisters
  const drumGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.78, 16));
  drumGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const drum = shadowMesh(new THREE.Mesh(drumGeo, armorMat));
    drum.position.set(side * 0.62, 1.48, 3.56);
    bodyGroup.add(drum);
    const strap = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.245, 0.018, 6, 16)), gunmetalMat);
    strap.rotation.y = Math.PI / 2;
    strap.position.set(side * 0.62 - 0.18, 1.48, 3.56);
    bodyGroup.add(strap);
  }

  // Tow hooks & front shackles
  const shackleGeo = trackGeo(new THREE.TorusGeometry(0.11, 0.028, 8, 14));
  for (const side of [-1, 1]) {
    const hookF = new THREE.Mesh(shackleGeo, gunmetalMat);
    hookF.position.set(side * 0.92, 0.88, -3.54);
    hookF.rotation.x = 0.4;
    bodyGroup.add(hookF);

    const hookR = new THREE.Mesh(shackleGeo, gunmetalMat);
    hookR.position.set(side * 0.95, 0.88, 3.55);
    bodyGroup.add(hookR);
  }

  // Front armored headlights + cages
  const lampHouseGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.2, 0.22));
  const lampLensGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 14));
  lampLensGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const house = shadowMesh(new THREE.Mesh(lampHouseGeo, armorDarkMat));
    house.position.set(side * 1.18, 1.24, -3.22);
    bodyGroup.add(house);
    const lens = new THREE.Mesh(lampLensGeo, headlightMat);
    lens.position.set(side * 1.18, 1.24, -3.33);
    bodyGroup.add(lens);
  }

  // Rear red brake / tail lights
  const tailGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.11, 0.08));
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(tailGeo, brakeLightMat);
    tl.position.set(side * 1.28, 1.22, 3.52);
    bodyGroup.add(tl);
  }

  // --- 2. TRACK ASSEMBLIES, ROAD WHEELS, SPROCKETS & ERA SIDE SKIRTS ---
  const wheelMeshes: THREE.Object3D[] = [];
  const wheelTireGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.52, 20));
  wheelTireGeo.rotateZ(Math.PI / 2);
  const wheelRimGeo = trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 0.56, 16));
  wheelRimGeo.rotateZ(Math.PI / 2);
  const wheelHubGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.62, 8));
  wheelHubGeo.rotateZ(Math.PI / 2);
  const sprocketGeo = trackGeo(new THREE.CylinderGeometry(0.39, 0.39, 0.54, 12));
  sprocketGeo.rotateZ(Math.PI / 2);
  const rollerGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 12));
  rollerGeo.rotateZ(Math.PI / 2);
  const boltGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.61, 6));
  boltGeo.rotateZ(Math.PI / 2);

  // Wrap-around beveled track belt path
  const trackShape = new THREE.Shape();
  trackShape.moveTo(-2.72, 0.02);
  trackShape.lineTo(2.72, 0.02);
  trackShape.lineTo(3.48, 0.72);
  trackShape.quadraticCurveTo(3.62, 0.98, 3.32, 1.06);
  trackShape.lineTo(-3.32, 1.06);
  trackShape.quadraticCurveTo(-3.62, 0.98, -3.48, 0.72);
  trackShape.lineTo(-2.72, 0.02);

  const trackHole = new THREE.Path();
  trackHole.moveTo(-2.62, 0.14);
  trackHole.lineTo(2.62, 0.14);
  trackHole.lineTo(3.32, 0.76);
  trackHole.quadraticCurveTo(3.42, 0.91, 3.24, 0.95);
  trackHole.lineTo(-3.24, 0.95);
  trackHole.quadraticCurveTo(-3.42, 0.91, -3.32, 0.76);
  trackHole.lineTo(-2.62, 0.14);
  trackShape.holes.push(trackHole);

  const trackBeltGeo = trackGeo(
    new THREE.ExtrudeGeometry(trackShape, {
      depth: 0.64,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.015,
      bevelThickness: 0.015,
    })
  );
  trackBeltGeo.translate(0, 0, -0.32);
  trackBeltGeo.rotateY(-Math.PI / 2);
  // Normalize V coordinate around belt perimeter for clean tread scroll
  {
    const pos = trackBeltGeo.attributes.position;
    const uv = trackBeltGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      const y = pos.getY(i);
      const x = pos.getX(i);
      uv.setXY(i, x * 1.45 + 0.5, Math.atan2(y - 0.55, z) / (Math.PI * 2) + 0.5);
    }
    uv.needsUpdate = true;
  }

  const skirtPanelGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.64, 1.02));
  const eraBlockGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.44, 0.58));
  const fenderTopGeo = trackGeo(new THREE.BoxGeometry(0.84, 0.09, 7.18));
  const mudflapGeo = trackGeo(new THREE.BoxGeometry(0.82, 0.42, 0.07));

  for (const side of [-1, 1]) {
    const xPos = side * 1.54;
    const beltMat = side === -1 ? trackMatL : trackMatR;
    const belt = shadowMesh(new THREE.Mesh(trackBeltGeo, beltMat));
    belt.position.set(xPos, 0.01, 0);
    bodyGroup.add(belt);

    // 7 dual road wheels with bolted rims
    for (let i = 0; i < 7; i++) {
      const zW = -2.4 + i * 0.8;
      const wg = new THREE.Group();
      wg.position.set(xPos, 0.4, zW);
      wg.add(shadowMesh(new THREE.Mesh(wheelTireGeo, rubberMat), true, false));
      wg.add(new THREE.Mesh(wheelRimGeo, armorMat));
      wg.add(new THREE.Mesh(wheelHubGeo, gunmetalMat));
      const b = new THREE.Mesh(boltGeo, chromeSteelMat);
      b.position.y = 0.16;
      wg.add(b);
      bodyGroup.add(wg);
      wheelMeshes.push(wg);
    }

    // Front idler wheel & rear drive sprocket
    const idler = new THREE.Group();
    idler.position.set(xPos, 0.72, -3.14);
    idler.add(new THREE.Mesh(wheelRimGeo, armorDarkMat));
    idler.add(new THREE.Mesh(wheelHubGeo, chromeSteelMat));
    bodyGroup.add(idler);
    wheelMeshes.push(idler);

    const sprocket = new THREE.Group();
    sprocket.position.set(xPos, 0.74, 3.12);
    sprocket.add(new THREE.Mesh(sprocketGeo, gunmetalMat));
    sprocket.add(new THREE.Mesh(wheelHubGeo, chromeSteelMat));
    bodyGroup.add(sprocket);
    wheelMeshes.push(sprocket);

    // Return rollers
    for (const zr of [-1.75, 0, 1.75]) {
      const r = new THREE.Mesh(rollerGeo, gunmetalMat);
      r.position.set(xPos, 0.9, zr);
      bodyGroup.add(r);
    }

    // Track fender top cover
    const fender = shadowMesh(new THREE.Mesh(fenderTopGeo, armorMat));
    fender.position.set(xPos, 1.15, 0);
    bodyGroup.add(fender);

    // Armored side skirts + bolted ERA blocks
    for (let s = 0; s < 6; s++) {
      const zS = -2.65 + s * 1.06;
      const skirt = shadowMesh(new THREE.Mesh(skirtPanelGeo, armorDarkMat));
      skirt.position.set(side * 1.93, 0.85, zS);
      bodyGroup.add(skirt);

      if (s < 5) {
        const era = shadowMesh(new THREE.Mesh(eraBlockGeo, eraMat));
        era.position.set(side * 2.04, 0.86, zS);
        bodyGroup.add(era);
      }
    }

    // Angled front & rear rubber mudflaps
    const mfF = new THREE.Mesh(mudflapGeo, rubberMat);
    mfF.position.set(xPos, 0.96, -3.62);
    mfF.rotation.x = 0.25;
    bodyGroup.add(mfF);
    const mfR = new THREE.Mesh(mudflapGeo, rubberMat);
    mfR.position.set(xPos, 0.96, 3.6);
    mfR.rotation.x = -0.18;
    bodyGroup.add(mfR);
  }

  // --- 3. INDEPENDENT ROTATING TURRET ---
  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 1.56, -0.05);
  bodyGroup.add(turretGroup);

  // Armored turret ring collar
  const ring = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.18, 1.24, 0.2, 28)),
    gunmetalMat
  );
  ring.position.y = 0.08;
  turretGroup.add(ring);

  // Faceted wedge-composite main turret body (ExtrudeGeometry top-down footprint!)
  const tShape = new THREE.Shape();
  tShape.moveTo(0, -1.92);       // sharp front nose
  tShape.lineTo(1.28, -1.08);    // sloped right cheek
  tShape.lineTo(1.42, 0.65);     // mid side
  tShape.lineTo(1.24, 2.25);     // rear bustle right
  tShape.lineTo(-1.24, 2.25);    // rear bustle left
  tShape.lineTo(-1.42, 0.65);    // mid left
  tShape.lineTo(-1.28, -1.08);   // sloped left cheek
  tShape.lineTo(0, -1.92);

  const turretGeo = trackGeo(
    new THREE.ExtrudeGeometry(tShape, {
      depth: 0.72,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.08,
      bevelThickness: 0.1,
    })
  );
  turretGeo.rotateX(Math.PI / 2);
  turretGeo.computeVertexNormals();

  const turretHull = shadowMesh(new THREE.Mesh(turretGeo, armorMat));
  turretHull.position.y = 0.88;
  turretGroup.add(turretHull);

  // Angled composite front cheek armor wedges (classic modern MBT profile!)
  const cheekGeo = trackGeo(new THREE.BoxGeometry(0.92, 0.56, 0.96));
  for (const side of [-1, 1]) {
    const cheek = shadowMesh(new THREE.Mesh(cheekGeo, eraMat));
    cheek.position.set(side * 0.86, 0.56, -1.32);
    cheek.rotation.y = side * -0.52;
    cheek.rotation.x = 0.12;
    turretGroup.add(cheek);
  }

  // Tactical M-74 Decal plates on turret sides
  const decalPlateGeo = trackGeo(new THREE.PlaneGeometry(1.06, 0.5));
  for (const side of [-1, 1]) {
    const dMesh = new THREE.Mesh(decalPlateGeo, decalMat);
    dMesh.position.set(side * 1.49, 0.54, 0.45);
    dMesh.rotation.y = side * (Math.PI / 2);
    turretGroup.add(dMesh);
  }

  // Bustle stowage rack & rolled olive tarp + ammo cans
  const rackRailGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 2.38, 8));
  rackRailGeo.rotateZ(Math.PI / 2);
  const topRail = new THREE.Mesh(rackRailGeo, gunmetalMat);
  topRail.position.set(0, 0.98, 2.48);
  turretGroup.add(topRail);
  const botRail = new THREE.Mesh(rackRailGeo, gunmetalMat);
  botRail.position.set(0, 0.52, 2.48);
  turretGroup.add(botRail);
  const rackBox = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.36, 0.58)), armorDarkMat));
  rackBox.position.set(0, 0.58, 2.38);
  turretGroup.add(rackBox);

  const tarpRoll = shadowMesh(
    new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 1.5, 14)), tarpMat)
  );
  tarpRoll.rotation.z = Math.PI / 2;
  tarpRoll.position.set(-0.2, 0.9, 2.38);
  turretGroup.add(tarpRoll);

  // Rear bustle ammunition stowage & blowout panel seams
  const blowoutGeo = trackGeo(new THREE.BoxGeometry(1.92, 0.06, 1.15));
  const blowout = new THREE.Mesh(blowoutGeo, armorDarkMat);
  blowout.position.set(0, 1.0, 1.45);
  turretGroup.add(blowout);

  // Spent shell casing ejection chute port (top-rear turret bustle)
  const ejectChute = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.34)), gunmetalMat));
  ejectChute.position.set(0.68, 1.02, 1.25);
  turretGroup.add(ejectChute);
  const ejectPoint = new THREE.Object3D();
  ejectPoint.position.set(0.84, 1.08, 1.25);
  turretGroup.add(ejectPoint);

  // Commander's cupola & blue-tinted armored periscope ring
  const cupola = new THREE.Group();
  cupola.position.set(0.56, 1.0, 0.1);
  turretGroup.add(cupola);
  cupola.add(shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 0.22, 16)), armorDarkMat)));
  const cupolaGlass = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.39, 0.39, 0.075, 12)),
    opticGlassMat
  );
  cupolaGlass.position.y = 0.08;
  cupola.add(cupolaGlass);
  cupola.add(
    shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.38, 0.41, 0.08, 14)), armorMat)).translateY(0.15)
  );

  // CITV Commander independent thermal viewer mast
  const citv = new THREE.Group();
  citv.position.set(-0.68, 1.02, 0.58);
  turretGroup.add(citv);
  citv.add(shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.21, 0.24, 14)), armorDarkMat)));
  const citvHead = shadowMesh(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.22, 14)), armorMat));
  citvHead.position.y = 0.22;
  citv.add(citvHead);
  const citvLens = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.13, 0.08)), gunnerAmberGlassMat);
  citvLens.position.set(0, 0.22, -0.19);
  citv.add(citvLens);

  // Gunner's primary thermal sight doghouse (front-right turret roof)
  const sightBox = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.32, 0.56)), armorDarkMat));
  sightBox.position.set(0.68, 1.08, -0.96);
  turretGroup.add(sightBox);
  const sightLens = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.3, 0.19, 0.06)), gunnerAmberGlassMat);
  sightLens.position.set(0.68, 1.08, -1.24);
  turretGroup.add(sightLens);

  // Loader's hatch + roof-mounted .50 cal HMG
  const loaderHatch = shadowMesh(
    new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.34, 0.1, 14)), armorDarkMat)
  );
  loaderHatch.position.set(-0.56, 1.0, -0.2);
  turretGroup.add(loaderHatch);

  const hmgMount = new THREE.Group();
  hmgMount.position.set(0.56, 1.24, -0.28);
  turretGroup.add(hmgMount);
  hmgMount.add(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.05, 0.22, 8)), gunmetalMat));
  const hmgBody = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.14, 0.54)), gunmetalMat));
  hmgBody.position.set(0, 0.14, -0.08);
  hmgMount.add(hmgBody);
  const hmgBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.028, 0.72, 10)), chromeSteelMat);
  hmgBarrel.rotation.x = Math.PI / 2;
  hmgBarrel.position.set(0, 0.16, -0.68);
  hmgMount.add(hmgBarrel);
  const ammoCan = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.18, 0.26)), tarpMat);
  ammoCan.position.set(-0.14, 0.12, -0.06);
  hmgMount.add(ammoCan);

  // 2×4 angled Smoke Grenade Discharger Banks
  const sgTubeGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.058, 0.34, 10));
  for (const side of [-1, 1]) {
    const bank = new THREE.Group();
    bank.position.set(side * 1.28, 0.62, -0.66);
    bank.rotation.y = side * -0.45;
    turretGroup.add(bank);
    for (let k = 0; k < 4; k++) {
      const tube = new THREE.Mesh(sgTubeGeo, gunmetalMat);
      tube.position.set(side * (k % 2) * 0.11, 0.06 + Math.floor(k / 2) * 0.13, -k * 0.04);
      tube.rotation.x = -0.92;
      tube.rotation.z = side * -0.18;
      bank.add(tube);
    }
  }

  // Dual flexible whipping radio antennas
  const antennaPivots: THREE.Group[] = [];
  const antGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.024, 2.35, 6));
  antGeo.translate(0, 1.175, 0);
  for (const [ax, az] of [[-1.08, 1.98], [1.08, 1.98]]) {
    const piv = new THREE.Group();
    piv.position.set(ax, 0.96, az);
    const springBase = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 0.14, 8)),
      gunmetalMat
    );
    piv.add(springBase);
    piv.add(new THREE.Mesh(antGeo, rubberMat));
    turretGroup.add(piv);
    antennaPivots.push(piv);
  }

  // --- 4. MAIN 120MM L/44 SMOOTHBORE CANNON & MANTLET ---
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0, 0.56, -1.35);
  turretGroup.add(gunPivot);

  // Armored mantlet housing
  const mantlet = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.96, 0.52, 0.68)), armorDarkMat));
  mantlet.position.set(0, 0, -0.2);
  gunPivot.add(mantlet);

  // Coaxial 7.62mm machine gun barrel stub
  const coax = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.03, 0.52, 10)), gunmetalMat);
  coax.rotation.x = Math.PI / 2;
  coax.position.set(-0.34, 0.04, -0.56);
  gunPivot.add(coax);

  // Hydraulic recoil sliding barrel assembly
  const recoilGroup = new THREE.Group();
  gunPivot.add(recoilGroup);

  // LatheGeometry sculpted 120mm smoothbore barrel profile!
  // Profile along +Y then rotated to point toward -Z
  const barrelProfile = [
    new THREE.Vector2(0.06, 0.0),
    new THREE.Vector2(0.185, 0.0),   // heavy breech mount
    new THREE.Vector2(0.185, 0.65),
    new THREE.Vector2(0.138, 0.72),  // thermal shroud start
    new THREE.Vector2(0.132, 1.95),
    new THREE.Vector2(0.198, 2.04),  // bore evacuator (fume extractor)
    new THREE.Vector2(0.205, 2.68),
    new THREE.Vector2(0.198, 2.78),
    new THREE.Vector2(0.118, 2.86),  // forward tube
    new THREE.Vector2(0.106, 4.78),
    new THREE.Vector2(0.136, 4.84),  // muzzle reinforcement ring
    new THREE.Vector2(0.136, 4.98),
    new THREE.Vector2(0.088, 5.02),
    new THREE.Vector2(0.082, 5.25),
    new THREE.Vector2(0.062, 5.25),
  ];
  const barrelGeo = trackGeo(new THREE.LatheGeometry(barrelProfile, 24));
  barrelGeo.rotateX(-Math.PI / 2); // now points cleanly along -Z!
  const barrelMesh = shadowMesh(new THREE.Mesh(barrelGeo, barrelMat));
  recoilGroup.add(barrelMesh);

  // Clamping rings along thermal sleeve
  const clampRingGeo = trackGeo(new THREE.CylinderGeometry(0.142, 0.142, 0.055, 20));
  clampRingGeo.rotateX(Math.PI / 2);
  for (const rz of [-1.05, -1.65, -3.25, -4.15]) {
    const cr = new THREE.Mesh(clampRingGeo, gunmetalMat);
    cr.scale.setScalar(rz < -2.8 ? 0.85 : 1.0);
    cr.position.z = rz;
    recoilGroup.add(cr);
  }

  // Sculpted slotted muzzle brake housing
  const brakeBox = shadowMesh(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.25, 0.42)), gunmetalMat));
  brakeBox.position.set(0, 0, -5.22);
  recoilGroup.add(brakeBox);

  // Dark muzzle brake side blast vents
  const ventGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.13, 0.12));
  for (const vz of [-5.14, -5.31]) {
    const v = new THREE.Mesh(ventGeo, boreDarkMat);
    v.position.set(0, 0, vz);
    recoilGroup.add(v);
  }

  // Muzzle reference sensor mast on top of barrel tip
  const mrs = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 0.16, 0.045)), chromeSteelMat);
  mrs.position.set(0, 0.19, -4.9);
  recoilGroup.add(mrs);

  // Dark hollow bore mouth + subtle heat glow collar
  const boreHole = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.078, 16)), boreDarkMat);
  boreHole.rotation.y = Math.PI;
  boreHole.position.set(0, 0, -5.435);
  recoilGroup.add(boreHole);

  const heatCollar = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.115, 0.022, 8, 20)),
    heatGlowMat
  );
  heatCollar.position.set(0, 0, -5.42);
  recoilGroup.add(heatCollar);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0, -5.52);
  recoilGroup.add(muzzlePoint);

  // Scratch vectors to avoid GC inside getters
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
      // UV scroll synced tightly to physical meters traveled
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
      recoilGroup.position.z = normOffset * 0.56;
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
