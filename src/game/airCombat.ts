import { groundHeightAt, PLAYABLE_RADIUS } from "./terrainMath";
import type { JetId } from "./types";

export interface JetSpec {
  id: JetId;
  code: string;
  labelFa: string;
  classFa: string;
  armLabel: string;
  maxHp: number;
  cruiseSpeed: number; // m/s
  boostSpeed: number; // m/s
  brakeSpeed: number; // m/s
  turnRate: number; // rad/s multiplier
  maxMissiles: number;
  maxBombs: number;
  maxFlares: number;
  gunCooldown: number;
  gunDamage: number;
  gunBurstColor: number;
  firepowerRating: number;
  armorRating: number;
  mobilityRating: number;
  bodyHex: number;
  spineHex: number;
  bellyHex: number;
  stripeHex: number;
  canopyHex: number;
  glowBoostHex: number;
  glowCruiseHex: number;
}

export const JET_SPECS: Record<JetId, JetSpec> = {
  a79: {
    id: "a79",
    code: "A-79",
    labelFa: "جنگنده A-79 تاندرهاوک",
    classFa: "پشتیبانی نزدیک",
    armLabel: "2×30mm · 4 Bomb · 2 IR",
    maxHp: 210,
    cruiseSpeed: 32,
    boostSpeed: 48,
    brakeSpeed: 20,
    turnRate: 1.05,
    maxMissiles: 2,
    maxBombs: 4,
    maxFlares: 12,
    gunCooldown: 0.085,
    gunDamage: 18,
    gunBurstColor: 0xffd269,
    firepowerRating: 92,
    armorRating: 78,
    mobilityRating: 76,
    bodyHex: 0xd2d6d8,
    spineHex: 0x353b40,
    bellyHex: 0x9aa4ab,
    stripeHex: 0xe3b459,
    canopyHex: 0x3f84a8,
    glowBoostHex: 0x62f2ff,
    glowCruiseHex: 0xff9f45,
  },
  f24: {
    id: "f24",
    code: "F-24",
    labelFa: "جنگنده F-24 افعی",
    classFa: "برتری هوایی سریع",
    armLabel: "20mm · 4 AAM · 2 Bomb",
    maxHp: 175,
    cruiseSpeed: 39,
    boostSpeed: 60,
    brakeSpeed: 24,
    turnRate: 1.42,
    maxMissiles: 4,
    maxBombs: 2,
    maxFlares: 14,
    gunCooldown: 0.06,
    gunDamage: 14,
    gunBurstColor: 0x7ef2ff,
    firepowerRating: 88,
    armorRating: 58,
    mobilityRating: 100,
    bodyHex: 0x7c93ab,
    spineHex: 0x2c3c4f,
    bellyHex: 0xc2d0de,
    stripeHex: 0xff6b35,
    canopyHex: 0x54a8d6,
    glowBoostHex: 0x45f0ff,
    glowCruiseHex: 0x6bc4ff,
  },
  s57: {
    id: "s57",
    code: "S-57",
    labelFa: "جنگنده S-57 شبح",
    classFa: "رادارگریز سنگین",
    armLabel: "30mm · 6 BVR · 2 Bomb",
    maxHp: 245,
    cruiseSpeed: 36,
    boostSpeed: 56,
    brakeSpeed: 22,
    turnRate: 1.24,
    maxMissiles: 6,
    maxBombs: 2,
    maxFlares: 18,
    gunCooldown: 0.075,
    gunDamage: 20,
    gunBurstColor: 0xffb36b,
    firepowerRating: 99,
    armorRating: 90,
    mobilityRating: 90,
    bodyHex: 0x3b414a,
    spineHex: 0x1e2228,
    bellyHex: 0x545d68,
    stripeHex: 0x62f2ff,
    canopyHex: 0xd4a44a,
    glowBoostHex: 0x7ef2ff,
    glowCruiseHex: 0xff7b29,
  },
  j15: {
    id: "j15",
    code: "J-15",
    labelFa: "جنگنده J-15 عقاب",
    classFa: "شکاری دلتا چابک",
    armLabel: "23mm · 4 IR · 2 Bomb",
    maxHp: 190,
    cruiseSpeed: 35,
    boostSpeed: 52,
    brakeSpeed: 21,
    turnRate: 1.32,
    maxMissiles: 4,
    maxBombs: 2,
    maxFlares: 12,
    gunCooldown: 0.07,
    gunDamage: 16,
    gunBurstColor: 0xffe875,
    firepowerRating: 86,
    armorRating: 66,
    mobilityRating: 94,
    bodyHex: 0xc8a97e,
    spineHex: 0x5e4a32,
    bellyHex: 0xdfd0b4,
    stripeHex: 0xe33d2e,
    canopyHex: 0x39708c,
    glowBoostHex: 0x8ef5ff,
    glowCruiseHex: 0xffa64d,
  },
};

