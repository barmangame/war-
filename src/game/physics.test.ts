import test from "node:test";
import assert from "node:assert/strict";
import { groundHeightAt, groundNormalAt, clampToPlayableArea, PLAYABLE_RADIUS } from "./terrainMath";
import {
  createInitialTankState,
  stepTankKinematics,
  stepTurretAim,
  applyFireRecoil,
  solveBallisticPitch,
  predictBallisticImpact,
  stepProjectileBallistics,
  wrapAngle,
} from "./physics";
import { AMMO_SPECS, TANK_SPECS } from "./types";

test("terrain heightfield returns finite height and normalized surface normal", () => {
  const h = groundHeightAt(0, 0);
  assert.ok(Number.isFinite(h));
  const rimH = groundHeightAt(PLAYABLE_RADIUS + 80, 0);
  assert.ok(rimH > h + 8, `Canyon rim should rise well above central basin (rim=${rimH}, center=${h})`);

  const n = groundNormalAt(12, -14);
  const len = Math.hypot(n.x, n.y, n.z);
  assert.ok(Math.abs(len - 1) < 1e-4);
  assert.ok(n.y > 0.4);
});

test("clampToPlayableArea keeps tank inside 520m canyon perimeter", () => {
  const res = clampToPlayableArea(560, 0, 5);
  assert.equal(res.clamped, true);
  assert.ok(Math.hypot(res.x, res.z) <= PLAYABLE_RADIUS - 4.99);

  const inside = clampToPlayableArea(10, -10, 5);
  assert.equal(inside.clamped, false);
});

test("tank accelerates realistically, caps off-road speed, and recovers recoil smoothly", () => {
  const tank = createInitialTankState(0, 320, 0);
  const input = { forward: true, backward: false, left: false, right: false, boost: false };

  for (let i = 0; i < 60; i++) {
    stepTankKinematics(tank, input, 1 / 60);
  }
  assert.ok(tank.speed > 3.6 && tank.speed < 5.6, `Expected weighty 1s acceleration, got ${tank.speed}`);
  assert.ok(tank.z < 319, "Tank facing yaw=0 should advance along -Z");

  for (let i = 0; i < 360; i++) {
    stepTankKinematics(tank, input, 1 / 60);
  }
  assert.ok(tank.speed <= 11.41 && tank.speed >= 11.1, `Off-road top speed should cap near 11.4 m/s, got ${tank.speed}`);

  // Fire recoil kicks barrel back and rocks hull
  applyFireRecoil(tank, AMMO_SPECS.he.recoilImpulse);
  assert.ok(tank.recoilOffset > 0.8);
  const kickVel = tank.suspPitchVel;
  assert.ok(kickVel > 0.3);

  for (let i = 0; i < 120; i++) {
    stepTankKinematics(tank, { ...input, forward: false }, 1 / 60);
  }
  assert.ok(tank.recoilOffset < 0.08, "Hydraulic recoil damper should recover barrel");
});

test("turret traverse obeys realistic hydraulic speed and wraps cleanly across PI", () => {
  const tank = createInitialTankState(0, 0, 0);
  tank.turretYaw = Math.PI - 0.1;
  const target = -Math.PI + 0.1; // shortest diff is +0.2 rad
  for (let i = 0; i < 60; i++) {
    stepTurretAim(tank, target, 1.2, 1 / 60);
  }
  assert.ok(Math.abs(wrapAngle(tank.turretYaw - target)) < 0.05);
  assert.ok(tank.barrelPitch <= 0.361, "Barrel pitch must clamp to elevation limit");

  // Large 180-degree traverse must NOT snap quickly — takes realistic ~5s
  const heavy = createInitialTankState(0, 0, 0);
  for (let i = 0; i < 60; i++) {
    stepTurretAim(heavy, Math.PI, 0.05, 1 / 60);
  }
  const rotated1s = Math.abs(wrapAngle(heavy.turretYaw));
  assert.ok(rotated1s > 0.35 && rotated1s < 0.72, `1s turret traverse should be realistic (<0.72 rad), got ${rotated1s}`);
});

