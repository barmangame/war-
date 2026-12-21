import * as THREE from "three";
import { clampToPlayableArea, groundHeightAt, PLAYABLE_RADIUS } from "./terrainMath";
import type { ProceduralTextures } from "./textures";

export interface HelicopterRig {
  root: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
  chinTurret: THREE.Group;
  muzzleChin: THREE.Object3D;
  rocketPodLeft: THREE.Group;
  rocketPodRight: THREE.Group;
  missileMeshes: THREE.Mesh[];
  setMissilesVisible: (countLeft: number) => void;
  updateRotors: (dt: number, throttle01?: number) => void;
  setChinAim: (yaw: number, pitch: number) => void;
  dispose: () => void;
}

/**
 * High-Detail 3D H-52 Thunder Attack Helicopter Gunship:
 * - Sculpted stepped tandem gunship fuselage (ExtrudeGeometry) with airframe panel camo & bump
 * - Clearcoat tandem armored cockpit with gunner + pilot helmets & glowing green HUD
 * - Nose FLIR targeting turret + chin-mounted 30mm 3-barrel rotary turret
 * - Twin dorsal turboshaft engines with infrared exhaust shrouds
 * - Stub wings with 19-tube Hydra rocket pods + 4 AGM-114 Hellfire anti-tank missiles
 * - 4-blade swept main rotor + translucent motion blur disc + 4-blade tail rotor
 */
