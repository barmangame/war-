import * as THREE from "three";
import { CAPTURE_ZONES, clampToPlayableArea, driveSurfaceHeightAt, groundHeightAt } from "./terrainMath";
import type { InfantryWeapon, WorldBoxCollider } from "./types";

export type InfantryTeam = "ally" | "enemy";
export type InfantryRole = "rifle" | "rpg";

export interface InfantrySimState {
  id: string;
  team: InfantryTeam;
  role: InfantryRole;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  fireCooldown: number;
  telegraphTimer: number; // RPG pre-fire laser/flare warning
  assignedZone: "A" | "B" | "C";
  strafeSign: 1 | -1;
  walkPhase: number;
  deadTimer: number;
}

export interface InfantrySpawnSpec {
  team: InfantryTeam;
  role: InfantryRole;
  x: number;
  z: number;
  assignedZone: "A" | "B" | "C";
}

export interface RpgRocketState {
  active: boolean;
  team: InfantryTeam;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  mesh: THREE.Group;
  trailTimer: number;
}

export interface InfantryRigHandle {
  root: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  weaponPivot: THREE.Group;
  muzzle: THREE.Object3D;
  beacon: THREE.Mesh;
  telegraphGlow: THREE.Mesh;
  syncPose: (st: InfantrySimState, elapsed: number) => void;
}

export interface SharedInfantryAssets {
  createRig: (team: InfantryTeam, role: InfantryRole) => InfantryRigHandle;
  createRocketMesh: () => THREE.Group;
  dispose: () => void;
}

/**
 * Generates initial battle infantry squads around forward lanes and Capture Zones A / B / C.
 */
export function getBattleInfantrySpawns(wave: number): InfantrySpawnSpec[] {
  const spawns: InfantrySpawnSpec[] = [
    // Allied Rifle & RPG Fireteams advancing across all 3 capture corridors
    { team: "ally", role: "rifle", x: -214, z: 120, assignedZone: "A" },
    { team: "ally", role: "rpg", x: -206, z: 132, assignedZone: "A" },
    { team: "ally", role: "rifle", x: -12, z: 126, assignedZone: "B" },
    { team: "ally", role: "rpg", x: 12, z: 128, assignedZone: "B" },
    { team: "ally", role: "rifle", x: 206, z: 122, assignedZone: "C" },
    { team: "ally", role: "rpg", x: 218, z: 134, assignedZone: "C" },

    // Enemy Garrison Infantry Squads defending Towns, Citadel & Fuel Depot
    { team: "enemy", role: "rifle", x: -232, z: -28, assignedZone: "A" },
    { team: "enemy", role: "rpg", x: -214, z: -38, assignedZone: "A" },
    { team: "enemy", role: "rifle", x: -18, z: -34, assignedZone: "B" },
    { team: "enemy", role: "rpg", x: 18, z: -36, assignedZone: "B" },
    { team: "enemy", role: "rifle", x: 0, z: -64, assignedZone: "B" },
    { team: "enemy", role: "rifle", x: 216, z: 6, assignedZone: "C" },
    { team: "enemy", role: "rpg", x: 235, z: -8, assignedZone: "C" },
  ];

  if (wave >= 2) {
    spawns.push(
      { team: "enemy", role: "rpg", x: -222, z: -96, assignedZone: "A" },
      { team: "enemy", role: "rifle", x: 8, z: -110, assignedZone: "B" },
      { team: "enemy", role: "rpg", x: 218, z: -90, assignedZone: "C" }
    );
  }
  if (wave >= 3) {
    spawns.push(
      { team: "enemy", role: "rpg", x: -45, z: -72, assignedZone: "B" },
      { team: "enemy", role: "rpg", x: 45, z: -72, assignedZone: "B" }
    );
  }

  return spawns;
}

export interface InfantryStepResult {
  fireTracer?: {
    fromX: number;
    fromY: number;
    fromZ: number;
    toX: number;
    toY: number;
    toZ: number;
    targetKind: "tank" | "infantry";
    targetId: string;
    damage: number;
  };
  fireRpg?: {
    fromX: number;
    fromY: number;
    fromZ: number;
    vx: number;
    vy: number;
    vz: number;
  };
}