test("solveBallisticPitch lands APFSDS and HE accurately onto target height & range", () => {
  for (const ammoId of ["apfsds", "he"] as const) {
    const spec = AMMO_SPECS[ammoId];
    const dist = 42;
    const muzzleY = groundHeightAt(0, 0) + 2.2;
    const targetY = muzzleY + 1.5;
    const pitch = solveBallisticPitch(dist, targetY - muzzleY, spec);
    const shell = {
      x: 0,
      y: muzzleY,
      z: 0,
      vx: 0,
      vy: Math.sin(pitch) * spec.muzzleSpeed,
      vz: -Math.cos(pitch) * spec.muzzleSpeed,
      age: 0,
    };
    let yAtTarget = muzzleY;
    for (let i = 0; i < 300; i++) {
      const prevZ = shell.z;
      const prevY = shell.y;
      stepProjectileBallistics(shell, spec, 1 / 120, []);
      if (shell.z <= -dist) {
        const t = (-dist - prevZ) / (shell.z - prevZ);
        yAtTarget = prevY + (shell.y - prevY) * t;
        break;
      }
    }
    assert.ok(
      Math.abs(yAtTarget - targetY) < 0.35,
      `${ammoId} missed target height by ${Math.abs(yAtTarget - targetY).toFixed(3)}m`
    );
  }
});

test("swept ballistic step and predictBallisticImpact detect terrain and collider hits", () => {
  // Ground impact
  const shell = { x: 0, y: 2, z: 0, vx: 0, vy: -20, vz: -40, age: 0 };
  let hit = null;
  for (let i = 0; i < 30 && !hit; i++) {
    hit = stepProjectileBallistics(shell, AMMO_SPECS.he, 1 / 60, []);
  }
  assert.ok(hit && hit.kind === "ground");

  // Collider impact with hyper-velocity APFSDS (no tunneling)
  const targetCollider = [
    {
      id: "steel-1",
      kind: "target" as const,
      x: 0,
      z: -10,
      halfW: 2,
      halfD: 0.4,
      height: 3,
      baseY: groundHeightAt(0, -10),
    },
  ];
  const muzzleY = groundHeightAt(0, -10) + 1.5;
  const dart = {
    x: 0,
    y: muzzleY,
    z: 0,
    vx: 0,
    vy: 0,
    vz: -AMMO_SPECS.apfsds.muzzleSpeed,
    age: 0,
  };
  let dartHit = null;
  for (let i = 0; i < 30 && !dartHit; i++) {
    dartHit = stepProjectileBallistics(dart, AMMO_SPECS.apfsds, 0.04, targetCollider);
  }
  assert.ok(dartHit && dartHit.kind === "collider" && dartHit.colliderId === "steel-1");

  const pred = predictBallisticImpact(
    { x: 0, y: muzzleY, z: 0 },
    { x: 0, y: 0, z: -1 },
    AMMO_SPECS.apfsds,
    targetCollider
  );
  assert.equal(pred.hit, true);
  assert.ok(Math.abs(pred.z - -9.6) < 0.8, `Predicted impact z should land near front face, got ${pred.z}`);
});

test("tank classes have distinct speed, traverse, and casemate arc limits", () => {
  const light = createInitialTankState(0, 35, 0);
  const mbt = createInitialTankState(0, 35, 0);
  const heavy = createInitialTankState(0, 35, 0);
  const td = createInitialTankState(0, 35, 0);
  const fwd = { forward: true, backward: false, left: false, right: false, boost: false };

  for (let i = 0; i < 180; i++) {
    stepTankKinematics(light, fwd, 1 / 60, [], TANK_SPECS.vanguard);
    stepTankKinematics(mbt, fwd, 1 / 60, [], TANK_SPECS.m74);
    stepTankKinematics(heavy, fwd, 1 / 60, [], TANK_SPECS.kodiak);
  }
  assert.ok(light.speed > mbt.speed && mbt.speed > heavy.speed, `Expected light > MBT > heavy, got ${light.speed}/${mbt.speed}/${heavy.speed}`);

  for (let i = 0; i < 60; i++) {
    stepTurretAim(light, Math.PI * 0.5, 0, 1 / 60, TANK_SPECS.vanguard);
    stepTurretAim(heavy, Math.PI * 0.5, 0, 1 / 60, TANK_SPECS.kodiak);
    stepTurretAim(td, Math.PI * 0.5, 0, 1 / 60, TANK_SPECS.strider);
  }
  assert.ok(light.turretYaw > heavy.turretYaw * 1.8, "Light tank turret must traverse much faster than heavy");
  assert.ok(
    Math.abs(wrapAngle(td.turretYaw - td.yaw)) <= (TANK_SPECS.strider.turretYawLimit ?? 0) + 1e-4,
    "Casemate S-152 gun must stay strictly inside horizontal traverse arc"
  );
});

