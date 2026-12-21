import { wrapAngle, type TankDriveInput, type TankKinematicsState } from "./physics";
import { CAPTURE_ZONES } from "./terrainMath";
import type { AmmoSpec, CaptureZoneSnapshot, TankId, TankSpec, ZoneOwner } from "./types";

export interface ArmorHitResult {
  outcome: "penetration" | "partial" | "ricochet";
  damage: number;
  impactAngleDeg: number;
}

/**
 * War Thunder-style angled armor penetration calculator.
 * Flat hits (normal ~ opposite incoming ray) deal full damage; steep grazing angles can ricochet!
 */
export function resolveArmorHit(
  incomingDir: { x: number; y: number; z: number },
  surfaceNormal: { x: number; y: number; z: number },
  ammo: AmmoSpec,
  attackerTank: TankSpec,
  defenderTank: TankSpec
): ArmorHitResult {
  const inLen = Math.max(1e-5, Math.hypot(incomingDir.x, incomingDir.y, incomingDir.z));
  const nLen = Math.max(1e-5, Math.hypot(surfaceNormal.x, surfaceNormal.y, surfaceNormal.z));
  const cosTheta = Math.min(
    1,
    Math.abs(
      (incomingDir.x * surfaceNormal.x +
        incomingDir.y * surfaceNormal.y +
        incomingDir.z * surfaceNormal.z) /
        (inLen * nLen)
    )
  );
  const impactAngleDeg = Math.round((Math.acos(cosTheta) * 180) / Math.PI);

  const effectivePen = ammo.penRating * (attackerTank.damageMult * 0.4 + 0.6);
  const effectiveArmor = defenderTank.armorFactor / Math.max(0.28, cosTheta);

  if (cosTheta < 0.3 && effectivePen < effectiveArmor * 0.9) {
    return { outcome: "ricochet", damage: 0, impactAngleDeg };
  }

  const rawDamage = ammo.baseDamage * attackerTank.damageMult;
  if (effectivePen >= effectiveArmor * 0.68) {
    const dmg = Math.max(18, Math.round(rawDamage * (0.85 + cosTheta * 0.25)));
    return { outcome: "penetration", damage: dmg, impactAngleDeg };
  }

  const dmg = Math.max(10, Math.round(rawDamage * 0.42));
  return { outcome: "partial", damage: dmg, impactAngleDeg };
}

export interface EnemySpawnSpec {
  tankId: TankId;
  x: number;
  z: number;
  yaw: number;
  patrolRadius: number;
  targetZone: "A" | "B" | "C";
  isCommander?: boolean;
}

export const MAX_WAVES = 3;

export function getWaveSpawns(wave: number): EnemySpawnSpec[] {
  if (wave <= 1) {
    return [
      { tankId: "vanguard", x: -205, z: -185, yaw: Math.PI - 0.12, patrolRadius: 28, targetZone: "A" },
      { tankId: "m74", x: -18, z: -195, yaw: Math.PI, patrolRadius: 24, targetZone: "B" },
      { tankId: "vanguard", x: 205, z: -175, yaw: Math.PI + 0.14, patrolRadius: 28, targetZone: "C" },
      { tankId: "m74", x: 28, z: -265, yaw: Math.PI + 0.06, patrolRadius: 24, targetZone: "B" },
    ];
  }
  if (wave === 2) {
    return [
      { tankId: "z30", x: -240, z: -195, yaw: Math.PI - 0.18, patrolRadius: 30, targetZone: "A" },
      { tankId: "m74", x: -160, z: -245, yaw: Math.PI - 0.05, patrolRadius: 24, targetZone: "A" },
      { tankId: "kodiak", x: 0, z: -215, yaw: Math.PI, patrolRadius: 22, targetZone: "B", isCommander: true },
      { tankId: "m74", x: 175, z: -210, yaw: Math.PI + 0.1, patrolRadius: 26, targetZone: "C" },
      { tankId: "vanguard", x: 245, z: -175, yaw: Math.PI + 0.2, patrolRadius: 28, targetZone: "C" },
    ];
  }
  return [
    { tankId: "z30", x: -245, z: -185, yaw: Math.PI - 0.2, patrolRadius: 30, targetZone: "A" },
    { tankId: "kodiak", x: -135, z: -265, yaw: Math.PI - 0.08, patrolRadius: 24, targetZone: "A" },
    { tankId: "strider", x: 0, z: -295, yaw: Math.PI, patrolRadius: 18, targetZone: "B" },
    { tankId: "t95", x: 28, z: -215, yaw: Math.PI + 0.05, patrolRadius: 24, targetZone: "B", isCommander: true },
    { tankId: "m74", x: 175, z: -225, yaw: Math.PI + 0.12, patrolRadius: 26, targetZone: "C" },
    { tankId: "vanguard", x: 250, z: -175, yaw: Math.PI + 0.24, patrolRadius: 28, targetZone: "C" },
  ];
}

