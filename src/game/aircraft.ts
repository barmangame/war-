import * as THREE from "three";
import { JET_SPECS } from "./airCombat";
import { groundHeightAt, PLAYABLE_RADIUS } from "./terrainMath";
import type { ProceduralTextures } from "./textures";
import type { JetId } from "./types";

export interface AircraftRig {
  root: THREE.Group;
  propeller: THREE.Group;
  bombMeshes: THREE.Mesh[];
  missileMeshes: THREE.Mesh[];
  muzzleLeft: THREE.Object3D;
  muzzleRight: THREE.Object3D;
  exhaustGlow: THREE.Mesh;
  exhaustGlowRight?: THREE.Mesh;
  setBombsVisible: (countLeft: number) => void;
  setMissilesVisible: (countLeft: number) => void;
  updateProp: (dt: number, boosting?: boolean, braking?: boolean) => void;
  dispose: () => void;
}

/**
 * High-Detail 3D Fighter Jet Builder supporting 4 distinct airframes & liveries:
 * - a79: Twin-tail CAS multi-role strike jet (olive/steel, heavy bombs + dual 30mm pods)
 * - f24: Agile single-tail blue-gray air-superiority interceptor (tall vertical fin + slim wings)
 * - s57: Matte charcoal-slate stealth twin-engine fighter (diamond canted wings + wide V-tails + gold canopy)
 * - j15: Desert-sand delta canard dogfighter (wide cranked delta wings + red squadron bands)
 */