/**
 * Pure infantry squad AI & ballistic step:
 * - Advances toward assigned capture zone if far
 * - Dodges away from nearby tanks (< 11m) or takes skirmish spacing
 * - Riflemen fire rapid bursts; RPG gunners telegraph 0.55s before firing AT rockets at tanks
 */
export function stepInfantryUnit(
  unit: InfantrySimState,
  nearestEnemyTank: { id: string; x: number; z: number; vx: number; vz: number } | null,
  nearestEnemySoldier: { id: string; x: number; z: number } | null,
  nearbyAllTanks: Array<{ x: number; z: number }>,
  dt: number,
  randFn: () => number = Math.random
): InfantryStepResult {
  if (!unit.alive) {
    unit.deadTimer += dt;
    return {};
  }

  unit.fireCooldown = Math.max(0, unit.fireCooldown - dt);

  const zoneDef = CAPTURE_ZONES.find((c) => c.id === unit.assignedZone) ?? CAPTURE_ZONES[1];
  const distZone = Math.hypot(zoneDef.x - unit.x, zoneDef.z - unit.z);

  const tankDist = nearestEnemyTank ? Math.hypot(nearestEnemyTank.x - unit.x, nearestEnemyTank.z - unit.z) : Infinity;
  const infDist = nearestEnemySoldier
    ? Math.hypot(nearestEnemySoldier.x - unit.x, nearestEnemySoldier.z - unit.z)
    : Infinity;

  // Determine tactical move target
  let goalX = zoneDef.x + unit.strafeSign * 9;
  let goalZ = zoneDef.z + (unit.team === "ally" ? 8 : -8);
  const moveSpeed = unit.role === "rifle" ? 5.1 : 4.2;

  if (unit.role === "rpg" && nearestEnemyTank && tankDist < 125) {
    // RPG specialists hold optimal 32-85m ambush standoff from enemy tanks
    const inv = 1 / Math.max(1, tankDist);
    const dx = nearestEnemyTank.x - unit.x;
    const dz = nearestEnemyTank.z - unit.z;
    if (tankDist < 26) {
      goalX = unit.x - dx * inv * 18 - dz * inv * unit.strafeSign * 10;
      goalZ = unit.z - dz * inv * 18 + dx * inv * unit.strafeSign * 10;
    } else if (tankDist > 78) {
      goalX = unit.x + dx * inv * 16;
      goalZ = unit.z + dz * inv * 16;
    } else {
      // Sidestep slightly between shots
      goalX = unit.x - dz * inv * unit.strafeSign * 6;
      goalZ = unit.z + dx * inv * unit.strafeSign * 6;
    }
  } else if (nearestEnemySoldier && infDist < 65) {
    const inv = 1 / Math.max(1, infDist);
    const dx = nearestEnemySoldier.x - unit.x;
    const dz = nearestEnemySoldier.z - unit.z;
    if (infDist < 18) {
      goalX = unit.x - dx * inv * 12;
      goalZ = unit.z - dz * inv * 12;
    } else if (distZone > zoneDef.radius + 10) {
      goalX = zoneDef.x;
      goalZ = zoneDef.z;
    } else {
      goalX = unit.x - dz * inv * unit.strafeSign * 8;
      goalZ = unit.z + dx * inv * unit.strafeSign * 8;
    }
  }

  // Evasive scatter away from close moving tanks so friendly squads don't stand under treads
  let evadeX = 0;
  let evadeZ = 0;
  for (let i = 0; i < nearbyAllTanks.length; i++) {
    const tk = nearbyAllTanks[i];
    const d = Math.hypot(unit.x - tk.x, unit.z - tk.z);
    if (d < 9.5 && d > 0.1) {
      const push = (9.5 - d) / 9.5;
      evadeX += ((unit.x - tk.x) / d) * push * 14;
      evadeZ += ((unit.z - tk.z) / d) * push * 14;
    }
  }

  const gdx = goalX - unit.x + evadeX;
  const gdz = goalZ - unit.z + evadeZ;
  const gDist = Math.hypot(gdx, gdz);
  const pauseToAim = unit.telegraphTimer > 0;

  if (!pauseToAim && gDist > 2.4) {
    const spd = Math.min(moveSpeed, gDist * 2.2);
    unit.vx = (gdx / gDist) * spd;
    unit.vz = (gdz / gDist) * spd;
    unit.x += unit.vx * dt;
    unit.z += unit.vz * dt;
    unit.walkPhase += spd * dt * 2.4;
  } else {
    unit.vx = 0;
    unit.vz = 0;
  }

  const clamped = clampToPlayableArea(unit.x, unit.z, 8);
  unit.x = clamped.x;
  unit.z = clamped.z;
  unit.y = driveSurfaceHeightAt(unit.x, unit.z);

  // Face combat target when in range, else travel direction
  let aimX = goalX;
  let aimZ = goalZ;
  if (unit.role === "rpg" && nearestEnemyTank && tankDist < 120) {
    aimX = nearestEnemyTank.x;
    aimZ = nearestEnemyTank.z;
  } else if (nearestEnemySoldier && infDist < 72) {
    aimX = nearestEnemySoldier.x;
    aimZ = nearestEnemySoldier.z;
  } else if (nearestEnemyTank && tankDist < 85) {
    aimX = nearestEnemyTank.x;
    aimZ = nearestEnemyTank.z;
  }

  const adx = aimX - unit.x;
  const adz = aimZ - unit.z;
  if (Math.hypot(adx, adz) > 0.5) {
    unit.yaw = Math.atan2(-adx, -adz);
  }

  // Combat engagement
  const result: InfantryStepResult = {};

  if (unit.role === "rpg" && nearestEnemyTank && tankDist > 11 && tankDist < 118) {
    if (unit.telegraphTimer > 0) {
      unit.telegraphTimer -= dt;
      if (unit.telegraphTimer <= 0) {
        unit.telegraphTimer = 0;
        unit.fireCooldown = 4.6 + randFn() * 1.8;
        const speed = 44;
        const flightT = tankDist / speed;
        const leadX = nearestEnemyTank.x + nearestEnemyTank.vx * flightT * 0.65;
        const leadZ = nearestEnemyTank.z + nearestEnemyTank.vz * flightT * 0.65;
        const targetY = groundHeightAt(leadX, leadZ) + 1.35;
        const fromY = unit.y + 1.48;
        const rx = leadX - unit.x;
        const rz = leadZ - unit.z;
        const dy = targetY - fromY + 0.5 * 9.5 * flightT * flightT;
        const len = Math.max(1e-4, Math.hypot(rx, dy, rz));
        result.fireRpg = {
          fromX: unit.x,
          fromY,
          fromZ: unit.z,
          vx: (rx / len) * speed,
          vy: (dy / len) * speed,
          vz: (rz / len) * speed,
        };
      }
      return result;
    }

    if (unit.fireCooldown <= 0) {
      unit.telegraphTimer = 0.55; // clear laser/flare telegraph before RPG launches
    }
  } else if (unit.fireCooldown <= 0) {
    if (nearestEnemySoldier && infDist < 68) {
      unit.fireCooldown = 0.52 + randFn() * 0.45;
      const hitChance = infDist < 34 ? 0.58 : 0.36;
      const hit = randFn() < hitChance;
      result.fireTracer = {
        fromX: unit.x,
        fromY: unit.y + 1.35,
        fromZ: unit.z,
        toX: nearestEnemySoldier.x + (hit ? 0 : (randFn() - 0.5) * 3.5),
        toY: groundHeightAt(nearestEnemySoldier.x, nearestEnemySoldier.z) + (hit ? 1.25 : 0.4),
        toZ: nearestEnemySoldier.z + (hit ? 0 : (randFn() - 0.5) * 3.5),
        targetKind: "infantry",
        targetId: nearestEnemySoldier.id,
        damage: hit ? 22 : 0,
      };
    } else if (nearestEnemyTank && tankDist < 72) {
      unit.fireCooldown = 0.78 + randFn() * 0.55;
      result.fireTracer = {
        fromX: unit.x,
        fromY: unit.y + 1.35,
        fromZ: unit.z,
        toX: nearestEnemyTank.x + (randFn() - 0.5) * 2.2,
        toY: groundHeightAt(nearestEnemyTank.x, nearestEnemyTank.z) + 1.4,
        toZ: nearestEnemyTank.z + (randFn() - 0.5) * 2.2,
        targetKind: "tank",
        targetId: nearestEnemyTank.id,
        damage: 1, // light rifle ping damage on armor
      };
    }
  }

  return result;
}