import { computeBotDecision, getWaveSpawns, MAX_WAVES, resolveArmorHit, stepCaptureZones } from "./combat";
import { createAircraftState, predictBombImpact, stepPilotAircraft } from "./aircraft";
import { CAPTURE_ZONES } from "./terrainMath";

test("resolveArmorHit rewards flat APFSDS penetration and ricochets steep grazing hits", () => {
  const flatPen = resolveArmorHit(
    { x: 0, y: 0, z: -1 },
    { x: 0, y: 0, z: 1 },
    AMMO_SPECS.apfsds,
    TANK_SPECS.m74,
    TANK_SPECS.vanguard
  );
  assert.equal(flatPen.outcome, "penetration");
  assert.ok(flatPen.damage >= 50, `Expected high flat penetration damage, got ${flatPen.damage}`);

  const grazeHeavy = resolveArmorHit(
    { x: 0.98, y: 0, z: -0.2 },
    { x: 0, y: 0, z: 1 },
    AMMO_SPECS.he,
    TANK_SPECS.vanguard,
    TANK_SPECS.kodiak
  );
  assert.equal(grazeHeavy.outcome, "ricochet");
  assert.equal(grazeHeavy.damage, 0);
});

test("getWaveSpawns scales bot count across 3 waves inside expanded 520m playable canyon", () => {
  assert.equal(MAX_WAVES, 3);
  const w1 = getWaveSpawns(1);
  const w2 = getWaveSpawns(2);
  const w3 = getWaveSpawns(3);
  assert.equal(w1.length, 4);
  assert.equal(w2.length, 5);
  assert.equal(w3.length, 6);
  assert.ok(w2.some((s) => s.isCommander), "Wave 2 should include Commander tank");
  assert.ok(w3.some((s) => s.isCommander), "Wave 3 should include Commander tank");
  for (const sp of [...w1, ...w2, ...w3]) {
    assert.ok(Math.hypot(sp.x, sp.z) < PLAYABLE_RADIUS - 12, `Spawn too close to rim: ${sp.x},${sp.z}`);
    assert.ok(sp.z < -120, "Enemy bots should spawn in the northern canyon combat sector");
    assert.ok(["A", "B", "C"].includes(sp.targetZone));
  }
});

test("computeBotDecision aligns turret, fires when lined up, and advances allies toward capture zones", () => {
  const bot = createInitialTankState(0, -35, Math.PI); // facing south (+Z) toward player
  const mem = {
    anchorX: 0,
    anchorZ: -35,
    waypointX: 0,
    waypointZ: -35,
    replanTimer: 5,
    fireCooldown: 0,
    strafeSign: 1 as const,
  };
  const decision = computeBotDecision(bot, TANK_SPECS.m74, mem, 0, 20, 0.016, () => 0.5);
  assert.equal(decision.wantFire, true, "Aligned bot with clear cooldown should fire at player");

  // S-152 casemate TD facing sideways should steer hull toward player at (20, 10)
  const tdBot = createInitialTankState(0, -30, Math.PI);
  const tdMem = { ...mem, fireCooldown: 3 };
  const tdDecision = computeBotDecision(tdBot, TANK_SPECS.strider, tdMem, 25, -5, 0.016, () => 0.5);
  assert.equal(tdDecision.wantFire, false);
  assert.ok(tdDecision.drive.left || tdDecision.drive.right, "Casemate bot should rotate hull toward flanking player");

  // Moving allied tank far from Zone B should advance north toward Zone B waypoint
  const ally = createInitialTankState(0, 110, 0);
  const allyMem = { ...mem, replanTimer: 0, fireCooldown: 2, assignedZone: "B" as const };
  const zoneB = CAPTURE_ZONES.find((c) => c.id === "B")!;
  const allyDecision = computeBotDecision(ally, TANK_SPECS.m74, allyMem, 0, -90, 0.1, () => 0.5, zoneB.x, zoneB.z, 122);
  assert.equal(allyDecision.drive.forward, true, "Allied tank should advance toward objective zone");
  assert.ok(allyMem.waypointZ < 0, "Allied waypoint should plan inside northern Zone B");
});