export function buildHelicopterModel(textures?: ProceduralTextures): HelicopterRig {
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

  const hullMat = tMat(
    new THREE.MeshStandardMaterial({
      color: textures ? 0x9aa494 : 0x3b4437,
      map: textures?.airframeCamo ?? null,
      bumpMap: textures?.airframeBump ?? null,
      bumpScale: 0.028,
      roughness: 0.48,
      metalness: 0.44,
    })
  );
  const darkArmorMat = tMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a2f2c,
      bumpMap: textures?.airframeBump ?? null,
      bumpScale: 0.02,
      roughness: 0.45,
      metalness: 0.6,
    })
  );
  const gunMetalMat = tMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d2023,
      roughness: 0.28,
      metalness: 0.88,
    })
  );
  const stripeMat = tMat(
    new THREE.MeshStandardMaterial({
      color: 0xe3b459,
      roughness: 0.4,
      metalness: 0.35,
    })
  );
  const missileBodyMat = tMat(
    new THREE.MeshStandardMaterial({
      color: 0x2b3127,
      roughness: 0.42,
      metalness: 0.55,
    })
  );
  const canopyMat = tMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x4589ad,
      emissive: 0x0b2a3b,
      emissiveIntensity: 0.42,
      roughness: 0.06,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.72,
    })
  );
  const hudMat = tMat(
    new THREE.MeshBasicMaterial({
      color: 0x5effb2,
      transparent: true,
      opacity: 0.86,
    })
  );
  const opticGlassMat = tMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a5f82,
      emissive: 0x0e4c70,
      emissiveIntensity: 0.65,
      roughness: 0.08,
      metalness: 0.9,
    })
  );
  const rotorBlurMat = tMat(
    new THREE.MeshBasicMaterial({
      color: 0xcfd6ce,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const boreMat = tMat(new THREE.MeshBasicMaterial({ color: 0x090a0c }));

  // 1. Sculpted Stepped Attack Fuselage Body (pointing -Z)
  const sideShape = new THREE.Shape();
  sideShape.moveTo(-4.4, -0.35); // nose tip
  sideShape.lineTo(-3.1, 0.22); // nose deck
  sideShape.lineTo(-1.8, 0.65); // front gunner coaming
  sideShape.lineTo(-0.35, 0.95); // rear pilot roof
  sideShape.lineTo(1.7, 0.92); // rotor mast housing
  sideShape.lineTo(2.4, 0.35);
  sideShape.lineTo(6.6, 0.24); // tail boom top
  sideShape.lineTo(6.9, -0.18); // tail boom bottom
  sideShape.lineTo(2.1, -0.45);
  sideShape.lineTo(-0.5, -0.78); // armored belly tub
  sideShape.lineTo(-3.6, -0.68);
  sideShape.closePath();

  const fuselageGeo = tGeo(
    new THREE.ExtrudeGeometry(sideShape, {
      depth: 1.06,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.08,
      bevelThickness: 0.08,
    })
  );
  fuselageGeo.translate(0, 0, -0.53);
  fuselageGeo.rotateY(-Math.PI / 2);
  fuselageGeo.computeVertexNormals();

  const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
  fuselage.castShadow = true;
  root.add(fuselage);

  // Side cheek armor sponsons & avionics bays
  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.42, 0.56, 3.8)), darkArmorMat);
    cheek.position.set(sx * 0.68, -0.22, -0.85);
    root.add(cheek);
  }

  // 2. Stepped Tandem Cockpit Glass + Crew Helmets + Glowing Green HUD
  const cockpitTub = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.76, 0.34, 2.75)), gunMetalMat);
  cockpitTub.position.set(0, 0.58, -1.65);
  root.add(cockpitTub);

  const gunnerHelmet = new THREE.Mesh(tGeo(new THREE.SphereGeometry(0.2, 12, 10)), stripeMat);
  gunnerHelmet.position.set(0, 0.86, -2.35);
  root.add(gunnerHelmet);
  const pilotHelmet = new THREE.Mesh(tGeo(new THREE.SphereGeometry(0.21, 12, 10)), stripeMat);
  pilotHelmet.position.set(0, 1.04, -1.25);
  root.add(pilotHelmet);

  const hudGlass = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.3, 0.22, 0.04)), hudMat);
  hudGlass.position.set(0, 0.92, -2.8);
  hudGlass.rotation.x = -0.3;
  root.add(hudGlass);

  const frontCanopy = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.88, 0.52, 1.55)), canopyMat);
  frontCanopy.position.set(0, 0.78, -2.25);
  frontCanopy.rotation.x = 0.26;
  root.add(frontCanopy);

  const rearCanopy = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.92, 0.56, 1.55)), canopyMat);
  rearCanopy.position.set(0, 0.98, -1.05);
  rearCanopy.rotation.x = 0.1;
  root.add(rearCanopy);

  // 3. Nose FLIR / Laser Target Acquisition Turret
  const flirHousing = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.28, 0.32, 0.42, 14)), darkArmorMat);
  flirHousing.position.set(0, -0.34, -4.35);
  root.add(flirHousing);
  const flirBall = new THREE.Mesh(tGeo(new THREE.SphereGeometry(0.27, 14, 12)), opticGlassMat);
  flirBall.position.set(0, -0.34, -4.52);
  root.add(flirBall);

  // 4. Chin-Mounted 30mm 3-Barrel Gatling Turret
  const chinTurret = new THREE.Group();
  chinTurret.position.set(0, -0.78, -2.85);
  root.add(chinTurret);

  const turretBase = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.22, 12)), gunMetalMat);
  chinTurret.add(turretBase);

  const chinPitchGroup = new THREE.Group();
  chinPitchGroup.position.set(0, -0.1, -0.05);
  chinTurret.add(chinPitchGroup);

  const gunReceiver = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.28, 0.22, 0.68)), darkArmorMat);
  chinPitchGroup.add(gunReceiver);

  const barrelGeo = tGeo(new THREE.CylinderGeometry(0.028, 0.028, 1.35, 8)).rotateX(Math.PI / 2);
  for (const [bx, by] of [[0, 0.04], [-0.04, -0.03], [0.04, -0.03]]) {
    const b = new THREE.Mesh(barrelGeo, gunMetalMat);
    b.position.set(bx, by, -0.85);
    chinPitchGroup.add(b);
  }
  const muzzleChin = new THREE.Object3D();
  muzzleChin.position.set(0, 0, -1.56);
  chinPitchGroup.add(muzzleChin);

  // 5. Twin Dorsal Turboshaft Engines + Infrared Exhaust Shrouds
  for (const sx of [-1, 1]) {
    const pod = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.32, 0.36, 2.75, 14)).rotateX(Math.PI / 2), hullMat);
    pod.position.set(sx * 0.72, 0.66, 0.75);
    pod.castShadow = true;
    root.add(pod);

    const intake = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.26, 0.28, 0.28, 12)).rotateX(Math.PI / 2), gunMetalMat);
    intake.position.set(sx * 0.72, 0.66, -0.65);
    root.add(intake);
    const intakeVoid = new THREE.Mesh(tGeo(new THREE.CircleGeometry(0.22, 12)), boreMat);
    intakeVoid.position.set(sx * 0.72, 0.66, -0.8);
    intakeVoid.rotation.y = Math.PI;
    root.add(intakeVoid);

    const exhaust = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.46, 0.38, 0.75)), darkArmorMat);
    exhaust.position.set(sx * 0.78, 0.68, 2.25);
    exhaust.rotation.y = sx * 0.22;
    root.add(exhaust);
  }

  // 6. Stub Wings + Hydra 19-Tube Rocket Pods + 4 Hellfire Anti-Tank Missiles
  const wingGeo = tGeo(new THREE.BoxGeometry(4.85, 0.16, 1.18));
  const stubWing = new THREE.Mesh(wingGeo, hullMat);
  stubWing.position.set(0, 0.06, 0.22);
  stubWing.castShadow = true;
  root.add(stubWing);

  const pylonGeo = tGeo(new THREE.BoxGeometry(0.12, 0.34, 0.85));
  const podCylGeo = tGeo(new THREE.CylinderGeometry(0.28, 0.28, 1.65, 14)).rotateX(Math.PI / 2);
  const podFaceGeo = tGeo(new THREE.CircleGeometry(0.24, 14));
  const hellfireBodyGeo = tGeo(new THREE.CylinderGeometry(0.085, 0.085, 1.55, 10)).rotateX(Math.PI / 2);
  const hellfireConeGeo = tGeo(new THREE.ConeGeometry(0.085, 0.24, 10)).rotateX(-Math.PI / 2);

  const rocketPodLeft = new THREE.Group();
  rocketPodLeft.position.set(-1.55, -0.34, 0.12);
  const rocketPodRight = new THREE.Group();
  rocketPodRight.position.set(1.55, -0.34, 0.12);
  root.add(rocketPodLeft, rocketPodRight);

  for (const [podGroup, sx] of [
    [rocketPodLeft, -1],
    [rocketPodRight, 1],
  ] as const) {
    const pylon = new THREE.Mesh(pylonGeo, darkArmorMat);
    pylon.position.set(0, 0.24, 0.05);
    podGroup.add(pylon);

    const podBody = new THREE.Mesh(podCylGeo, darkArmorMat);
    podGroup.add(podBody);

    const podFace = new THREE.Mesh(podFaceGeo, boreMat);
    podFace.position.z = -0.84;
    podFace.rotation.y = Math.PI;
    podGroup.add(podFace);

    const band = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.285, 0.285, 0.18, 14)).rotateX(Math.PI / 2), stripeMat);
    band.position.z = -0.45;
    podGroup.add(band);

    const wingTip = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.16, 0.42, 1.3)), darkArmorMat);
    wingTip.position.set(sx * 2.46, 0.02, 0.22);
    root.add(wingTip);
  }

  // 4 Outer-pylon Hellfire ATGMs (2 per side)
  const missileOffsets: Array<[number, number, number]> = [
    [-2.18, -0.3, 0.05],
    [2.18, -0.3, 0.05],
    [-2.42, -0.44, 0.08],
    [2.42, -0.44, 0.08],
  ];
  const missileMeshes: THREE.Mesh[] = [];
  for (const [mx, my, mz] of missileOffsets) {
    const m = new THREE.Mesh(hellfireBodyGeo, missileBodyMat);
    m.position.set(mx, my, mz);
    const tip = new THREE.Mesh(hellfireConeGeo, opticGlassMat);
    tip.position.z = -0.88;
    const fin = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.28, 0.28, 0.14)), stripeMat);
    fin.position.z = 0.62;
    m.add(tip, fin);
    root.add(m);
    missileMeshes.push(m);
  }

  // 7. Heavy Tactical Landing Skids & Struts
  const skidGeo = tGeo(new THREE.CylinderGeometry(0.06, 0.06, 4.3, 10)).rotateX(Math.PI / 2);
  const strutGeo = tGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.95, 8));
  for (const sx of [-1, 1]) {
    const skid = new THREE.Mesh(skidGeo, gunMetalMat);
    skid.position.set(sx * 1.12, -1.24, -0.35);
    root.add(skid);

    for (const sz of [-1.45, 0.75]) {
      const strut = new THREE.Mesh(strutGeo, gunMetalMat);
      strut.position.set(sx * 0.88, -0.86, sz);
      strut.rotation.z = sx * 0.48;
      root.add(strut);
    }
  }

  // 8. Swept Vertical Tail Fin, Horizontal Stabilator & 4-Blade Tail Rotor
  const tailFinShape = new THREE.Shape();
  tailFinShape.moveTo(0, 0);
  tailFinShape.lineTo(1.25, 0);
  tailFinShape.lineTo(1.95, 1.65);
  tailFinShape.lineTo(1.25, 1.65);
  tailFinShape.closePath();
  const tailFinGeo = tGeo(
    new THREE.ExtrudeGeometry(tailFinShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.02,
      bevelThickness: 0.02,
    })
  );
  tailFinGeo.translate(0, 0, -0.07);
  tailFinGeo.rotateY(-Math.PI / 2);

  const tailFin = new THREE.Mesh(tailFinGeo, hullMat);
  tailFin.position.set(0, 0.12, 5.45);
  tailFin.castShadow = true;
  root.add(tailFin);

  const tailStab = new THREE.Mesh(tGeo(new THREE.BoxGeometry(2.25, 0.1, 0.65)), darkArmorMat);
  tailStab.position.set(0, 0.25, 6.25);
  root.add(tailStab);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(-0.22, 1.48, 6.72);
  root.add(tailRotor);
  const trHub = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 10)).rotateZ(Math.PI / 2), gunMetalMat);
  tailRotor.add(trHub);
  const trBladeGeo = tGeo(new THREE.BoxGeometry(0.03, 1.45, 0.14));
  for (const ang of [0, Math.PI / 2]) {
    const tb = new THREE.Mesh(trBladeGeo, darkArmorMat);
    tb.rotation.x = ang;
    tailRotor.add(tb);
  }

  // 9. Mast + 4-Blade Swept Main Rotor + Translucent Motion Blur Disc
  const mast = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.15, 0.22, 0.72, 12)), gunMetalMat);
  mast.position.set(0, 1.24, 0.25);
  root.add(mast);

  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.62, 0.25);
  root.add(mainRotor);

  const hub = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.22, 12)), gunMetalMat);
  mainRotor.add(hub);
  const sensorCap = new THREE.Mesh(tGeo(new THREE.SphereGeometry(0.24, 12, 10)), opticGlassMat);
  sensorCap.position.y = 0.18;
  mainRotor.add(sensorCap);

  const bladeGeo = tGeo(new THREE.BoxGeometry(0.28, 0.04, 5.15));
  const tipCapGeo = tGeo(new THREE.BoxGeometry(0.3, 0.045, 0.42));
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = (i * Math.PI) / 2;
    const blade = new THREE.Mesh(bladeGeo, darkArmorMat);
    blade.position.z = -2.8;
    blade.castShadow = true;
    const tip = new THREE.Mesh(tipCapGeo, stripeMat);
    tip.position.z = -5.2;
    arm.add(blade, tip);
    mainRotor.add(arm);
  }

  const blurDisc = new THREE.Mesh(tGeo(new THREE.RingGeometry(1.1, 5.35, 32)).rotateX(-Math.PI / 2), rotorBlurMat);
  blurDisc.position.y = -0.02;
  mainRotor.add(blurDisc);

  return {
    root,
    mainRotor,
    tailRotor,
    chinTurret,
    muzzleChin,
    rocketPodLeft,
    rocketPodRight,
    missileMeshes,
    setMissilesVisible: (countLeft: number) => {
      for (let i = 0; i < missileMeshes.length; i++) {
        missileMeshes[i].visible = i < countLeft;
      }
    },
    updateRotors: (dt: number, throttle01 = 1) => {
      const spinSpeed = 16 + throttle01 * 12;
      mainRotor.rotation.y += spinSpeed * dt;
      tailRotor.rotation.x += spinSpeed * 2.2 * dt;
      rotorBlurMat.opacity = 0.05 + throttle01 * 0.13;
    },
    setChinAim: (yaw: number, pitch: number) => {
      chinTurret.rotation.y = Math.max(-1.4, Math.min(1.4, yaw));
      chinPitchGroup.rotation.x = Math.max(-0.85, Math.min(0.28, pitch));
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export interface HelicopterFlightState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number; // 0 = -Z
  pitch: number;
  roll: number;
  speed: number; // m/s ground speed
  timeLeft: number;
  rocketsLeft: number;
  missilesLeft: number;
  gunCooldown: number;
  rocketCooldown: number;
  missileCooldown: number;
  hover: boolean;
}

export function createHelicopterState(
  startX: number,
  startY: number,
  startZ: number,
  yaw = 0,
  durationSec = 48,
  rockets = 16,
  missiles = 4
): HelicopterFlightState {
  return {
    x: startX,
    y: startY,
    z: startZ,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    pitch: 0,
    roll: 0,
    speed: 0,
    timeLeft: durationSec,
    rocketsLeft: rockets,
    missilesLeft: missiles,
    gunCooldown: 0,
    rocketCooldown: 0,
    missileCooldown: 0,
    hover: false,
  };
}

/**
 * Pure hover-capable 3D Attack Helicopter Gunship kinematics:
 * - Supports agile forward sprint (~100 km/h), lateral strafe, yaw turn, climb/descend, & auto-hover stabilization.
 * - Clamps cleanly inside the 520m canyon radius and safely above terrain/mesas.
 */
export function stepHelicopterFlight(
  st: HelicopterFlightState,
  input: {
    moveZ: number; // +1 forward, -1 reverse
    strafeX: number; // +1 right, -1 left
    turnYaw: number; // +1 turn left, -1 turn right
    climb: number; // +1 up, -1 down
    hover: boolean;
    boost: boolean;
  },
  dt: number
): void {
  st.timeLeft = Math.max(0, st.timeLeft - dt);
  st.gunCooldown = Math.max(0, st.gunCooldown - dt);
  st.rocketCooldown = Math.max(0, st.rocketCooldown - dt);
  st.missileCooldown = Math.max(0, st.missileCooldown - dt);
  st.hover = input.hover;

  // Yaw rotation
  const turnRate = input.hover ? 1.55 : 1.35;
  st.yaw += input.turnYaw * turnRate * dt;

  // Horizontal velocity in aircraft heading basis
  const fwdX = -Math.sin(st.yaw);
  const fwdZ = -Math.cos(st.yaw);
  const rightX = Math.cos(st.yaw);
  const rightZ = -Math.sin(st.yaw);

  const maxFwd = input.boost ? 28.0 : 21.0;
  const maxStrafe = 13.5;

  const targetVx = input.hover
    ? 0
    : fwdX * input.moveZ * maxFwd + rightX * input.strafeX * maxStrafe;
  const targetVz = input.hover
    ? 0
    : fwdZ * input.moveZ * maxFwd + rightZ * input.strafeX * maxStrafe;

  const accelAlpha = 1 - Math.exp(-(input.hover ? 4.2 : 2.9) * dt);
  st.vx += (targetVx - st.vx) * accelAlpha;
  st.vz += (targetVz - st.vz) * accelAlpha;

  const targetVy = input.climb * 12.0;
  st.vy += (targetVy - st.vy) * (1 - Math.exp(-4.5 * dt));

  st.x += st.vx * dt;
  st.z += st.vz * dt;
  st.y += st.vy * dt;

  const clamped = clampToPlayableArea(st.x, st.z, 22);
  st.x = clamped.x;
  st.z = clamped.z;
  if (clamped.clamped) {
    st.vx *= 0.4;
    st.vz *= 0.4;
  }

  const minAlt = groundHeightAt(st.x, st.z) + 6.0;
  const maxAlt = 118;
  if (st.y < minAlt) {
    st.y = minAlt;
    if (st.vy < 0) st.vy = 0;
  } else if (st.y > maxAlt) {
    st.y = maxAlt;
    if (st.vy > 0) st.vy = 0;
  }

  st.speed = Math.hypot(st.vx, st.vz);

  // Express velocity in local gunship axes for realistic nose-down acceleration & banking
  const localFwd = st.vx * fwdX + st.vz * fwdZ;
  const localRight = st.vx * rightX + st.vz * rightZ;
  const desiredPitch = Math.max(-0.34, Math.min(0.28, -localFwd * 0.014));
  const desiredRoll = Math.max(-0.42, Math.min(0.42, -localRight * 0.024 + input.turnYaw * 0.16));

  st.pitch += (desiredPitch - st.pitch) * (1 - Math.exp(-6.2 * dt));
  st.roll += (desiredRoll - st.roll) * (1 - Math.exp(-6.2 * dt));
}
