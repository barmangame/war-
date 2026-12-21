import { clampToPlayableArea, groundHeightAt } from "./terrainMath";
import { TANK_SPECS, type AmmoSpec, type TankSpec, type WorldBoxCollider } from "./types";

export const GRAVITY = 22.0; // tuned for weighty yet readable shell arcs

export interface TankKinematicsState {
  x: number;
  z: number;
  yaw: number; // radians, 0 faces -Z
  speed: number; // m/s signed (forward positive)
  turnRate: number; // rad/s
  turretYaw: number; // world yaw radians, 0 faces -Z
  turretAngVel: number; // rad/s
  barrelPitch: number; // radians relative to turret horizontal (positive = up)
  recoilOffset: number; // 0..1 normalized recoil kick
  recoilVel: number;
  suspPitch: number; // radians (hull rock front/back)
  suspPitchVel: number;
  suspRoll: number; // radians (hull roll side/side)
  suspRollVel: number;
  trackDistL: number;
  trackDistR: number;
  wheelAngle: number;
  braking: boolean;
  throttleInput: number;
}

export interface TankDriveInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
}

export function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function createInitialTankState(x = 0, z = 24, yaw = 0): TankKinematicsState {
  return {
    x,
    z,
    yaw,
    speed: 0,
    turnRate: 0,
    turretYaw: yaw,
    turretAngVel: 0,
    barrelPitch: 0.025,
    recoilOffset: 0,
    recoilVel: 0,
    suspPitch: 0,
    suspPitchVel: 0,
    suspRoll: 0,
    suspRollVel: 0,
    trackDistL: 0,
    trackDistR: 0,
    wheelAngle: 0,
    braking: false,
    throttleInput: 0,
  };
}

/**
 * Steps tank hull driving physics, suspension spring dynamics, and barrel recoil recovery.
 */