export interface BotAiMemory {
  anchorX: number;
  anchorZ: number;
  waypointX: number;
  waypointZ: number;
  replanTimer: number;
  fireCooldown: number;
  strafeSign: 1 | -1;
  assignedZone?: "A" | "B" | "C";
  prevX?: number;
  prevZ?: number;
  stuckTimer?: number;
  detourTimer?: number;
  detourDir?: 1 | -1;
}

export interface BotAiDecision {
  drive: TankDriveInput;
  targetYaw: number;
  wantFire: boolean;
}

/**
 * Pure tactical tank bot controller (used by both Enemy bots and Moving Allied squad tanks!).
 * Advances toward assigned capture zones when enemies are far, keeps tactical combat range,
 * detects terrain/wall snags with lateral detour steering, and fires when turret is aligned.
 */
export function computeBotDecision(
  bot: TankKinematicsState,
  botSpec: TankSpec,
  mem: BotAiMemory,
  targetX: number,
  targetZ: number,
  dt: number,
  randFn: () => number = Math.random,
  objectiveX?: number,
  objectiveZ?: number,
  maxEngageDist = 175
): BotAiDecision {
  const dx = targetX - bot.x;
  const dz = targetZ - bot.z;
  const distToTarget = Math.hypot(dx, dz);
  const yawToTarget = Math.atan2(-dx, -dz);

  mem.replanTimer -= dt;
  mem.fireCooldown -= dt;

  const preferredMin = botSpec.id === "vanguard" ? 36 : botSpec.id === "strider" ? 68 : 48;
  const preferredMax = botSpec.id === "vanguard" ? 88 : botSpec.id === "strider" ? 130 : 108;

  if (mem.replanTimer <= 0) {
    mem.replanTimer = 3.2 + randFn() * 2.8;
    mem.strafeSign = randFn() > 0.5 ? 1 : -1;
    const baseAx = objectiveX ?? mem.anchorX;
    const baseAz = objectiveZ ?? mem.anchorZ;
    const angle = randFn() * Math.PI * 2;
    const r = objectiveX !== undefined ? randFn() * 19 : 14 + randFn() * 28;
    mem.waypointX = baseAx + Math.cos(angle) * r;
    mem.waypointZ = baseAz + Math.sin(angle) * r;
    mem.waypointX = Math.max(-420, Math.min(420, mem.waypointX));
    mem.waypointZ = Math.max(-420, Math.min(400, mem.waypointZ));
  }

  let goalX = mem.waypointX;
  let goalZ = mem.waypointZ;

  // If engaging an opponent up close, keep tactical distance instead of charging blindly
  if (distToTarget < preferredMin) {
    const inv = 1 / Math.max(1, distToTarget);
    goalX = bot.x - dx * inv * 24 - dz * inv * mem.strafeSign * 16;
    goalZ = bot.z - dz * inv * 24 + dx * inv * mem.strafeSign * 16;
  } else if (distToTarget > preferredMax && objectiveX === undefined) {
    const inv = 1 / Math.max(1, distToTarget);
    goalX = bot.x + dx * inv * 32 - dz * inv * mem.strafeSign * 12;
    goalZ = bot.z + dz * inv * 32 + dx * inv * mem.strafeSign * 12;
  }

  const gdx = goalX - bot.x;
  const gdz = goalZ - bot.z;
  const gDist = Math.hypot(gdx, gdz);

  // Stuck detection & automatic detour around walls/parapets/wrecks
  const prevX = mem.prevX ?? bot.x;
  const prevZ = mem.prevZ ?? bot.z;
  const stepMoved = Math.hypot(bot.x - prevX, bot.z - prevZ);
  mem.prevX = bot.x;
  mem.prevZ = bot.z;

  if ((mem.detourTimer ?? 0) > 0) {
    mem.detourTimer = Math.max(0, (mem.detourTimer ?? 0) - dt);
  } else if (gDist > 7.5 && Math.abs(bot.speed) > 0.3 && stepMoved < Math.max(0.015, dt * 0.7)) {
    mem.stuckTimer = (mem.stuckTimer ?? 0) + dt;
    if (mem.stuckTimer > 0.65) {
      mem.stuckTimer = 0;
      mem.detourTimer = 1.45;
      mem.detourDir = randFn() > 0.5 ? 1 : -1;
    }
  } else {
    mem.stuckTimer = Math.max(0, (mem.stuckTimer ?? 0) - dt * 1.5);
  }

  let drive: TankDriveInput;
  const desiredHullYaw =
    botSpec.turretYawLimit !== null && distToTarget < maxEngageDist * 0.85
      ? yawToTarget
      : gDist > 5.0
        ? Math.atan2(-gdx, -gdz)
        : yawToTarget;

  if ((mem.detourTimer ?? 0) > 0) {
    const dDir = mem.detourDir ?? 1;
    const reversingPhase = (mem.detourTimer ?? 0) > 0.85;
    drive = {
      forward: !reversingPhase,
      backward: reversingPhase,
      left: dDir > 0,
      right: dDir < 0,
      boost: false,
    };
  } else {
    const hullErr = wrapAngle(desiredHullYaw - bot.yaw);
    drive = {
      forward: gDist > 5.0 && Math.abs(hullErr) < 1.32,
      backward: distToTarget < preferredMin * 0.7 && botSpec.turretYawLimit !== null,
      left: hullErr > 0.14,
      right: hullErr < -0.14,
      boost: distToTarget > 140 && Math.abs(hullErr) < 0.35,
    };
  }

  const aimYaw = distToTarget < maxEngageDist ? yawToTarget : desiredHullYaw;
  const turretErr = Math.abs(wrapAngle(aimYaw - bot.turretYaw));
  const wantFire =
    distToTarget < maxEngageDist &&
    distToTarget > 10 &&
    turretErr < 0.17 &&
    mem.fireCooldown <= 0;

  return {
    drive,
    targetYaw: aimYaw,
    wantFire,
  };
}