test("stepCaptureZones flips neutral to ally, pauses when contested, and triggers events", () => {
  const zones = CAPTURE_ZONES.map((z) => ({
    id: z.id,
    labelFa: z.labelFa,
    owner: "neutral" as const,
    progress: 0,
    contested: false,
  }));
  const defA = CAPTURE_ZONES.find((c) => c.id === "A")!;

  // Contested: 1 ally + 1 enemy inside A should not advance progress
  stepCaptureZones(zones, [{ x: defA.x, z: defA.z }], [{ x: defA.x + 2, z: defA.z }], 2.0);
  assert.equal(zones[0].contested, true);
  assert.equal(zones[0].progress, 0);

  // Uncontested capture by ally should eventually flip ownership and emit event
  let events: ReturnType<typeof stepCaptureZones> = [];
  for (let i = 0; i < 12; i++) {
    events = events.concat(stepCaptureZones(zones, [{ x: defA.x, z: defA.z }], [], 1.0));
  }
  assert.equal(zones[0].owner, "ally");
  assert.equal(events.length, 1);
  assert.equal(events[0].id, "A");
  assert.equal(events[0].newOwner, "ally");
});

test("stepPilotAircraft supports controllable cruise, airbrake dive, boost, and 2-pass bomb CCIP", () => {
  const st = createAircraftState(0, 72, 260, 0, 0, -40, 38, 4);
  const startZ = st.z;
  stepPilotAircraft(st, { steerX: 1, pitchY: -1, boost: true, brake: false }, 0.5);
  assert.ok(st.z < startZ, "Aircraft facing yaw=0 should fly along -Z");
  assert.ok(st.speed > 40 && st.speed <= 48.5, `Boost should accelerate toward 48 m/s, got ${st.speed}`);
  assert.ok(st.roll < -0.1, "Right turn should bank right wing down");

  // Airbrake slows down cleanly for precision ground attack
  for (let i = 0; i < 6; i++) {
    stepPilotAircraft(st, { steerX: 0, pitchY: 0, boost: false, brake: true }, 0.25);
  }
  assert.ok(st.speed < 24, `Airbrake should decelerate toward 20 m/s, got ${st.speed}`);

  // Dive safety floor clamp (+22m above ground)
  st.y = groundHeightAt(st.x, st.z) + 5;
  stepPilotAircraft(st, { steerX: 0, pitchY: -1, boost: false, brake: false }, 0.2);
  assert.ok(st.y >= groundHeightAt(st.x, st.z) + 21.9, "Floor clamp must prevent ground collision");

  // Forward bomb prediction leads ahead of aircraft flight path
  const pred = predictBombImpact(st, 22);
  assert.ok(pred.flightTime > 0.25);
  assert.ok(Math.hypot(pred.x - st.x, pred.z - st.z) > 15, "Bomb impact should lead forward of aircraft");
});

import { BRIDGE_CROSSING_XS, driveSurfaceHeightAt, wadiCenterZAt } from "./terrainMath";

test("disabled colliders never block tanks and all 3 wadi bridges span smoothly above riverbed", () => {
  const tank = createInitialTankState(0, 260, 0);
  const disabledRangeTargets = [
    { id: "target-0", kind: "target" as const, x: 0, z: 245, halfW: 1.45, halfD: 0.45, height: -10, baseY: 0 },
    { id: "target-3", kind: "target" as const, x: 0, z: 215, halfW: 1.8, halfD: 0.45, height: -10, baseY: 0 },
  ];
  const fwd = { forward: true, backward: false, left: false, right: false, boost: true };
  for (let i = 0; i < 1400; i++) {
    stepTankKinematics(tank, fwd, 1 / 60, disabledRangeTargets, TANK_SPECS.m74);
  }
  assert.ok(
    tank.z < 0,
    `Tank should freely cross central highway and bridge into northern sector (z < 0), got z=${tank.z.toFixed(2)}`
  );

  // All 3 wadi bridge deck surfaces stay smooth above riverbed
  for (const bx of BRIDGE_CROSSING_XS) {
    const wz = wadiCenterZAt(bx);
    const bedH = groundHeightAt(bx, wz);
    const deckH = driveSurfaceHeightAt(bx, wz);
    assert.ok(deckH >= bedH + 0.55, `Expected bridge ${bx} deck above riverbed (${deckH} vs ${bedH})`);
  }
});