export function stepTankKinematics(
  state: TankKinematicsState,
  input: TankDriveInput,
  dt: number,
  colliders: WorldBoxCollider[] = [],
  spec: TankSpec = TANK_SPECS.m74
): void {
  const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  state.throttleInput = throttle;

  const maxFwd = input.boost ? spec.maxBoostFwd : spec.maxFwd;
  const maxRev = spec.maxRev;
  const accel = input.boost ? spec.boostAccel : spec.accel;
  const brakeDecel = spec.brakeDecel;
  const coastDrag = spec.coastDrag;

  const prevSpeed = state.speed;
  state.braking = false;

  if (throttle > 0) {
    if (state.speed < 0) {
      state.braking = true;
      state.speed = Math.min(0, state.speed + brakeDecel * dt);
    } else {
      state.speed = Math.min(maxFwd, state.speed + accel * dt);
    }
  } else if (throttle < 0) {
    if (state.speed > 0.35) {
      state.braking = true;
      state.speed = Math.max(0, state.speed - brakeDecel * dt);
    } else {
      state.speed = Math.max(-maxRev, state.speed - accel * 0.68 * dt);
    }
  } else {
    if (Math.abs(state.speed) <= coastDrag * dt) {
      state.speed = 0;
    } else {
      state.speed -= Math.sign(state.speed) * coastDrag * dt;
    }
  }

  // Class-specific tracked neutral turn rate
  const speedRatio = Math.min(1, Math.abs(state.speed) / maxFwd);
  const targetTurnRate = steer * (spec.turnRateStationary - speedRatio * spec.turnRateSpeedPenalty);
  state.turnRate = damp(state.turnRate, targetTurnRate, 4.8, dt);

  // Reverse steering feels natural like a tank/vehicle
  const steerDir = state.speed < -0.5 ? -1 : 1;
  state.yaw = wrapAngle(state.yaw + state.turnRate * steerDir * dt);

  // Advance position along forward (-Z rotated by yaw)
  const fx = -Math.sin(state.yaw);
  const fz = -Math.cos(state.yaw);
  let nextX = state.x + fx * state.speed * dt;
  let nextZ = state.z + fz * state.speed * dt;

  // Simple solid box collision resolution with tank hull bounding circle
  const tankRadius = spec.id === "vanguard" ? 2.15 : spec.id === "kodiak" ? 2.75 : 2.55;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.destructible || c.height <= 0.1) continue; // disabled targets & destructible props never block tanks
    const closestX = Math.max(c.x - c.halfW, Math.min(nextX, c.x + c.halfW));
    const closestZ = Math.max(c.z - c.halfD, Math.min(nextZ, c.z + c.halfD));
    const dx = nextX - closestX;
    const dz = nextZ - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < tankRadius * tankRadius) {
      const dist = Math.sqrt(distSq);
      if (dist > 1e-4) {
        const push = tankRadius - dist;
        nextX += (dx / dist) * push;
        nextZ += (dz / dist) * push;
      } else {
        // Inside box center fallback
        const penX = c.halfW + tankRadius - Math.abs(nextX - c.x);
        const penZ = c.halfD + tankRadius - Math.abs(nextZ - c.z);
        if (penX < penZ) nextX += (nextX >= c.x ? 1 : -1) * penX;
        else nextZ += (nextZ >= c.z ? 1 : -1) * penZ;
      }
      state.speed *= 0.65;
    }
  }

  const clamped = clampToPlayableArea(nextX, nextZ, 4.5);
  state.x = clamped.x;
  state.z = clamped.z;
  if (clamped.clamped) {
    state.speed *= 0.55;
  }

  // Track tread travel distances for UV scroll & wheel rotation
  const halfTrackSpan = 1.55;
  const ds = state.speed * dt;
  const dTurn = state.turnRate * steerDir * halfTrackSpan * dt;
  state.trackDistL += ds - dTurn;
  state.trackDistR += ds + dTurn;
  state.wheelAngle = (state.trackDistL + state.trackDistR) * 0.5 / 0.36;

  // Suspension pitch/roll spring reactions to acceleration & turning
  const longAccel = (state.speed - prevSpeed) / Math.max(dt, 1e-4);
  const squatTarget = Math.max(-0.075, Math.min(0.075, -longAccel * 0.0042));
  const rollTarget = Math.max(-0.06, Math.min(0.06, -state.turnRate * (Math.abs(state.speed) * 0.0042 + 0.008)));

  const springK = 36;
  const springD = 6.2;
  state.suspPitchVel += ((squatTarget - state.suspPitch) * springK - state.suspPitchVel * springD) * dt;
  state.suspPitch += state.suspPitchVel * dt;

  state.suspRollVel += ((rollTarget - state.suspRoll) * springK - state.suspRollVel * springD) * dt;
  state.suspRoll += state.suspRollVel * dt;

  // Recoil hydraulic damper return
  if (state.recoilOffset > 0 || Math.abs(state.recoilVel) > 0.001) {
    const recoilK = 28;
    const recoilD = 8.4;
    state.recoilVel += (-state.recoilOffset * recoilK - state.recoilVel * recoilD) * dt;
    state.recoilOffset += state.recoilVel * dt;
    if (state.recoilOffset < 0) {
      state.recoilOffset = 0;
      state.recoilVel = 0;
    }
  }
}

/**
 * Applies physical cannon recoil kick to both barrel and hull suspension opposite the firing direction.
 */
export function applyFireRecoil(state: TankKinematicsState, impulse: number): void {
  state.recoilOffset = Math.min(1.0, 0.92 * impulse);
  state.recoilVel = 0.0;

  // Decompose turret firing direction into hull forward & right components
  const relYaw = wrapAngle(state.turretYaw - state.yaw);
  const kickForward = Math.cos(relYaw); // +1 shooting forward -> nose pitches up
  const kickRight = -Math.sin(relYaw); // shooting right -> hull rolls left

  state.suspPitchVel += kickForward * 0.58 * impulse;
  state.suspRollVel += kickRight * 0.44 * impulse;
}

/**
 * Smoothly traverses turret yaw and barrel elevation at realistic per-tank hydraulic speeds.
 * Supports casemate tank destroyers with limited horizontal gun traverse arcs.
 */