export interface ZoneUnitPos {
  x: number;
  z: number;
}

/**
 * Pure War Thunder capture point step function.
 * Returns events for newly captured zones so callers can award Spawn Points & chimes.
 */
export function stepCaptureZones(
  zones: CaptureZoneSnapshot[],
  allies: ZoneUnitPos[],
  enemies: ZoneUnitPos[],
  dt: number
): Array<{ id: "A" | "B" | "C"; newOwner: ZoneOwner }> {
  const events: Array<{ id: "A" | "B" | "C"; newOwner: ZoneOwner }> = [];
  const capRate = 0.14; // ~7 seconds to flip neutral -> owned

  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    const def = CAPTURE_ZONES.find((c) => c.id === z.id);
    if (!def) continue;

    let allyCount = 0;
    for (let a = 0; a < allies.length; a++) {
      if (Math.hypot(allies[a].x - def.x, allies[a].z - def.z) <= def.radius) allyCount++;
    }
    let enemyCount = 0;
    for (let e = 0; e < enemies.length; e++) {
      if (Math.hypot(enemies[e].x - def.x, enemies[e].z - def.z) <= def.radius) enemyCount++;
    }

    z.contested = allyCount > 0 && enemyCount > 0;
    if (z.contested) continue;

    const prevOwner = z.owner;
    if (allyCount > 0) {
      z.progress = Math.min(1, z.progress + capRate * (1 + (allyCount - 1) * 0.4) * dt);
    } else if (enemyCount > 0) {
      z.progress = Math.max(-1, z.progress - capRate * (1 + (enemyCount - 1) * 0.4) * dt);
    }

    if (z.progress >= 0.999) {
      z.owner = "ally";
    } else if (z.progress <= -0.999) {
      z.owner = "enemy";
    } else if (Math.abs(z.progress) < 0.08) {
      z.owner = "neutral";
    }

    if (z.owner !== prevOwner && (z.owner === "ally" || z.owner === "enemy")) {
      events.push({ id: z.id, newOwner: z.owner });
    }
  }

  return events;
}