import type { BotAiMemory } from "./combat";
import { getBattleInfantrySpawns, stepInfantryUnit, type InfantrySimState } from "./infantry";

test("computeBotDecision detects wall snags and enters lateral detour maneuver", () => {
  const bot = createInitialTankState(0, 30, 0);
  bot.speed = 2.0; // pushing against obstacle
  const mem: BotAiMemory = {
    anchorX: 0,
    anchorZ: -22,
    waypointX: 0,
    waypointZ: -22,
    replanTimer: 10,
    fireCooldown: 5,
    strafeSign: 1,
  };
  for (let i = 0; i < 16; i++) {
    computeBotDecision(bot, TANK_SPECS.m74, mem, 0, -22, 0.05, () => 0.8, 0, -22, 120);
  }
  assert.ok((mem.detourTimer ?? 0) > 0, "Stuck bot should activate lateral detour steering");
  const detourDecision = computeBotDecision(bot, TANK_SPECS.m74, mem, 0, -22, 0.05, () => 0.8, 0, -22, 120);
  assert.ok(
    detourDecision.drive.backward && (detourDecision.drive.left || detourDecision.drive.right),
    "Detour phase should back out and turn around obstacle"
  );
});

test("infantry squads spawn across both teams, dodge close tanks, and telegraph RPG rockets", () => {
  const wave1Inf = getBattleInfantrySpawns(1);
  const allies = wave1Inf.filter((s) => s.team === "ally");
  const enemies = wave1Inf.filter((s) => s.team === "enemy");
  assert.ok(allies.length >= 6 && enemies.length >= 7, "Both teams should field infantry squads");
  assert.ok(enemies.some((s) => s.role === "rpg"), "Enemy squad should include anti-tank RPG specialists");

  const rpgUnit: InfantrySimState = {
    id: "inf-test-rpg",
    team: "enemy",
    role: "rpg",
    x: 0,
    y: groundHeightAt(0, -80),
    z: -80,
    vx: 0,
    vz: 0,
    yaw: Math.PI,
    hp: 100,
    maxHp: 100,
    alive: true,
    assignedZone: "B",
    fireCooldown: 0,
    telegraphTimer: 0,
    walkPhase: 0,
    strafeSign: 1,
    deadTimer: 0,
  };

  // First step initiates 0.55s flare telegraph when enemy tank is within 118m
  const s1 = stepInfantryUnit(rpgUnit, { id: "player", x: 0, z: -20, vx: 0, vz: 0 }, null, [], 0.1, () => 0.5);
  assert.ok(rpgUnit.telegraphTimer > 0.4, "RPG gunner must telegraph flare before firing");
  assert.equal(s1.fireRpg, undefined);

  // Completing telegraph launches an RPG rocket toward the tank
  let fired = undefined;
  for (let i = 0; i < 6 && !fired; i++) {
    const res = stepInfantryUnit(rpgUnit, { id: "player", x: 0, z: -20, vx: 0, vz: 0 }, null, [], 0.12, () => 0.5);
    fired = res.fireRpg;
  }
  assert.ok(fired && fired.vz > 10, "RPG gunner should launch rocket toward southern enemy tank");

  // Nearby moving tank within 9.5m causes rifleman to scatter away
  const rifle: InfantrySimState = { ...rpgUnit, id: "inf-test-rifle", role: "rifle", telegraphTimer: 0, fireCooldown: 5, x: 0, z: 0 };
  stepInfantryUnit(rifle, null, null, [{ x: 0, z: 3 }], 0.25, () => 0.5);
  assert.ok(rifle.z < 0, `Soldier close to tank should evade away from hull, got z=${rifle.z}`);
});

import { TANK_ORDER } from "./types";
import { createHelicopterState, stepHelicopterFlight } from "./helicopter";
import { createPlayerCommandoState, stepPlayerCommando } from "./infantry";