export function stepTurretAim(
  state: TankKinematicsState,
  targetWorldYaw: number,
  targetPitch: number,
  dt: number,
  spec: TankSpec = TANK_SPECS.m74
): void {
  let effectiveTargetYaw = targetWorldYaw;
  if (spec.turretYawLimit !== null) {
    const relTarget = wrapAngle(targetWorldYaw - state.yaw);
    const clampedRel = Math.max(-spec.turretYawLimit, Math.min(spec.turretYawLimit, relTarget));
    effectiveTargetYaw = wrapAngle(state.yaw + clampedRel);
  }

  const yawDiff = wrapAngle(effectiveTargetYaw - state.turretYaw);
  const maxYawSpeed = spec.turretTraverseSpeed;
  const desiredAngVel = Math.max(-maxYawSpeed, Math.min(maxYawSpeed, yawDiff * 2.8));
  state.turretAngVel = damp(state.turretAngVel, desiredAngVel, 4.2, dt);

  const stepYaw = state.turretAngVel * dt;
  if (Math.abs(stepYaw) >= Math.abs(yawDiff) && Math.abs(yawDiff) < 0.04) {
    state.turretYaw = effectiveTargetYaw;
    state.turretAngVel *= 0.25;
  } else {
    state.turretYaw = wrapAngle(state.turretYaw + stepYaw);
  }

  if (spec.turretYawLimit !== null) {
    const curRel = wrapAngle(state.turretYaw - state.yaw);
    if (curRel > spec.turretYawLimit) {
      state.turretYaw = wrapAngle(state.yaw + spec.turretYawLimit);
      state.turretAngVel = 0;
    } else if (curRel < -spec.turretYawLimit) {
      state.turretYaw = wrapAngle(state.yaw - spec.turretYawLimit);
      state.turretAngVel = 0;
    }
  }

  const clampedPitch = Math.max(spec.minPitch, Math.min(spec.maxPitch, targetPitch));
  const pitchDiff = clampedPitch - state.barrelPitch;
  const maxPitchSpeed = spec.elevSpeed;
  const desiredPitchStep = Math.max(-maxPitchSpeed * dt, Math.min(maxPitchSpeed * dt, pitchDiff));
  state.barrelPitch = Math.max(spec.minPitch, Math.min(spec.maxPitch, state.barrelPitch + desiredPitchStep));
}

/**
 * Solves exact low-arc ballistic elevation pitch (radians) to hit a point at
 * horizontal distance `horizDist` and height delta `deltaY` from the cannon pivot.
 * Compensates for both gravity and slight aerodynamic drag.
 */
export function solveBallisticPitch(
  horizDist: number,
  deltaY: number,
  spec: AmmoSpec
): number {
  const d = Math.max(4, horizDist);
  const v = spec.muzzleSpeed;
  const g = GRAVITY * spec.gravityScale;
  // Closed-form exact vacuum ballistic solution, with slight drag adjustment for flight time
  const v2 = v * v;
  const disc = v2 * v2 - g * (g * d * d + 2 * deltaY * v2);
  if (disc <= 0) {
    return Math.atan2(deltaY, d);
  }
  const basePitch = Math.atan((v2 - Math.sqrt(disc)) / (g * d));
  // Mild drag compensation: flight takes slightly longer so shell drops slightly more
  const flightT = d / (v * Math.cos(basePitch));
  const extraDrop = 0.5 * g * flightT * flightT * spec.drag * flightT * 0.6;
  return basePitch + Math.atan2(extraDrop, d);
}

/**
 * Traces the projectile's actual ballistic landing point along its current firing ray
 * so the projected gun reticle matches where the fired shell will truly hit.
 */
