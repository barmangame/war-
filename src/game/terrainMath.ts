export const PLAYABLE_RADIUS = 520;
export const TERRAIN_SIZE = 1400;

export interface CaptureZoneDef {
  id: "A" | "B" | "C";
  labelFa: string;
  x: number;
  z: number;
  radius: number;
}

export const CAPTURE_ZONES: CaptureZoneDef[] = [
  { id: "A", labelFa: "شهرک غربی", x: -225, z: -18, radius: 26 },
  { id: "B", labelFa: "قلعه مرکزی", x: 0, z: -48, radius: 28 },
  { id: "C", labelFa: "پایگاه سوخت", x: 225, z: 14, radius: 26 },
];

export const ALLY_SPAWN_CENTER = { x: 0, z: 320 };
export const ENEMY_SPAWN_CENTER = { x: 0, z: -310 };

export const BRIDGE_CROSSING_XS = [-210, 0, 210] as const;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Center Z coordinate of the meandering desert wadi / dry oasis riverbed at a given X.
 */
export function wadiCenterZAt(x: number): number {
  return 68 + Math.sin(x * 0.0085 + 0.35) * 26 + Math.cos(x * 0.019) * 8.5;
}

/**
 * Returns 0..1 factor representing proximity to the wadi riverbed (0 = high bank, 1 = bed center).
 */
export function wadiFactorAt(x: number, z: number): number {
  const dz = Math.abs(z - wadiCenterZAt(x));
  return 1 - smoothstep(7.5, 26.5, dz);
}

/**
 * Deterministic multi-highway dirt road network spanning the 1400m desert theater:
 * Central N-S Highway, West & East Flank Highways, A-B-C Tactical Boulevard, and South/North Armored Rings.
 */
export function roadFactorAt(x: number, z: number): number {
  // 1. Grand North-South central highway through central bridge & Zone B
  const nsCenter =
    z >= -385 && z <= 385 ? 1 - smoothstep(5.5, 11.5, Math.abs(x)) : 0;

  // 2. Western & Eastern flank highways connecting South wings to Zones A & C and North ridge
  const nsWest =
    z >= -340 && z <= 330 ? 1 - smoothstep(4.6, 9.5, Math.abs(x + 215)) : 0;
  const nsEast =
    z >= -340 && z <= 330 ? 1 - smoothstep(4.6, 9.5, Math.abs(x - 215)) : 0;

  // 3. East-West tactical boulevard connecting A (-225, -18) <-> B (0, -48) <-> C (225, 14)
  const ewTargetZ =
    x < 0
      ? -48 + (-18 - -48) * smoothstep(0, 225, -x)
      : -48 + (14 - -48) * smoothstep(0, 225, x);
  const ewRoad =
    Math.abs(x) <= 295 ? 1 - smoothstep(5.0, 10.5, Math.abs(z - ewTargetZ)) : 0;

  // 4. Southern curved flank ring linking Allied FOB to West & East bridges
  const southDist = Math.abs(Math.hypot(x * 0.85, (z - 150) * 1.1) - 210);
  const southLoop = z > 45 ? 1 - smoothstep(4.5, 9.5, southDist) : 0;

  // 5. Northern curved flank ring linking Enemy ridge to A & C flanks
  const northDist = Math.abs(Math.hypot(x * 0.85, (z + 140) * 1.12) - 215);
  const northLoop = z < -45 ? 1 - smoothstep(4.5, 9.5, northDist) : 0;

  return Math.max(
    nsCenter,
    nsWest * 0.9,
    nsEast * 0.9,
    ewRoad * 0.94,
    southLoop * 0.82,
    northLoop * 0.82
  );
}

/**
 * Analytical desert canyon battlefield heightfield (1400x1400m, playable radius 520m).
 * Gently rolling dunes, carved wadi riverbed with 3 bridge/causeway crossings,
 * elevated sniping mesas, flat zone pads, and towering terraced sandstone canyon rim.
 */