test("6-tank roster includes Z-30 SPAAG (high elevation) and T-95 stealth MBT", () => {
  assert.equal(TANK_ORDER.length, 6);
  assert.ok(TANK_ORDER.includes("z30") && TANK_ORDER.includes("t95"));
  assert.equal(TANK_SPECS.z30.isAutocannon, true);
  assert.ok(TANK_SPECS.z30.maxPitch >= 0.95, "Z-30 SPAAG must elevate above 54 degrees for anti-air");
  assert.ok(TANK_SPECS.t95.armorFactor >= 1.45, "T-95 must carry heaviest composite/ERA armor factor");
});

test("stepHelicopterFlight climbs, boosts, hovers, and enforces terrain floor clamp", () => {
  const hs = createHelicopterState(0, 26, 200, 0, 60, 16, 4);
  const startY = hs.y;
  const startZ = hs.z;
  for (let i = 0; i < 20; i++) {
    stepHelicopterFlight(hs, { moveZ: 1, strafeX: 0, turnYaw: 0, climb: 1, boost: true, hover: false }, 0.05);
  }
  assert.ok(hs.z < startZ - 10, "Forward collective should fly helicopter north (-Z)");
  assert.ok(hs.y > startY + 2, "Positive collective should climb altitude");
  assert.ok(hs.speed > 20 && hs.speed <= 36, `Boost speed should stay inside realistic envelope, got ${hs.speed}`);

  // Hover mode gently settles forward ground speed toward zero
  for (let i = 0; i < 40; i++) {
    stepHelicopterFlight(hs, { moveZ: 0, strafeX: 0, turnYaw: 0, climb: 0, boost: false, hover: true }, 0.05);
  }
  assert.ok(hs.speed < 2.5, `Hover mode should arrest forward airspeed, got ${hs.speed}`);

  // Terrain floor clamp prevents ground collision (minAlt = groundHeight + 6.0)
  hs.y = groundHeightAt(hs.x, hs.z) + 1;
  stepHelicopterFlight(hs, { moveZ: 0, strafeX: 0, turnYaw: 0, climb: -1, boost: false, hover: false }, 0.1);
  assert.ok(hs.y >= groundHeightAt(hs.x, hs.z) + 5.99, "Helicopter must stay safely above ground");
});

test("stepPlayerCommando sprints, pushes out of colliders, and stays inside arena", () => {
  const cs = createPlayerCommandoState(0, 200, 0);
  const z0 = cs.z;
  for (let i = 0; i < 20; i++) {
    stepPlayerCommando(
      cs,
      { forward: true, backward: false, left: false, right: false, sprint: true, aiming: false },
      0,
      [],
      0.05
    );
  }
  assert.ok(cs.z < z0 - 5, `Sprinting commando should advance cleanly, deltaZ=${(z0 - cs.z).toFixed(2)}`);

  // Wall collider pushout when advancing into obstacle face
  const wallZ = cs.z - 2.3;
  const wall = [
    { id: "wall-1", kind: "barrier" as const, x: 0, z: wallZ, halfW: 2, halfD: 2, height: 3, baseY: 0 },
  ];
  for (let i = 0; i < 10; i++) {
    stepPlayerCommando(
      cs,
      { forward: true, backward: false, left: false, right: false, sprint: false, aiming: false },
      0,
      wall,
      0.05
    );
  }
  assert.ok(cs.z >= wallZ + 2.0 + 0.6, `Commando must not clip inside obstacle, z=${cs.z.toFixed(2)}, wallZ=${wallZ.toFixed(2)}`);
});

import {
  createSamSiteState,
  findMissileLockTarget,
  JET_ORDER,
  JET_SPECS,
  stepAiJet,
  stepGuidedMissile,
  stepSamSite,
  type AiJetSimState,
  type GuidedMissileKinematics,
} from "./airCombat";

test("4-jet roster has distinct airframe specs and weapon loads", () => {
  assert.equal(JET_ORDER.length, 4);
  assert.deepEqual(JET_ORDER, ["a79", "f24", "s57", "j15"]);
  assert.ok(JET_SPECS.f24.boostSpeed > JET_SPECS.a79.boostSpeed, "F-24 should be faster than A-79");
  assert.ok(JET_SPECS.s57.maxMissiles > JET_SPECS.a79.maxMissiles, "S-57 should carry more BVR missiles");
  assert.ok(JET_SPECS.a79.maxBombs > JET_SPECS.f24.maxBombs, "A-79 should carry more CAS bombs");
});