export const JET_ORDER: JetId[] = ["a79", "f24", "s57", "j15"];

export type LockableTargetKind = "jet" | "sam" | "tank";

export interface LockCandidate {
  id: string;
  kind: LockableTargetKind;
  label: string;
  x: number;
  y: number;
  z: number;
}

export interface LockResult {
  target: LockCandidate | null;
  score: number;
  angleRad: number;
  distM: number;
}

/**
 * Finds the best lockable target inside the forward IR/Radar seeker cone.
 * Prioritizes closer, dead-ahead enemy jets first, then SAM sites, then tanks.
 */
export function findMissileLockTarget(
  originX: number,
  originY: number,
  originZ: number,
  fwdX: number,
  fwdY: number,
  fwdZ: number,
  candidates: LockCandidate[],
  maxRange = 460,
  coneCos = Math.cos(0.42) // ~24 deg seeker cone
): LockResult {
  const fLen = Math.max(1e-5, Math.hypot(fwdX, fwdY, fwdZ));
  const fx = fwdX / fLen;
  const fy = fwdY / fLen;
  const fz = fwdZ / fLen;

  let best: LockCandidate | null = null;
  let bestScore = Infinity;
  let bestAngle = Math.PI;
  let bestDist = Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const dx = c.x - originX;
    const dy = c.y - originY;
    const dz = c.z - originZ;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 18 || dist > maxRange) continue;
    const dot = (dx * fx + dy * fy + dz * fz) / dist;
    if (dot < coneCos) continue;
    const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
    const priorityWeight = c.kind === "jet" ? 0.72 : c.kind === "sam" ? 0.88 : 1.05;
    const score = (angle * 360 + dist * 0.28) * priorityWeight;
    if (score < bestScore) {
      bestScore = score;
      best = c;
      bestAngle = angle;
      bestDist = dist;
    }
  }

  return { target: best, score: bestScore, angleRad: bestAngle, distM: bestDist };
}

export interface GuidedMissileKinematics {
  active: boolean;
  ownerTeam: "ally" | "enemy";
  sourceLabel: string;
  targetKind: LockableTargetKind | "player_jet" | "player_heli";
  targetId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  maxTurnRate: number; // rad/s
  damage: number;
  age: number;
  maxLife: number;
  decoyed: boolean;
  proxRadius: number;
}

/**
 * Pure guided missile steering step (homing chase with turn-rate limit & flare decoy drop).
 */
export function stepGuidedMissile(
  m: GuidedMissileKinematics,
  targetPos: { x: number; y: number; z: number } | null,
  dt: number
): { hit: boolean; expired: boolean; hitGround: boolean } {
  m.age += dt;
  if (m.age >= m.maxLife) {
    m.active = false;
    return { hit: false, expired: true, hitGround: false };
  }

  // Smooth acceleration up to cruise missile speed (mach scaled for readable trails & thrilling dodges)
  const targetSpeed = Math.max(m.speed, m.age < 0.4 ? 68 : 96);
  m.speed += (targetSpeed - m.speed) * Math.min(1, dt * 4.5);

  const curLen = Math.max(1e-5, Math.hypot(m.vx, m.vy, m.vz));
  let dirX = m.vx / curLen;
  let dirY = m.vy / curLen;
  let dirZ = m.vz / curLen;

  if (targetPos && !m.decoyed) {
    const tx = targetPos.x - m.x;
    const ty = targetPos.y - m.y;
    const tz = targetPos.z - m.z;
    const tDist = Math.hypot(tx, ty, tz);
    if (tDist <= m.proxRadius) {
      m.x = targetPos.x;
      m.y = targetPos.y;
      m.z = targetPos.z;
      m.active = false;
      return { hit: true, expired: false, hitGround: false };
    }
    const desX = tx / tDist;
    const desY = ty / tDist;
    const desZ = tz / tDist;

    const blend = Math.min(1, m.maxTurnRate * dt);
    dirX += (desX - dirX) * blend;
    dirY += (desY - dirY) * blend;
    dirZ += (desZ - dirZ) * blend;
    const nLen = Math.max(1e-5, Math.hypot(dirX, dirY, dirZ));
    dirX /= nLen;
    dirY /= nLen;
    dirZ /= nLen;
  } else if (m.decoyed) {
    // Decoyed by flares: veer dramatically up/sideways away from target!
    dirY += 0.55 * dt;
    const nLen = Math.max(1e-5, Math.hypot(dirX, dirY, dirZ));
    dirX /= nLen;
    dirY /= nLen;
    dirZ /= nLen;
  }

  m.vx = dirX * m.speed;
  m.vy = dirY * m.speed;
  m.vz = dirZ * m.speed;

  m.x += m.vx * dt;
  m.y += m.vy * dt;
  m.z += m.vz * dt;

  if (m.y <= groundHeightAt(m.x, m.z) + 0.5) {
    m.active = false;
    return { hit: false, expired: false, hitGround: true };
  }

  return { hit: false, expired: false, hitGround: false };
}