export function groundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // Rolling desert dunes & broad tactical basins
  const rolling =
    Math.sin(x * 0.0095 + 0.5) * Math.cos(z * 0.0085 - 0.3) * 4.4 +
    Math.sin(x * 0.023 - z * 0.019) * 1.35 +
    Math.cos(x * 0.006 + z * 0.0075) * 2.6;

  // Smooth gently around South Allied FOB & main highways
  const spawnFlat = 1 - smoothstep(35, 95, Math.hypot(x, z - 295));
  const road = roadFactorAt(x, z);
  const flatFactor = Math.min(1, spawnFlat * 0.82 + road * 0.58);
  let h = rolling * (1 - flatFactor * 0.72);

  // Grand desert plateaus, sniping ridges & dune crests between sectors
  const hillNW = Math.exp(-((x + 315) ** 2 / 7200 + (z + 195) ** 2 / 5800)) * 15.5;
  const hillNE = Math.exp(-((x - 320) ** 2 / 7600 + (z + 205) ** 2 / 6400)) * 16.5;
  const hillSW = Math.exp(-((x + 305) ** 2 / 6800 + (z - 210) ** 2 / 5600)) * 11.2;
  const hillSE = Math.exp(-((x - 310) ** 2 / 6600 + (z - 205) ** 2 / 5800)) * 12.0;
  const midRidgeN = Math.exp(-((x - 12) ** 2 / 11500 + (z + 255) ** 2 / 2600)) * 10.5;
  const overlookW = Math.exp(-((x + 115) ** 2 / 2400 + (z - 155) ** 2 / 2200)) * 6.4;
  const overlookE = Math.exp(-((x - 115) ** 2 / 2400 + (z - 155) ** 2 / 2200)) * 6.4;
  const midMesaW = Math.exp(-((x + 125) ** 2 / 2200 + (z + 115) ** 2 / 2000)) * 7.8;
  const midMesaE = Math.exp(-((x - 125) ** 2 / 2200 + (z + 115) ** 2 / 2000)) * 7.8;
  h += hillNW + hillNE + hillSW + hillSE + midRidgeN + overlookW + overlookE + midMesaW + midMesaE;

  // Level pads cleanly beneath capture zones A, B, C so towns/bases sit flat
  for (let i = 0; i < CAPTURE_ZONES.length; i++) {
    const cz = CAPTURE_ZONES[i];
    const dist = Math.hypot(x - cz.x, z - cz.z);
    if (dist < cz.radius + 26) {
      const padT = 1 - smoothstep(cz.radius - 2, cz.radius + 26, dist);
      const targetH = cz.id === "B" ? 1.8 : 0.75;
      h = h * (1 - padT * 0.88) + targetH * (padT * 0.88);
    }
  }

  // Shallow meandering dry riverbed (wadi) across center, leveled cleanly under the 3 bridge crossings
  const wadi = wadiFactorAt(x, z);
  let bridgeKeep = 0;
  for (let b = 0; b < BRIDGE_CROSSING_XS.length; b++) {
    const bx = BRIDGE_CROSSING_XS[b];
    const k = 1 - smoothstep(9.5, 22, Math.abs(x - bx));
    if (k > bridgeKeep) bridgeKeep = k;
  }
  h -= wadi * 1.65 * (1 - bridgeKeep * 0.9);

  // Smooth Southern proving corridor straight ahead of South FOB (x near 0, z 210..335)
  const rangeCorridor =
    (1 - smoothstep(18, 42, Math.abs(x))) *
    (1 - smoothstep(42, 74, Math.abs(z - 275)));
  h *= 1 - rangeCorridor * 0.75;

  // Towering terraced sandstone canyon rim enclosing the 1400m arena
  if (r > PLAYABLE_RADIUS - 8) {
    const rimT = smoothstep(PLAYABLE_RADIUS - 8, PLAYABLE_RADIUS + 110, r);
    const angle = Math.atan2(z, x);
    const mesaMod =
      0.78 +
      0.24 * Math.sin(angle * 5 + 0.9) +
      0.16 * Math.cos(angle * 9 - 0.5) +
      0.12 * Math.sin(angle * 14 + 1.8);
    const rawWall = rimT * rimT * 105 * mesaMod;
    const terrace =
      Math.floor(rawWall / 11) * 11 +
      smoothstep(0.0, 0.82, (rawWall % 11) / 11) * 11;
    h += rawWall * 0.45 + terrace * 0.55;
  }

  return h;
}

/**
 * Drivable surface elevation accounting for the 3 concrete/bailey bridge decks across the wadi
 * (at x = -210, x = 0, x = +210). Tanks roll smoothly onto and off every crossing!
 */
export function driveSurfaceHeightAt(x: number, z: number): number {
  const groundH = groundHeightAt(x, z);
  for (let b = 0; b < BRIDGE_CROSSING_XS.length; b++) {
    const bx = BRIDGE_CROSSING_XS[b];
    const cz = wadiCenterZAt(bx);
    const halfSpanX = bx === 0 ? 9.8 : 8.2;
    const halfSpanZ = 18.5;
    if (Math.abs(x - bx) <= halfSpanX && Math.abs(z - cz) <= halfSpanZ) {
      const deckTop = groundHeightAt(bx, cz) + 0.72;
      const rampT = 1 - smoothstep(halfSpanZ - 3.0, halfSpanZ, Math.abs(z - cz));
      return groundH + (deckTop - groundH) * rampT;
    }
  }
  return groundH;
}

/**
 * Computes unit surface normal from finite differences on the drivable surface heightfield.
 */
export function groundNormalAt(
  x: number,
  z: number,
  out: { x: number; y: number; z: number } = { x: 0, y: 1, z: 0 }
): { x: number; y: number; z: number } {
  const eps = 0.9;
  const hL = driveSurfaceHeightAt(x - eps, z);
  const hR = driveSurfaceHeightAt(x + eps, z);
  const hD = driveSurfaceHeightAt(x, z - eps);
  const hU = driveSurfaceHeightAt(x, z + eps);

  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const invLen = 1 / Math.hypot(nx, ny, nz);
  out.x = nx * invLen;
  out.y = ny * invLen;
  out.z = nz * invLen;
  return out;
}

export function clampToPlayableArea(
  x: number,
  z: number,
  margin = 6.0
): { x: number; z: number; clamped: boolean } {
  const maxR = PLAYABLE_RADIUS - margin;
  const r = Math.hypot(x, z);
  if (r <= maxR || r === 0) {
    return { x, z, clamped: false };
  }
  const s = maxR / r;
  return { x: x * s, z: z * s, clamped: true };
}