export function buildJetModel(jetId: JetId = "a79", textures?: ProceduralTextures): AircraftRig {
  const spec = JET_SPECS[jetId];
  const disposables: Array<{ dispose: () => void }> = [];
  const tGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const tMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const root = new THREE.Group();

  const bodyMat = tMat(
    new THREE.MeshStandardMaterial({
      color: spec.bodyHex,
      map: jetId === "a79" ? (textures?.airframeCamo ?? null) : null,
      bumpMap: textures?.airframeBump ?? null,
      bumpScale: 0.025,
      roughness: jetId === "s57" ? 0.58 : 0.38,
      metalness: jetId === "s57" ? 0.55 : 0.52,
    })
  );
  const darkSpineMat = tMat(
    new THREE.MeshStandardMaterial({
      color: spec.spineHex,
      bumpMap: textures?.airframeBump ?? null,
      bumpScale: 0.02,
      roughness: 0.4,
      metalness: 0.65,
    })
  );
  const bellyMat = tMat(
    new THREE.MeshStandardMaterial({
      color: spec.bellyHex,
      roughness: 0.48,
      metalness: 0.44,
    })
  );
  const stripeMat = tMat(
    new THREE.MeshStandardMaterial({
      color: spec.stripeHex,
      roughness: 0.36,
      metalness: 0.38,
    })
  );
  const darkMetalMat = tMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d2024,
      roughness: 0.28,
      metalness: 0.88,
    })
  );
  const nozzleMat = tMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c2825,
      roughness: 0.24,
      metalness: 0.92,
    })
  );
  const canopyMat = tMat(
    new THREE.MeshPhysicalMaterial({
      color: spec.canopyHex,
      emissive: jetId === "s57" ? 0x3a2a08 : 0x0b2a3b,
      emissiveIntensity: 0.42,
      roughness: 0.06,
      metalness: jetId === "s57" ? 0.65 : 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.78,
    })
  );
  const hudGlassMat = tMat(
    new THREE.MeshBasicMaterial({ color: 0x5effb2, transparent: true, opacity: 0.88 })
  );
  const bombMat = tMat(new THREE.MeshStandardMaterial({ color: 0x3c4334, roughness: 0.44, metalness: 0.68 }));
  const missileMat = tMat(new THREE.MeshStandardMaterial({ color: 0xeae8e0, roughness: 0.34, metalness: 0.42 }));
  const glowMat = tMat(
    new THREE.MeshBasicMaterial({ color: spec.glowCruiseHex, transparent: true, opacity: 0.85 })
  );
  const boreMat = tMat(new THREE.MeshBasicMaterial({ color: 0x08090b }));

  // 1. Sculpted Lathe Nose Radome (tapered wide base -> sharp forward -Z point)
  const noseLen = jetId === "f24" ? 4.15 : jetId === "s57" ? 3.9 : 3.58;
  const nosePts = [
    new THREE.Vector2(jetId === "s57" ? 0.95 : 0.86, 0.0),
    new THREE.Vector2(0.76, noseLen * 0.24),
    new THREE.Vector2(0.54, noseLen * 0.48),
    new THREE.Vector2(0.3, noseLen * 0.74),
    new THREE.Vector2(0.1, noseLen * 0.92),
    new THREE.Vector2(0.015, noseLen),
  ];
  const noseCone = new THREE.Mesh(
    tGeo(new THREE.LatheGeometry(nosePts, jetId === "s57" ? 6 : 20)).rotateX(-Math.PI / 2),
    darkSpineMat
  );
  noseCone.scale.set(jetId === "s57" ? 1.18 : 1.06, jetId === "s57" ? 0.56 : 0.7, 1.0);
  noseCone.position.set(0, 0.02, -3.8);
  noseCone.castShadow = true;
  root.add(noseCone);

  const noseCollar = new THREE.Mesh(tGeo(new THREE.BoxGeometry(jetId === "s57" ? 1.98 : 1.72, 1.0, 0.45)), bodyMat);
  noseCollar.position.set(0, 0.02, -3.85);
  root.add(noseCollar);

  const pitot = new THREE.Mesh(
    tGeo(new THREE.CylinderGeometry(0.014, 0.028, 0.9, 8)).rotateX(Math.PI / 2),
    darkMetalMat
  );
  pitot.position.set(0, 0.02, -3.8 - noseLen - 0.35);
  root.add(pitot);

  // Main blended fuselage
  const fuseW = jetId === "s57" ? 2.15 : jetId === "f24" ? 1.52 : 1.72;
  const fuseH = jetId === "s57" ? 0.88 : 1.04;
  const fuselage = new THREE.Mesh(tGeo(new THREE.BoxGeometry(fuseW, fuseH, 7.6)), bodyMat);
  fuselage.position.set(0, 0.02, -0.05);
  fuselage.castShadow = true;
  root.add(fuselage);

  const dorsalSpine = new THREE.Mesh(tGeo(new THREE.BoxGeometry(fuseW * 0.48, 0.44, 5.2)), darkSpineMat);
  dorsalSpine.position.set(0, fuseH * 0.5 + 0.16, 1.35);
  root.add(dorsalSpine);

  const belly = new THREE.Mesh(tGeo(new THREE.BoxGeometry(fuseW * 0.82, 0.32, 6.2)), bellyMat);
  belly.position.set(0, -fuseH * 0.5 - 0.08, 0.15);
  root.add(belly);

  // Intakes (dual side for a79/s57/j15, sleek chin intake for f24!)
  if (jetId === "f24") {
    const chinShell = new THREE.Mesh(tGeo(new THREE.BoxGeometry(1.1, 0.56, 3.6)), bodyMat);
    chinShell.position.set(0, -0.62, -2.1);
    root.add(chinShell);
    const chinVoid = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.92, 0.38, 0.24)), boreMat);
    chinVoid.position.set(0, -0.62, -3.82);
    root.add(chinVoid);
  } else {
    const intakeX = jetId === "s57" ? 1.24 : 1.04;
    for (const sx of [-1, 1]) {
      const intakeShell = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.62, 0.68, 3.9)), bodyMat);
      intakeShell.position.set(sx * intakeX, -0.06, -1.65);
      root.add(intakeShell);
      const intakeLip = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.56, 0.6, 0.16)), darkMetalMat);
      intakeLip.position.set(sx * intakeX, -0.06, -3.55);
      root.add(intakeLip);
      const intakeVoid = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.46, 0.48, 0.24)), boreMat);
      intakeVoid.position.set(sx * intakeX, -0.06, -3.48);
      root.add(intakeVoid);
    }
  }

  // 2. Cockpit Interior + Canopy
  const cockpitTub = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.66, 0.35, 1.95)), darkMetalMat);
  cockpitTub.position.set(0, 0.52, -2.1);
  root.add(cockpitTub);
  const pilotHelmet = new THREE.Mesh(tGeo(new THREE.SphereGeometry(0.2, 12, 10)), stripeMat);
  pilotHelmet.position.set(0, 1.02, -1.92);
  root.add(pilotHelmet);
  const hudFrame = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.34, 0.24, 0.04)), hudGlassMat);
  hudFrame.position.set(0, 0.9, -2.75);
  hudFrame.rotation.x = -0.35;
  root.add(hudFrame);

  const canopy = new THREE.Mesh(tGeo(new THREE.SphereGeometry(0.56, 18, 12)), canopyMat);
  canopy.scale.set(0.86, jetId === "f24" ? 1.02 : 0.9, 2.55);
  canopy.position.set(0, 0.82, -2.15);
  root.add(canopy);

  // 3. Wings (unique silhouettes per jet!)
  const wingSpan = jetId === "s57" ? 7.4 : jetId === "j15" ? 6.9 : jetId === "f24" ? 5.9 : 6.75;
  const wingShape = new THREE.Shape();
  if (jetId === "j15") {
    // Full delta cranked wing
    wingShape.moveTo(0.85, -2.6);
    wingShape.lineTo(wingSpan, 1.95);
    wingShape.lineTo(wingSpan, 2.8);
    wingShape.lineTo(0.85, 3.0);
  } else if (jetId === "s57") {
    // Wide stealth diamond wing
    wingShape.moveTo(1.05, -2.5);
    wingShape.lineTo(wingSpan, 0.7);
    wingShape.lineTo(wingSpan, 1.6);
    wingShape.lineTo(1.05, 2.75);
  } else if (jetId === "f24") {
    // Agile slender swept interceptor wing
    wingShape.moveTo(0.75, -1.5);
    wingShape.lineTo(wingSpan, 0.55);
    wingShape.lineTo(wingSpan, 1.55);
    wingShape.lineTo(0.75, 2.05);
  } else {
    wingShape.moveTo(0.85, -2.1);
    wingShape.lineTo(wingSpan, 0.95);
    wingShape.lineTo(wingSpan, 2.15);
    wingShape.lineTo(0.85, 2.25);
  }
  wingShape.closePath();
  const wingGeo = tGeo(
    new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.03,
      bevelThickness: 0.03,
    })
  );
  wingGeo.rotateX(Math.PI / 2);
  wingGeo.computeVertexNormals();

  const rightWing = new THREE.Mesh(wingGeo, bodyMat);
  rightWing.position.set(0, 0.04, 0.0);
  rightWing.castShadow = true;
  root.add(rightWing);
  const leftWing = rightWing.clone();
  leftWing.scale.x = -1;
  leftWing.castShadow = true;
  root.add(leftWing);

  // Forward canards on a79 & j15
  if (jetId === "a79" || jetId === "j15") {
    const canardShape = new THREE.Shape();
    canardShape.moveTo(0.75, -0.5);
    canardShape.lineTo(2.45, 0.35);
    canardShape.lineTo(2.45, 0.9);
    canardShape.lineTo(0.75, 0.75);
    canardShape.closePath();
    const canardGeo = tGeo(
      new THREE.ExtrudeGeometry(canardShape, { depth: 0.08, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.02, bevelThickness: 0.02 })
    );
    canardGeo.rotateX(Math.PI / 2);
    const rightCanard = new THREE.Mesh(canardGeo, darkSpineMat);
    rightCanard.position.set(0, 0.12, -3.25);
    root.add(rightCanard);
    const leftCanard = rightCanard.clone();
    leftCanard.scale.x = -1;
    root.add(leftCanard);
  }

  // Nav lights, stripes, under-wing missiles & guns
  const navRedMat = tMat(new THREE.MeshBasicMaterial({ color: 0xff3b2f }));
  const navGreenMat = tMat(new THREE.MeshBasicMaterial({ color: 0x3bff7a }));
  const aimGeo = tGeo(new THREE.CylinderGeometry(0.085, 0.085, 2.35, 10)).rotateX(Math.PI / 2);
  const aimTipGeo = tGeo(new THREE.ConeGeometry(0.085, 0.38, 10)).rotateX(-Math.PI / 2);
  const missileMeshes: THREE.Mesh[] = [];

  for (const sx of [-1, 1]) {
    const band = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.95, 0.21, 1.35)), stripeMat);
    band.position.set(sx * (wingSpan * 0.6), -0.01, 0.95);
    band.rotation.y = sx * -0.42;
    root.add(band);

    const rail = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.14, 0.16, 2.15)), darkMetalMat);
    rail.position.set(sx * (wingSpan + 0.08), -0.02, 1.25);
    root.add(rail);

    const nav = new THREE.Mesh(tGeo(new THREE.SphereGeometry(0.11, 8, 8)), sx < 0 ? navRedMat : navGreenMat);
    nav.position.set(sx * (wingSpan + 0.08), 0.12, 1.3);
    root.add(nav);

    const gun = new THREE.Mesh(
      tGeo(new THREE.CylinderGeometry(0.1, 0.13, 2.4, 10)).rotateX(Math.PI / 2),
      darkMetalMat
    );
    gun.position.set(sx * 1.95, -0.34, -0.9);
    root.add(gun);
  }

  // Visual guided missile racks up to spec.maxMissiles (max 6)
  const missileOffsets: Array<[number, number, number]> = [
    [-(wingSpan + 0.08), -0.16, 1.22],
    [wingSpan + 0.08, -0.16, 1.22],
    [-4.3, -0.36, 0.9],
    [4.3, -0.36, 0.9],
    [-2.85, -0.38, 0.6],
    [2.85, -0.38, 0.6],
  ];
  for (let i = 0; i < Math.min(spec.maxMissiles, missileOffsets.length); i++) {
    const [mx, my, mz] = missileOffsets[i];
    const m = new THREE.Mesh(aimGeo, missileMat);
    m.position.set(mx, my, mz);
    const tip = new THREE.Mesh(aimTipGeo, stripeMat);
    tip.position.set(0, 0, -1.35);
    m.add(tip);
    root.add(m);
    missileMeshes.push(m);
  }

  // 4. Tail Fins (Single tall fin for f24/j15, twin canted fins for a79, wide stealth V-tails for s57)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(1.75, 0);
  finShape.lineTo(2.45, jetId === "f24" ? 2.45 : 1.85);
  finShape.lineTo(1.55, jetId === "f24" ? 2.45 : 1.85);
  finShape.closePath();
  const finGeo = tGeo(
    new THREE.ExtrudeGeometry(finShape, { depth: 0.11, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.02, bevelThickness: 0.02 })
  );
  finGeo.rotateY(-Math.PI / 2);

  if (jetId === "f24" || jetId === "j15") {
    const centerFin = new THREE.Mesh(finGeo, darkSpineMat);
    centerFin.position.set(0.055, 0.42, 2.15);
    centerFin.castShadow = true;
    root.add(centerFin);
    const cBand = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.15, 0.34, 1.0)), stripeMat);
    cBand.position.set(0, jetId === "f24" ? 2.38 : 1.85, 3.8);
    root.add(cBand);
  } else {
    const cantAngle = jetId === "s57" ? 0.56 : 0.26;
    for (const sx of [-1, 1]) {
      const fin = new THREE.Mesh(finGeo, darkSpineMat);
      fin.position.set(sx * (jetId === "s57" ? 1.05 : 0.72), 0.36, 2.15);
      fin.rotation.z = sx * -cantAngle;
      fin.castShadow = true;
      root.add(fin);
      const finBand = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.15, 0.3, 0.92)), stripeMat);
      finBand.position.set(sx * (jetId === "s57" ? 1.88 : 1.12), jetId === "s57" ? 1.6 : 1.85, 3.85);
      finBand.rotation.z = sx * -cantAngle;
      root.add(finBand);
    }
  }

  for (const sx of [-1, 1]) {
    const stab = new THREE.Mesh(tGeo(new THREE.BoxGeometry(2.05, 0.1, 1.2)), bodyMat);
    stab.position.set(sx * 1.55, 0.02, 3.65);
    stab.rotation.y = sx * -0.38;
    root.add(stab);
  }

  // 5. Afterburner Nozzles (single for f24, twin for others!)
  const nozzleGeo = tGeo(new THREE.CylinderGeometry(0.36, 0.44, 0.85, 14)).rotateX(Math.PI / 2);
  const coneGeo = tGeo(new THREE.ConeGeometry(0.3, 2.0, 12)).rotateX(Math.PI / 2);
  let exhaustGlow: THREE.Mesh;
  let exhaustGlowRight: THREE.Mesh | undefined;

  if (jetId === "f24") {
    const noz = new THREE.Mesh(nozzleGeo, nozzleMat);
    noz.scale.setScalar(1.22);
    noz.position.set(0, 0, 3.95);
    root.add(noz);
    exhaustGlow = new THREE.Mesh(coneGeo, glowMat);
    exhaustGlow.scale.setScalar(1.22);
    exhaustGlow.position.set(0, 0, 5.1);
    root.add(exhaustGlow);
  } else {
    const engX = jetId === "s57" ? 0.62 : 0.46;
    exhaustGlow = new THREE.Mesh(coneGeo, glowMat);
    exhaustGlow.position.set(-engX, 0.0, 4.95);
    root.add(exhaustGlow);
    exhaustGlowRight = new THREE.Mesh(coneGeo, glowMat);
    exhaustGlowRight.position.set(engX, 0.0, 4.95);
    root.add(exhaustGlowRight);
    for (const sx of [-1, 1]) {
      const noz = new THREE.Mesh(nozzleGeo, nozzleMat);
      noz.position.set(sx * engX, 0.0, 3.95);
      root.add(noz);
    }
  }

  const propeller = new THREE.Group();
  propeller.position.z = -3.4;
  root.add(propeller);

  // 6. Under-wing Bombs
  const pylonGeo = tGeo(new THREE.BoxGeometry(0.12, 0.34, 1.25));
  const bombGeo = tGeo(new THREE.CylinderGeometry(0.16, 0.19, 1.65, 10)).rotateX(Math.PI / 2);
  const bombFinGeo = tGeo(new THREE.BoxGeometry(0.42, 0.42, 0.25));
  const bombOffsets: Array<[number, number, number]> = [
    [-2.05, -0.52, 0.55],
    [2.05, -0.52, 0.55],
    [-3.65, -0.46, 0.85],
    [3.65, -0.46, 0.85],
  ];
  const bombMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < Math.min(spec.maxBombs, bombOffsets.length); i++) {
    const [bx, by, bz] = bombOffsets[i];
    const pylon = new THREE.Mesh(pylonGeo, darkMetalMat);
    pylon.position.set(bx, by + 0.28, bz);
    root.add(pylon);
    const bm = new THREE.Mesh(bombGeo, bombMat);
    bm.position.set(bx, by, bz);
    const fins = new THREE.Mesh(bombFinGeo, stripeMat);
    fins.position.set(0, 0, 0.72);
    bm.add(fins);
    root.add(bm);
    bombMeshes.push(bm);
  }

  const muzzleLeft = new THREE.Object3D();
  muzzleLeft.position.set(-1.95, -0.34, -2.15);
  root.add(muzzleLeft);
  const muzzleRight = new THREE.Object3D();
  muzzleRight.position.set(1.95, -0.34, -2.15);
  root.add(muzzleRight);

  let pulseT = 0;

  return {
    root,
    propeller,
    bombMeshes,
    missileMeshes,
    muzzleLeft,
    muzzleRight,
    exhaustGlow,
    exhaustGlowRight,
    setBombsVisible: (countLeft: number) => {
      for (let i = 0; i < bombMeshes.length; i++) bombMeshes[i].visible = i < countLeft;
    },
    setMissilesVisible: (countLeft: number) => {
      for (let i = 0; i < missileMeshes.length; i++) missileMeshes[i].visible = i < countLeft;
    },
    updateProp: (dt: number, boosting = false, braking = false) => {
      pulseT += dt * 36;
      const baseScaleZ = boosting ? 1.65 : braking ? 0.48 : 0.96;
      const flicker = baseScaleZ + Math.sin(pulseT) * 0.14;
      const rad = boosting ? 1.24 : braking ? 0.72 : 0.96;
      exhaustGlow.scale.set(rad, rad, flicker);
      if (exhaustGlowRight) exhaustGlowRight.scale.set(rad, rad, flicker);
      glowMat.color.setHex(boosting ? spec.glowBoostHex : spec.glowCruiseHex);
      glowMat.opacity = boosting ? 0.96 : braking ? 0.42 : 0.78;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function buildAircraftModel(textures?: ProceduralTextures): AircraftRig {
  return buildJetModel("a79", textures);
}

export interface AircraftFlightState {
  jetId: JetId;
  x: number;
  y: number;
  z: number;
  yaw: number; // 0 = -Z
  pitch: number; // radians (+ nose up)
  roll: number; // radians (+ roll left)
  speed: number; // m/s
  hp: number;
  maxHp: number;
  timeLeft: number;
  bombsLeft: number;
  missilesLeft: number;
  maxMissiles: number;
  flaresLeft: number;
  flareCooldown: number;
  missileCooldown: number;
  gunCooldown: number;
  bombCooldown: number;
  targetX: number;
  targetZ: number;
  strikeFired: boolean;
}

export function createAircraftState(
  startX: number,
  startY: number,
  startZ: number,
  yaw: number,
  targetX: number,
  targetZ: number,
  durationSec = 38,
  bombs?: number,
  jetId: JetId = "a79"
): AircraftFlightState {
  const spec = JET_SPECS[jetId];
  return {
    jetId,
    x: startX,
    y: startY,
    z: startZ,
    yaw,
    pitch: -0.05,
    roll: 0,
    speed: spec.cruiseSpeed,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    timeLeft: durationSec,
    bombsLeft: bombs ?? spec.maxBombs,
    missilesLeft: spec.maxMissiles,
    maxMissiles: spec.maxMissiles,
    flaresLeft: spec.maxFlares,
    flareCooldown: 0,
    missileCooldown: 0,
    gunCooldown: 0,
    bombCooldown: 0,
    targetX,
    targetZ,
    strikeFired: false,
  };
}

/**
 * Pure piloted jet kinematics scaled per JetSpec (cruise / afterburner boost / airbrake dive).
 */
export function stepPilotAircraft(
  st: AircraftFlightState,
  input: { steerX: number; pitchY: number; boost: boolean; brake: boolean },
  dt: number
): void {
  const spec = JET_SPECS[st.jetId] ?? JET_SPECS.a79;
  st.timeLeft = Math.max(0, st.timeLeft - dt);
  st.gunCooldown = Math.max(0, st.gunCooldown - dt);
  st.bombCooldown = Math.max(0, st.bombCooldown - dt);
  st.missileCooldown = Math.max(0, st.missileCooldown - dt);
  st.flareCooldown = Math.max(0, st.flareCooldown - dt);

  const targetSpeed = input.boost ? spec.boostSpeed : input.brake ? spec.brakeSpeed : spec.cruiseSpeed;
  st.speed += (targetSpeed - st.speed) * Math.min(1, dt * 3.4);

  const yawRate = -input.steerX * (input.brake ? spec.turnRate * 0.8 : spec.turnRate);
  st.yaw += yawRate * dt;

  const maxBank = input.brake ? 0.45 : 0.78;
  const targetRoll = Math.max(-maxBank, Math.min(maxBank, -input.steerX * 0.65));
  st.roll += (targetRoll - st.roll) * Math.min(1, dt * 7.2);

  const targetPitch = Math.max(-0.56, Math.min(0.48, input.pitchY * 0.56));
  st.pitch += (targetPitch - st.pitch) * Math.min(1, dt * 5.2);

  // Soft boundary auto-steer back toward arena center across the expanded 1400m canyon
  const distFromCenter = Math.hypot(st.x, st.z);
  if (distFromCenter > PLAYABLE_RADIUS - 30) {
    const toCenterYaw = Math.atan2(st.x, st.z);
    let diff = toCenterYaw - st.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    st.yaw += Math.max(-1.55 * dt, Math.min(1.55 * dt, diff * 1.9 * dt));
  }

  const cosP = Math.cos(st.pitch);
  st.x += -Math.sin(st.yaw) * cosP * st.speed * dt;
  st.y += Math.sin(st.pitch) * st.speed * dt;
  st.z += -Math.cos(st.yaw) * cosP * st.speed * dt;

  const minAlt = groundHeightAt(st.x, st.z) + 22;
  if (st.y < minAlt) {
    st.y = minAlt;
    if (st.pitch < 0.05) st.pitch = 0.05;
  } else if (st.y > 152) {
    st.y = 152;
    if (st.pitch > 0) st.pitch = 0;
  }
}

export function predictBombImpact(
  st: AircraftFlightState,
  gravity = 22
): { x: number; y: number; z: number; flightTime: number } {
  const vx = -Math.sin(st.yaw) * Math.cos(st.pitch) * st.speed;
  const vy = Math.sin(st.pitch) * st.speed - 2.0;
  const vz = -Math.cos(st.yaw) * Math.cos(st.pitch) * st.speed;
  let estY = groundHeightAt(st.x, st.z);
  let t = 0.5;
  let ix = st.x;
  let iz = st.z;
  for (let pass = 0; pass < 2; pass++) {
    const h = Math.max(2, st.y - 1.1 - estY);
    const disc = Math.max(0, vy * vy + 2 * gravity * h);
    t = Math.max(0.2, (vy + Math.sqrt(disc)) / gravity);
    ix = st.x + vx * t;
    iz = st.z + vz * t;
    estY = groundHeightAt(ix, iz);
  }
  return { x: ix, y: estY, z: iz, flightTime: t };
}