/**
 * Shared low-poly 3D composite soldier factory (helmet, armor torso, articulated legs, weapon/RPG tube, team patch).
 * Shares all BufferGeometries and Materials across every infantry unit for near-zero GPU/SwiftShader overhead.
 */
export function createSharedInfantryAssets(): SharedInfantryAssets {
  const disposables: Array<{ dispose: () => void }> = [];
  const tGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const tMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const allyUniformMat = tMat(new THREE.MeshStandardMaterial({ color: 0x4d6b3f, roughness: 0.85, metalness: 0.08 }));
  const enemyUniformMat = tMat(new THREE.MeshStandardMaterial({ color: 0x733a2f, roughness: 0.85, metalness: 0.08 }));
  const armorMat = tMat(new THREE.MeshStandardMaterial({ color: 0x2f2d27, roughness: 0.72, metalness: 0.25 }));
  const skinMat = tMat(new THREE.MeshStandardMaterial({ color: 0xc99c74, roughness: 0.82 }));
  const metalMat = tMat(new THREE.MeshStandardMaterial({ color: 0x242628, roughness: 0.4, metalness: 0.8 }));
  const rpgGreenMat = tMat(new THREE.MeshStandardMaterial({ color: 0x495b34, roughness: 0.65, metalness: 0.25 }));
  const allyBeaconMat = tMat(new THREE.MeshBasicMaterial({ color: 0x45e68b }));
  const enemyBeaconMat = tMat(new THREE.MeshBasicMaterial({ color: 0xff4b38 }));
  const telegraphMat = tMat(
    new THREE.MeshBasicMaterial({ color: 0xffa638, transparent: true, opacity: 0.9 })
  );

  const legGeo = tGeo(new THREE.BoxGeometry(0.24, 0.78, 0.26));
  legGeo.translate(0, -0.39, 0);
  const torsoGeo = tGeo(new THREE.BoxGeometry(0.62, 0.72, 0.36));
  const vestGeo = tGeo(new THREE.BoxGeometry(0.68, 0.56, 0.42));
  const headGeo = tGeo(new THREE.SphereGeometry(0.21, 8, 8));
  const helmetGeo = tGeo(new THREE.SphereGeometry(0.24, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.58));
  const rifleGeo = tGeo(new THREE.BoxGeometry(0.11, 0.14, 1.05));
  const rpgTubeGeo = tGeo(new THREE.CylinderGeometry(0.085, 0.085, 1.45, 8).rotateX(Math.PI / 2));
  const rpgWarheadGeo = tGeo(new THREE.ConeGeometry(0.13, 0.34, 8).rotateX(-Math.PI / 2));
  const beaconGeo = tGeo(new THREE.OctahedronGeometry(0.22, 0));
  const telegraphGeo = tGeo(new THREE.SphereGeometry(0.2, 8, 8));

  const rocketBodyGeo = tGeo(new THREE.CylinderGeometry(0.07, 0.07, 0.65, 8).rotateX(Math.PI / 2));
  const rocketTipGeo = tGeo(new THREE.ConeGeometry(0.11, 0.26, 8).rotateX(-Math.PI / 2));
  const rocketGlowMat = tMat(new THREE.MeshBasicMaterial({ color: 0xffa838 }));

  return {
    createRig: (team, role): InfantryRigHandle => {
      const root = new THREE.Group();
      const uMat = team === "ally" ? allyUniformMat : enemyUniformMat;

      const legL = new THREE.Mesh(legGeo, uMat);
      legL.position.set(-0.15, 0.78, 0);
      const legR = new THREE.Mesh(legGeo, uMat);
      legR.position.set(0.15, 0.78, 0);
      root.add(legL, legR);

      const torso = new THREE.Mesh(torsoGeo, uMat);
      torso.position.y = 1.14;
      root.add(torso);

      const vest = new THREE.Mesh(vestGeo, armorMat);
      vest.position.y = 1.16;
      root.add(vest);

      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.y = 1.68;
      root.add(head);

      const helmet = new THREE.Mesh(helmetGeo, armorMat);
      helmet.position.y = 1.72;
      root.add(helmet);

      const weaponPivot = new THREE.Group();
      weaponPivot.position.set(0.28, 1.36, -0.1);
      root.add(weaponPivot);

      const muzzle = new THREE.Object3D();
      if (role === "rpg") {
        const tube = new THREE.Mesh(rpgTubeGeo, metalMat);
        tube.position.set(0.06, 0.14, 0.05);
        const headCone = new THREE.Mesh(rpgWarheadGeo, rpgGreenMat);
        headCone.position.set(0.06, 0.14, -0.82);
        weaponPivot.add(tube, headCone);
        muzzle.position.set(0.06, 0.14, -0.95);
      } else {
        const rifle = new THREE.Mesh(rifleGeo, metalMat);
        rifle.position.set(0, -0.04, -0.35);
        weaponPivot.add(rifle);
        muzzle.position.set(0, -0.04, -0.9);
      }
      weaponPivot.add(muzzle);

      const beacon = new THREE.Mesh(beaconGeo, team === "ally" ? allyBeaconMat : enemyBeaconMat);
      beacon.position.y = 2.42;
      root.add(beacon);

      const telegraphGlow = new THREE.Mesh(telegraphGeo, telegraphMat);
      telegraphGlow.position.set(0.34, 1.5, -1.05);
      telegraphGlow.visible = false;
      root.add(telegraphGlow);

      return {
        root,
        legL,
        legR,
        weaponPivot,
        muzzle,
        beacon,
        telegraphGlow,
        syncPose: (st, elapsed) => {
          root.position.set(st.x, st.y, st.z);
          if (!st.alive) {
            root.rotation.order = "YXZ";
            root.rotation.set(-Math.PI * 0.48, st.yaw, 0);
            root.position.y = st.y + 0.22;
            beacon.visible = false;
            telegraphGlow.visible = false;
            return;
          }
          root.rotation.order = "YXZ";
          root.rotation.set(0, st.yaw, 0);
          const moving = Math.hypot(st.vx, st.vz) > 0.35;
          const swing = moving ? Math.sin(st.walkPhase) * 0.58 : 0;
          legL.rotation.x = swing;
          legR.rotation.x = -swing;
          beacon.visible = true;
          beacon.rotation.y = elapsed * 3.0;
          telegraphGlow.visible = st.telegraphTimer > 0;
          if (st.telegraphTimer > 0) {
            const pulse = 0.8 + Math.sin(elapsed * 28) * 0.35;
            telegraphGlow.scale.setScalar(pulse);
          }
        },
      };
    },

    createRocketMesh: () => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(rocketBodyGeo, rpgGreenMat);
      const tip = new THREE.Mesh(rocketTipGeo, metalMat);
      tip.position.z = -0.45;
      const glow = new THREE.Mesh(telegraphGeo, rocketGlowMat);
      glow.position.z = 0.38;
      glow.scale.setScalar(0.8);
      g.add(body, tip, glow);
      return g;
    },

    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function buildInfantryCollider(st: InfantrySimState): WorldBoxCollider {
  return {
    id: st.id,
    kind: "infantry",
    x: st.x,
    z: st.z,
    halfW: 0.65,
    halfD: 0.65,
    height: st.alive ? 1.95 : -10,
    baseY: st.y,
  };
}

export interface PlayerCommandoRig {
  root: THREE.Group;
  muzzleRifle: THREE.Object3D;
  muzzleRpg: THREE.Object3D;
  setWeapon: (weapon: InfantryWeapon) => void;
  updateAnim: (dt: number, speed: number, aiming: boolean, aimPitch: number) => void;
  dispose: () => void;
}

/**
 * High-detail 3D Playable Commando Operator for Hangar showcase & boots-on-ground combat:
 * - Plate carrier vest + shoulder pauldrons + knee guards + tactical backpack + whip radio antenna
 * - FAST tactical helmet with NVG mount & glowing cyan optic visor
 * - Articulated arms & legs with run/aim posture blending
 * - Swappable Assault Rifle (holo sight + suppressor + mag) and AT-84 RPG launcher
 */
export function buildPlayerCommandoRig(): PlayerCommandoRig {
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

  const bduMat = tMat(new THREE.MeshStandardMaterial({ color: 0x4b5c3e, roughness: 0.8, metalness: 0.12 }));
  const vestMat = tMat(new THREE.MeshStandardMaterial({ color: 0x2a2c24, roughness: 0.62, metalness: 0.28 }));
  const bootMat = tMat(new THREE.MeshStandardMaterial({ color: 0x1d1b18, roughness: 0.72, metalness: 0.2 }));
  const gunMat = tMat(new THREE.MeshStandardMaterial({ color: 0x202326, roughness: 0.32, metalness: 0.86 }));
  const accentMat = tMat(new THREE.MeshStandardMaterial({ color: 0xc99c4a, roughness: 0.45, metalness: 0.4 }));
  const skinMat = tMat(new THREE.MeshStandardMaterial({ color: 0xc99c74, roughness: 0.78 }));
  const visorMat = tMat(
    new THREE.MeshBasicMaterial({
      color: 0x62f2ff,
    })
  );

  // Articulated legs + knee pads + combat boots
  const legL = new THREE.Group();
  legL.position.set(-0.18, 0.92, 0);
  const legR = new THREE.Group();
  legR.position.set(0.18, 0.92, 0);
  root.add(legL, legR);

  const thighGeo = tGeo(new THREE.BoxGeometry(0.24, 0.48, 0.26));
  const shinGeo = tGeo(new THREE.BoxGeometry(0.21, 0.44, 0.24));
  const bootGeo = tGeo(new THREE.BoxGeometry(0.23, 0.16, 0.36));
  const kneePadGeo = tGeo(new THREE.BoxGeometry(0.23, 0.14, 0.08));

  for (const leg of [legL, legR]) {
    const thigh = new THREE.Mesh(thighGeo, bduMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    const knee = new THREE.Mesh(kneePadGeo, vestMat);
    knee.position.set(0, -0.44, -0.14);
    const shin = new THREE.Mesh(shinGeo, bduMat);
    shin.position.y = -0.66;
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(0, -0.84, -0.04);
    leg.add(thigh, knee, shin, boot);
  }

  // Torso pivot
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.95, 0);
  root.add(torsoPivot);

  const torso = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.62, 0.72, 0.36)), bduMat);
  torso.position.y = 0.36;
  torso.castShadow = true;
  torsoPivot.add(torso);

  const plateVest = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.68, 0.56, 0.44)), vestMat);
  plateVest.position.y = 0.38;
  torsoPivot.add(plateVest);

  // Chest mag pouches + Tactical radio backpack + Whip antenna
  for (const sx of [-0.16, 0, 0.16]) {
    const pouch = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.12, 0.2, 0.1)), accentMat);
    pouch.position.set(sx, 0.24, -0.24);
    torsoPivot.add(pouch);
  }
  const radioPack = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.44, 0.54, 0.26)), vestMat);
  radioPack.position.set(0, 0.42, 0.31);
  torsoPivot.add(radioPack);

  const antenna = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.012, 0.018, 0.75, 6)), gunMat);
  antenna.position.set(0.16, 0.92, 0.34);
  antenna.rotation.x = 0.12;
  torsoPivot.add(antenna);

  // Head + FAST Helmet + NVG mount + glowing visor
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.86, 0);
  torsoPivot.add(headGroup);

  const head = new THREE.Mesh(tGeo(new THREE.SphereGeometry(0.21, 12, 10)), skinMat);
  headGroup.add(head);
  const helmet = new THREE.Mesh(
    tGeo(new THREE.SphereGeometry(0.25, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)),
    vestMat
  );
  helmet.position.y = 0.04;
  helmet.castShadow = true;
  headGroup.add(helmet);

  const visor = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.28, 0.09, 0.1)), visorMat);
  visor.position.set(0, 0.04, -0.2);
  headGroup.add(visor);
  const nvgMount = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.1, 0.08, 0.14)), gunMat);
  nvgMount.position.set(0, 0.14, -0.23);
  headGroup.add(nvgMount);

  // Shoulder arms & weapon rig
  const upperBodyAim = new THREE.Group();
  upperBodyAim.position.set(0, 0.52, -0.05);
  torsoPivot.add(upperBodyAim);

  const armR = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.18, 0.2, 0.55)), bduMat);
  armR.position.set(0.36, -0.04, -0.22);
  const armL = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.18, 0.2, 0.56)), bduMat);
  armL.position.set(-0.22, -0.08, -0.32);
  armL.rotation.y = -0.38;
  upperBodyAim.add(armR, armL);

  const pauldronR = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.24, 0.22, 0.24)), vestMat);
  pauldronR.position.set(0.39, 0.04, 0);
  const pauldronL = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.24, 0.22, 0.24)), vestMat);
  pauldronL.position.set(-0.39, 0.04, 0);
  upperBodyAim.add(pauldronR, pauldronL);

  // Assault Rifle Group
  const rifleGroup = new THREE.Group();
  rifleGroup.position.set(0.24, -0.04, -0.45);
  upperBodyAim.add(rifleGroup);

  const receiver = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.09, 0.14, 0.65)), gunMat);
  const barrel = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.022, 0.025, 0.58, 8)).rotateX(Math.PI / 2), gunMat);
  barrel.position.set(0, 0.02, -0.52);
  const holo = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.07, 0.08, 0.14)), accentMat);
  holo.position.set(0, 0.1, -0.05);
  const mag = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.06, 0.22, 0.09)), vestMat);
  mag.position.set(0, -0.15, -0.12);
  mag.rotation.x = 0.2;
  rifleGroup.add(receiver, barrel, holo, mag);

  const muzzleRifle = new THREE.Object3D();
  muzzleRifle.position.set(0, 0.02, -0.82);
  rifleGroup.add(muzzleRifle);

  // AT-84 Shoulder RPG Group
  const rpgGroup = new THREE.Group();
  rpgGroup.position.set(0.34, 0.16, -0.2);
  rpgGroup.visible = false;
  upperBodyAim.add(rpgGroup);

  const rpgTube = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.085, 0.085, 1.55, 12)).rotateX(Math.PI / 2), gunMat);
  const rpgWarhead = new THREE.Mesh(tGeo(new THREE.ConeGeometry(0.13, 0.34, 12)).rotateX(-Math.PI / 2), accentMat);
  rpgWarhead.position.z = -0.88;
  const rpgBell = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.085, 0.13, 0.28, 10)).rotateX(Math.PI / 2), vestMat);
  rpgBell.position.z = 0.85;
  rpgGroup.add(rpgTube, rpgWarhead, rpgBell);

  const muzzleRpg = new THREE.Object3D();
  muzzleRpg.position.set(0, 0, -1.06);
  rpgGroup.add(muzzleRpg);

  let walkPhase = 0;

  return {
    root,
    muzzleRifle,
    muzzleRpg,
    setWeapon: (weapon: InfantryWeapon) => {
      rifleGroup.visible = weapon === "rifle";
      rpgGroup.visible = weapon === "rpg";
    },
    updateAnim: (dt: number, speed: number, aiming: boolean, aimPitch: number) => {
      if (speed > 0.35) {
        walkPhase += speed * dt * 2.2;
        const swing = Math.sin(walkPhase) * 0.62;
        legL.rotation.x = swing;
        legR.rotation.x = -swing;
        torsoPivot.position.y = 0.95 + Math.abs(Math.sin(walkPhase)) * 0.06;
      } else {
        legL.rotation.x *= Math.exp(-10 * dt);
        legR.rotation.x *= Math.exp(-10 * dt);
        torsoPivot.position.y = 0.95;
      }
      upperBodyAim.rotation.x = aiming ? Math.max(-0.6, Math.min(0.65, aimPitch)) : 0;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export interface PlayerCommandoState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
  speed: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  weapon: InfantryWeapon;
  rpgAmmo: number;
  fireCooldown: number;
  grenadeCooldown: number;
  medkitCooldown: number;
}

export function createPlayerCommandoState(x = 0, z = 250, yaw = 0): PlayerCommandoState {
  return {
    x,
    y: driveSurfaceHeightAt(x, z),
    z,
    yaw,
    pitch: 0,
    vx: 0,
    vz: 0,
    speed: 0,
    hp: 160,
    maxHp: 160,
    alive: true,
    weapon: "rifle",
    rpgAmmo: 6,
    fireCooldown: 0,
    grenadeCooldown: 0,
    medkitCooldown: 0,
  };
}

/**
 * Pure third-person playable Commando movement step:
 * - Agile boots-on-ground infantry sprint (~11.4 m/s), walk (~6.8 m/s), collider pushout, and arena clamp.
 */
export function stepPlayerCommando(
  st: PlayerCommandoState,
  input: { forward: boolean; backward: boolean; left: boolean; right: boolean; sprint: boolean; aiming: boolean },
  aimYaw: number,
  colliders: WorldBoxCollider[],
  dt: number
): void {
  st.fireCooldown = Math.max(0, st.fireCooldown - dt);
  st.grenadeCooldown = Math.max(0, st.grenadeCooldown - dt);
  st.medkitCooldown = Math.max(0, st.medkitCooldown - dt);
  st.yaw = aimYaw;

  const moveFwd = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const moveRight = (input.right ? 1 : 0) - (input.left ? 1 : 0);

  const fwdX = -Math.sin(aimYaw);
  const fwdZ = -Math.cos(aimYaw);
  const rightX = Math.cos(aimYaw);
  const rightZ = -Math.sin(aimYaw);

  let dirX = fwdX * moveFwd + rightX * moveRight;
  let dirZ = fwdZ * moveFwd + rightZ * moveRight;
  const len = Math.hypot(dirX, dirZ);

  const maxSpeed = input.aiming ? 4.4 : input.sprint ? 11.4 : 6.8;
  if (len > 0.05) {
    dirX /= len;
    dirZ /= len;
    st.vx = dirX * maxSpeed;
    st.vz = dirZ * maxSpeed;
  } else {
    const dampMul = Math.exp(-14 * dt);
    st.vx *= dampMul;
    st.vz *= dampMul;
  }

  let nextX = st.x + st.vx * dt;
  let nextZ = st.z + st.vz * dt;

  const radius = 0.65;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.destructible || c.height <= 0.1 || c.kind === "infantry") continue;
    const closestX = Math.max(c.x - c.halfW, Math.min(nextX, c.x + c.halfW));
    const closestZ = Math.max(c.z - c.halfD, Math.min(nextZ, c.z + c.halfD));
    const dx = nextX - closestX;
    const dz = nextZ - closestZ;
    const dSq = dx * dx + dz * dz;
    if (dSq < radius * radius) {
      const d = Math.sqrt(dSq);
      if (d > 1e-4) {
        const push = radius - d;
        nextX += (dx / d) * push;
        nextZ += (dz / d) * push;
      } else {
        const penX = c.halfW + radius - Math.abs(nextX - c.x);
        const penZ = c.halfD + radius - Math.abs(nextZ - c.z);
        if (penX < penZ) {
          nextX = c.x + (nextX >= c.x ? 1 : -1) * (c.halfW + radius);
        } else {
          nextZ = c.z + (nextZ >= c.z ? 1 : -1) * (c.halfD + radius);
        }
      }
    }
  }

  const clamped = clampToPlayableArea(nextX, nextZ, 8);
  st.x = clamped.x;
  st.z = clamped.z;
  st.y = driveSurfaceHeightAt(st.x, st.z);
  st.speed = Math.hypot(st.vx, st.vz);
}