export function predictBallisticImpact(
  origin: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
  spec: AmmoSpec,
  colliders: WorldBoxCollider[],
  maxTime = 2.6,
  stepDt = 0.03
): { x: number; y: number; z: number; hit: boolean } {
  const state: BallisticStepState = {
    x: origin.x,
    y: origin.y,
    z: origin.z,
    vx: dir.x * spec.muzzleSpeed,
    vy: dir.y * spec.muzzleSpeed,
    vz: dir.z * spec.muzzleSpeed,
    age: 0,
  };
  const steps = Math.ceil(maxTime / stepDt);
  for (let i = 0; i < steps; i++) {
    const res = stepProjectileBallistics(state, spec, stepDt, colliders);
    if (res) {
      return { x: res.x, y: res.y, z: res.z, hit: true };
    }
  }
  return { x: state.x, y: state.y, z: state.z, hit: false };
}

export interface BallisticHit {
  hit: boolean;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  kind: "ground" | "collider";
  colliderId?: string;
}

export interface BallisticStepState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
}

/**
 * Swept projectile integration step checking both analytical ground and world box colliders.
 * Prevents tunneling even for hyper-velocity APFSDS rounds.
 */
export function stepProjectileBallistics(
  p: BallisticStepState,
  spec: AmmoSpec,
  dt: number,
  colliders: WorldBoxCollider[]
): BallisticHit | null {
  const prevX = p.x;
  const prevY = p.y;
  const prevZ = p.z;

  // Apply gravity and aerodynamic drag
  p.vy -= GRAVITY * spec.gravityScale * dt;
  const dragMul = Math.max(0, 1 - spec.drag * dt);
  p.vx *= dragMul;
  p.vy *= dragMul;
  p.vz *= dragMul;

  const nextX = prevX + p.vx * dt;
  const nextY = prevY + p.vy * dt;
  const nextZ = prevZ + p.vz * dt;
  p.age += dt;

  // Sub-sample swept ray to eliminate tunneling
  const segLen = Math.hypot(nextX - prevX, nextY - prevY, nextZ - prevZ);
  const steps = Math.max(1, Math.ceil(segLen / 0.65));

  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const sx = prevX + (nextX - prevX) * t;
    const sy = prevY + (nextY - prevY) * t;
    const sz = prevZ + (nextZ - prevZ) * t;

    // Check colliders first
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (
        sx >= c.x - c.halfW - 0.16 &&
        sx <= c.x + c.halfW + 0.16 &&
        sz >= c.z - c.halfD - 0.16 &&
        sz <= c.z + c.halfD + 0.16 &&
        sy >= c.baseY - 0.1 &&
        sy <= c.baseY + c.height + 0.18
      ) {
        // Determine approximate hit normal from face penetration
        const dLeft = Math.abs(sx - (c.x - c.halfW));
        const dRight = Math.abs(c.x + c.halfW - sx);
        const dFront = Math.abs(c.z + c.halfD - sz);
        const dBack = Math.abs(sz - (c.z - c.halfD));
        const dTop = Math.abs(c.baseY + c.height - sy);
        const minD = Math.min(dLeft, dRight, dFront, dBack, dTop);

        let nx = 0, ny = 1, nz = 0;
        if (minD === dLeft) { nx = -1; ny = 0; nz = 0; }
        else if (minD === dRight) { nx = 1; ny = 0; nz = 0; }
        else if (minD === dFront) { nx = 0; ny = 0; nz = 1; }
        else if (minD === dBack) { nx = 0; ny = 0; nz = -1; }

        p.x = sx;
        p.y = sy;
        p.z = sz;
        return {
          hit: true,
          x: sx,
          y: sy,
          z: sz,
          nx,
          ny,
          nz,
          kind: "collider",
          colliderId: c.id,
        };
      }
    }

    // Check terrain heightfield
    const gh = groundHeightAt(sx, sz);
    if (sy <= gh) {
      p.x = sx;
      p.y = gh;
      p.z = sz;
      return {
        hit: true,
        x: sx,
        y: gh,
        z: sz,
        nx: 0,
        ny: 1,
        nz: 0,
        kind: "ground",
      };
    }
  }

  p.x = nextX;
  p.y = nextY;
  p.z = nextZ;
  return null;
}