export interface AiJetSimState {
  id: string;
  team: "ally" | "enemy";
  jetId: JetId;
  code: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  gunCooldown: number;
  missileCooldown: number;
  flareCooldown: number;
  missilesLeft: number;
  orbitSign: 1 | -1;
  altCruise: number;
  respawnTimer: number;
}

export interface AiJetDecision {
  fireGun: boolean;
  fireMissile: boolean;
  distToTarget: number;
  aimDot: number;
}

/**
 * Pure dogfight flight AI for both Allied and Enemy fighter jets!
 * Circles smoothly over the canyon, dives/climbs toward airborne threats,
 * turns back inside the 1.4km playable theater, and fires guns/missiles with clear cooldowns.
 */
export function stepAiJet(
  j: AiJetSimState,
  target: { x: number; y: number; z: number } | null,
  dt: number
): AiJetDecision {
  if (!j.alive) {
    j.respawnTimer = Math.max(0, j.respawnTimer - dt);
    return { fireGun: false, fireMissile: false, distToTarget: Infinity, aimDot: -1 };
  }

  j.gunCooldown = Math.max(0, j.gunCooldown - dt);
  j.missileCooldown = Math.max(0, j.missileCooldown - dt);
  j.flareCooldown = Math.max(0, j.flareCooldown - dt);

  const spec = JET_SPECS[j.jetId];
  let desiredYaw = j.yaw;
  let desiredPitch = 0;
  let distToTarget = Infinity;
  let aimDot = -1;

  const distCenter = Math.hypot(j.x, j.z);
  if (distCenter > PLAYABLE_RADIUS - 75) {
    // Bank cleanly back toward arena center
    desiredYaw = Math.atan2(j.x, j.z);
    desiredPitch = THREE_CLAMP((j.altCruise - j.y) * 0.025, -0.25, 0.25);
  } else if (target) {
    const dx = target.x - j.x;
    const dy = target.y - j.y;
    const dz = target.z - j.z;
    distToTarget = Math.hypot(dx, dy, dz);
    const toTargetYaw = Math.atan2(-dx, -dz);
    const horizDist = Math.max(1, Math.hypot(dx, dz));
    const toTargetPitch = Math.atan2(dy, horizDist);

    // If too close, break off in a dramatic dogfight arc instead of stalling through target
    if (distToTarget < 72) {
      desiredYaw = toTargetYaw + j.orbitSign * 1.15;
      desiredPitch = 0.18;
    } else {
      desiredYaw = toTargetYaw;
      desiredPitch = THREE_CLAMP(toTargetPitch, -0.45, 0.42);
    }

    const fwdX = -Math.sin(j.yaw) * Math.cos(j.pitch);
    const fwdY = Math.sin(j.pitch);
    const fwdZ = -Math.cos(j.yaw) * Math.cos(j.pitch);
    aimDot = (dx * fwdX + dy * fwdY + dz * fwdZ) / Math.max(1, distToTarget);
  } else {
    desiredYaw = j.yaw + j.orbitSign * 0.45 * dt;
    desiredPitch = THREE_CLAMP((j.altCruise - j.y) * 0.02, -0.2, 0.2);
  }

  let yawDiff = desiredYaw - j.yaw;
  while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
  while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

  const maxTurn = spec.turnRate * 0.88 * dt;
  const stepYaw = Math.max(-maxTurn, Math.min(maxTurn, yawDiff));
  j.yaw += stepYaw;

  const targetRoll = THREE_CLAMP(-yawDiff * 0.9, -0.85, 0.85);
  j.roll += (targetRoll - j.roll) * Math.min(1, dt * 5.0);
  j.pitch += (desiredPitch - j.pitch) * Math.min(1, dt * 3.8);

  const desiredSpeed = distToTarget > 240 ? spec.boostSpeed * 0.88 : spec.cruiseSpeed * 1.05;
  j.speed += (desiredSpeed - j.speed) * Math.min(1, dt * 2.5);

  const cosP = Math.cos(j.pitch);
  j.x += -Math.sin(j.yaw) * cosP * j.speed * dt;
  j.y += Math.sin(j.pitch) * j.speed * dt;
  j.z += -Math.cos(j.yaw) * cosP * j.speed * dt;

  const minAlt = groundHeightAt(j.x, j.z) + 34;
  if (j.y < minAlt) {
    j.y = minAlt;
    j.pitch = Math.max(0.12, j.pitch);
  } else if (j.y > 142) {
    j.y = 142;
    j.pitch = Math.min(-0.08, j.pitch);
  }

  const fireGun = Boolean(target && distToTarget < 210 && distToTarget > 48 && aimDot > 0.92 && j.gunCooldown <= 0);
  const fireMissile = Boolean(
    target && j.missilesLeft > 0 && distToTarget < 390 && distToTarget > 105 && aimDot > 0.87 && j.missileCooldown <= 0
  );

  return { fireGun, fireMissile, distToTarget, aimDot };
}