test("findMissileLockTarget locks onto enemy jet inside forward cone and ignores behind targets", () => {
  const res = findMissileLockTarget(
    0, 90, 200,
    0, 0, -1,
    [
      { id: "behind", kind: "jet", label: "S-57", x: 0, y: 90, z: 320 },
      { id: "sam-ahead", kind: "sam", label: "SAM-1", x: 10, y: 12, z: -20 },
      { id: "jet-ahead", kind: "jet", label: "F-24", x: 8, y: 94, z: 30 },
    ]
  );
  assert.equal(res.target?.id, "jet-ahead", "Closer dead-ahead enemy jet should be prioritized");
  assert.ok(res.distM > 150 && res.distM < 190);
});

test("stepGuidedMissile homes onto target and veers away when decoyed by flares", () => {
  const m: GuidedMissileKinematics = {
    active: true,
    ownerTeam: "ally",
    sourceLabel: "F-24",
    targetKind: "jet",
    targetId: "enemy-jet-0",
    x: 0, y: 90, z: 100,
    vx: 0, vy: 0, vz: -64,
    speed: 64,
    maxTurnRate: 4.5,
    damage: 155,
    age: 0,
    maxLife: 8,
    decoyed: false,
    proxRadius: 12,
  };
  let hit = false;
  for (let i = 0; i < 60 && !hit; i++) {
    const r = stepGuidedMissile(m, { x: 14, y: 92, z: -30 }, 0.05);
    hit = r.hit;
  }
  assert.equal(hit, true, "Active guided missile should steer into off-axis airborne target");

  // Flare decoy causes missile to climb away and miss!
  const decoyed: GuidedMissileKinematics = {
    ...m,
    active: true,
    x: 0, y: 90, z: 100,
    vx: 0, vy: 0, vz: -64,
    age: 0,
    decoyed: true,
  };
  const yStart = decoyed.y;
  let decoyHit = false;
  for (let i = 0; i < 40; i++) {
    const r = stepGuidedMissile(decoyed, { x: 0, y: 90, z: 0 }, 0.05);
    if (r.hit) decoyHit = true;
  }
  assert.equal(decoyHit, false, "Decoyed missile must miss the target");
  assert.ok(decoyed.y > yStart + 2, "Decoyed missile should veer upward away from target");
});

test("stepAiJet dogfights toward target and banks back inside playable boundary", () => {
  const jet: AiJetSimState = {
    id: "ai-test",
    team: "enemy",
    jetId: "s57",
    code: "S-57",
    x: 0, y: 95, z: -680, // near outer edge
    yaw: 0, pitch: 0, roll: 0,
    speed: 36,
    hp: 245, maxHp: 245,
    alive: true,
    gunCooldown: 0, missileCooldown: 0, flareCooldown: 0,
    missilesLeft: 6, orbitSign: 1, altCruise: 95, respawnTimer: 0,
  };
  const zBefore = jet.z;
  stepAiJet(jet, { x: 0, y: 95, z: 0 }, 0.4);
  assert.ok(Math.abs(jet.yaw) > 0.2, "Jet near outer edge should bank sharply back inward");
  assert.ok(jet.y >= groundHeightAt(jet.x, jet.z) + 33.9);
  assert.ok(jet.z !== zBefore);
});

test("stepSamSite locks onto airborne hostile, fires after warning buildup, and shuts down when destroyed", () => {
  const sam = createSamSiteState("sam-test", "enemy", "SAM-1", 0, -200, 195);
  sam.fireCooldown = 0;
  let fired = false;
  for (let i = 0; i < 30; i++) {
    const res = stepSamSite(sam, { id: "player_jet", x: 20, y: 90, z: 0 }, 0.1);
    if (res.shouldFire) fired = true;
  }
  assert.equal(fired, true, "SAM site should fire missile after lock warning buildup");
  assert.equal(sam.missilesLeft, 7);

  // Destroyed SAM stops radar and never fires
  sam.alive = false;
  const r0 = sam.radarAngle;
  const resDead = stepSamSite(sam, { id: "player_jet", x: 20, y: 90, z: 0 }, 1.0);
  assert.equal(resDead.shouldFire, false);
  assert.equal(sam.radarAngle, r0);
});