export interface SamSiteSimState {
  id: string;
  team: "ally" | "enemy";
  code: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  radarAngle: number;
  launcherYaw: number;
  lockTimer: number;
  fireCooldown: number;
  lockedTargetId: string | null;
  missilesLeft: number;
  range: number;
}

export function createSamSiteState(
  id: string,
  team: "ally" | "enemy",
  code: string,
  x: number,
  z: number,
  maxHp = 190
): SamSiteSimState {
  return {
    id,
    team,
    code,
    x,
    y: groundHeightAt(x, z),
    z,
    hp: maxHp,
    maxHp,
    alive: true,
    radarAngle: Math.random() * Math.PI * 2,
    launcherYaw: team === "enemy" ? Math.PI : 0,
    lockTimer: 0,
    fireCooldown: 3.5 + Math.random() * 2.5,
    lockedTargetId: null,
    missilesLeft: 8,
    range: 470,
  };
}

/**
 * Pure SAM air-defense battery update:
 * spins radar, tracks nearest airborne hostile inside envelope, builds clear warning lock-on
 * before launching visible surface-to-air missile!
 */
export function stepSamSite(
  sam: SamSiteSimState,
  target: { id: string; x: number; y: number; z: number } | null,
  dt: number
): { shouldFire: boolean; lockingOnTargetId: string | null } {
  if (!sam.alive) {
    sam.lockedTargetId = null;
    sam.lockTimer = 0;
    return { shouldFire: false, lockingOnTargetId: null };
  }

  sam.radarAngle += dt * 2.4;
  sam.fireCooldown = Math.max(0, sam.fireCooldown - dt);

  if (!target || sam.missilesLeft <= 0) {
    sam.lockTimer = Math.max(0, sam.lockTimer - dt * 1.5);
    sam.lockedTargetId = null;
    return { shouldFire: false, lockingOnTargetId: null };
  }

  const dx = target.x - sam.x;
  const dz = target.z - sam.z;
  const dist = Math.hypot(dx, target.y - sam.y, dz);
  if (dist > sam.range || target.y < sam.y + 12) {
    sam.lockTimer = Math.max(0, sam.lockTimer - dt * 1.2);
    sam.lockedTargetId = null;
    return { shouldFire: false, lockingOnTargetId: null };
  }

  const desiredYaw = Math.atan2(-dx, -dz);
  let diff = desiredYaw - sam.launcherYaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  sam.launcherYaw += Math.max(-1.8 * dt, Math.min(1.8 * dt, diff));

  if (sam.fireCooldown <= 0) {
    sam.lockedTargetId = target.id;
    sam.lockTimer += dt;
    if (sam.lockTimer >= 2.2) {
      sam.lockTimer = 0;
      sam.fireCooldown = 7.5 + Math.random() * 2.0;
      sam.missilesLeft = Math.max(0, sam.missilesLeft - 1);
      return { shouldFire: true, lockingOnTargetId: target.id };
    }
    return { shouldFire: false, lockingOnTargetId: target.id };
  }

  sam.lockedTargetId = null;
  sam.lockTimer = 0;
  return { shouldFire: false, lockingOnTargetId: null };
}

function THREE_CLAMP(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
