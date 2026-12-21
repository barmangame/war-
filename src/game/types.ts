export type GamePhase = "title" | "playing" | "paused" | "victory" | "defeat";

export type GameMode = "range" | "battle";

export type BattleSubMode = "combined" | "ground" | "air" | "tdm";

export type PlayableClass = "tank" | "infantry" | "helicopter" | "jet";

export type JetId = "a79" | "f24" | "s57" | "j15";

export type InfantryWeapon = "rifle" | "rpg";

export type AmmoType = "apfsds" | "he" | "inc";

export type CameraMode = "chase" | "gunner" | "orbit" | "barrel";

export interface AmmoSpec {
  id: AmmoType;
  code: string;
  labelFa: string;
  roleFa: string;
  key: "1" | "2" | "3";
  muzzleSpeed: number; // m/s (scaled for satisfying visible flight in range)
  gravityScale: number;
  drag: number;
  reloadTime: number; // seconds
  blastRadius: number;
  recoilImpulse: number;
  flashColor: number;
  tracerColor: number;
  hasSabotPetals: boolean;
  casingColor: number;
  heatGain: number;
  camTrauma: number;
  baseDamage: number;
  penRating: number; // relative penetration power
}

export const AMMO_SPECS: Record<AmmoType, AmmoSpec> = {
  apfsds: {
    id: "apfsds",
    code: "APFSDS",
    labelFa: "نفوذگر سابو",
    roleFa: "سرعت فراصوت · مسیر صاف",
    key: "1",
    muzzleSpeed: 108,
    gravityScale: 0.42,
    drag: 0.04,
    reloadTime: 1.25,
    blastRadius: 2.8,
    recoilImpulse: 1.0,
    flashColor: 0xffe8a8,
    tracerColor: 0xfff3b0,
    hasSabotPetals: true,
    casingColor: 0xd4a44a,
    heatGain: 0.28,
    camTrauma: 0.58,
    baseDamage: 62,
    penRating: 1.35,
  },
  he: {
    id: "he",
    code: "HE",
    labelFa: "انفجاری سنگین",
    roleFa: "موج انفجار وسیع · قوس بلند",
    key: "2",
    muzzleSpeed: 64,
    gravityScale: 1.0,
    drag: 0.08,
    reloadTime: 1.55,
    blastRadius: 7.4,
    recoilImpulse: 1.35,
    flashColor: 0xffa64d,
    tracerColor: 0xff7b29,
    hasSabotPetals: false,
    casingColor: 0xc97e38,
    heatGain: 0.36,
    camTrauma: 0.85,
    baseDamage: 74,
    penRating: 0.85,
  },
  inc: {
    id: "inc",
    code: "INC",
    labelFa: "آتش‌زا رسام",
    roleFa: "رد نورانی · انفجار حرارتی",
    key: "3",
    muzzleSpeed: 76,
    gravityScale: 0.72,
    drag: 0.06,
    reloadTime: 1.05,
    blastRadius: 5.2,
    recoilImpulse: 0.82,
    flashColor: 0xffc864,
    tracerColor: 0x62f2ff,
    hasSabotPetals: false,
    casingColor: 0xd8a862,
    heatGain: 0.44,
    camTrauma: 0.52,
    baseDamage: 48,
    penRating: 1.05,
  },
};

export const AMMO_ORDER: AmmoType[] = ["apfsds", "he", "inc"];

export type TankId = "m74" | "vanguard" | "kodiak" | "strider" | "z30" | "t95";

export interface TankSpec {
  id: TankId;
  code: string;
  labelFa: string;
  classFa: string;
  caliberLabel: string;
  massTons: number;
  maxHp: number;
  armorFactor: number; // higher = thicker armor, harder to pen / higher ricochet chance
  firepowerRating: number; // 0..100 hangar stat bar
  armorRating: number; // 0..100 hangar stat bar
  mobilityRating: number; // 0..100 hangar stat bar
  damageMult: number;
  isAutocannon?: boolean;
  maxFwd: number;
  maxBoostFwd: number;
  maxRev: number;
  accel: number;
  boostAccel: number;
  brakeDecel: number;
  coastDrag: number;
  turnRateStationary: number;
  turnRateSpeedPenalty: number;
  turretTraverseSpeed: number; // rad/s
  elevSpeed: number; // rad/s
  minPitch: number; // rad (negative = depression)
  maxPitch: number; // rad
  turretYawLimit: number | null; // null = 360° turret; radians = casemate ±limit
  reloadMult: number;
  recoilMult: number;
  muzzleSpeedMult: number;
  engineBaseFreq: number;
  cannonBoomMult: number;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  barrelLengthFromPivot: number;
}

export const TANK_SPECS: Record<TankId, TankSpec> = {
  m74: {
    id: "m74",
    code: "M-74",
    labelFa: "آهنین M-74",
    classFa: "تانک اصلی",
    caliberLabel: "120mm",
    massTons: 62,
    maxHp: 155,
    armorFactor: 1.0,
    firepowerRating: 78,
    armorRating: 76,
    mobilityRating: 70,
    damageMult: 1.0,
    maxFwd: 11.4,
    maxBoostFwd: 16.2,
    maxRev: 4.5,
    accel: 4.6,
    boostAccel: 6.5,
    brakeDecel: 8.6,
    coastDrag: 2.8,
    turnRateStationary: 0.6,
    turnRateSpeedPenalty: 0.14,
    turretTraverseSpeed: 0.62,
    elevSpeed: 0.38,
    minPitch: -0.14,
    maxPitch: 0.36,
    turretYawLimit: null,
    reloadMult: 1.0,
    recoilMult: 1.0,
    muzzleSpeedMult: 1.0,
    engineBaseFreq: 34,
    cannonBoomMult: 1.0,
    spawnX: 0,
    spawnZ: 320,
    spawnYaw: 0,
    barrelLengthFromPivot: 5.52,
  },
  vanguard: {
    id: "vanguard",
    code: "V-28",
    labelFa: "وشق V-28",
    classFa: "تانک سبک",
    caliberLabel: "76mm",
    massTons: 24,
    maxHp: 105,
    armorFactor: 0.72,
    firepowerRating: 56,
    armorRating: 44,
    mobilityRating: 96,
    damageMult: 0.72,
    maxFwd: 16.8,
    maxBoostFwd: 22.5,
    maxRev: 6.8,
    accel: 7.5,
    boostAccel: 9.8,
    brakeDecel: 11.5,
    coastDrag: 3.1,
    turnRateStationary: 0.96,
    turnRateSpeedPenalty: 0.24,
    turretTraverseSpeed: 1.02,
    elevSpeed: 0.54,
    minPitch: -0.17,
    maxPitch: 0.42,
    turretYawLimit: null,
    reloadMult: 0.58,
    recoilMult: 0.65,
    muzzleSpeedMult: 1.08,
    engineBaseFreq: 46,
    cannonBoomMult: 0.72,
    spawnX: -22,
    spawnZ: 326,
    spawnYaw: -0.08,
    barrelLengthFromPivot: 4.55,
  },
  kodiak: {
    id: "kodiak",
    code: "K-88",
    labelFa: "دژ K-88",
    classFa: "تانک سنگین",
    caliberLabel: "130mm",
    massTons: 78,
    maxHp: 215,
    armorFactor: 1.32,
    firepowerRating: 88,
    armorRating: 96,
    mobilityRating: 44,
    damageMult: 1.24,
    maxFwd: 8.4,
    maxBoostFwd: 11.6,
    maxRev: 3.2,
    accel: 3.4,
    boostAccel: 4.6,
    brakeDecel: 7.0,
    coastDrag: 2.5,
    turnRateStationary: 0.4,
    turnRateSpeedPenalty: 0.08,
    turretTraverseSpeed: 0.36,
    elevSpeed: 0.26,
    minPitch: -0.1,
    maxPitch: 0.28,
    turretYawLimit: null,
    reloadMult: 1.52,
    recoilMult: 1.42,
    muzzleSpeedMult: 0.96,
    engineBaseFreq: 26,
    cannonBoomMult: 1.24,
    spawnX: 22,
    spawnZ: 326,
    spawnYaw: 0.08,
    barrelLengthFromPivot: 5.85,
  },
  strider: {
    id: "strider",
    code: "S-152",
    labelFa: "پتک S-152",
    classFa: "تانک‌شکن",
    caliberLabel: "152mm",
    massTons: 58,
    maxHp: 135,
    armorFactor: 1.12,
    firepowerRating: 98,
    armorRating: 68,
    mobilityRating: 58,
    damageMult: 1.62,
    maxFwd: 10.0,
    maxBoostFwd: 13.8,
    maxRev: 3.8,
    accel: 4.0,
    boostAccel: 5.4,
    brakeDecel: 7.8,
    coastDrag: 2.6,
    turnRateStationary: 0.48,
    turnRateSpeedPenalty: 0.1,
    turretTraverseSpeed: 0.42,
    elevSpeed: 0.28,
    minPitch: -0.09,
    maxPitch: 0.32,
    turretYawLimit: 0.32, // ±18° casemate traverse arc!
    reloadMult: 1.9,
    recoilMult: 1.82,
    muzzleSpeedMult: 0.88,
    engineBaseFreq: 30,
    cannonBoomMult: 1.45,
    spawnX: 44,
    spawnZ: 332,
    spawnYaw: 0.14,
    barrelLengthFromPivot: 4.45,
  },
  z30: {
    id: "z30",
    code: "Z-30",
    labelFa: "رعد Z-30",
    classFa: "ضدهوایی رگباری",
    caliberLabel: "2×30mm",
    massTons: 32,
    maxHp: 128,
    armorFactor: 0.82,
    firepowerRating: 82,
    armorRating: 56,
    mobilityRating: 88,
    damageMult: 0.34,
    isAutocannon: true,
    maxFwd: 14.5,
    maxBoostFwd: 19.8,
    maxRev: 5.8,
    accel: 6.4,
    boostAccel: 8.6,
    brakeDecel: 10.4,
    coastDrag: 3.0,
    turnRateStationary: 0.84,
    turnRateSpeedPenalty: 0.2,
    turretTraverseSpeed: 1.55,
    elevSpeed: 0.92,
    minPitch: -0.14,
    maxPitch: 1.05, // +60° high anti-air & mountain elevation!
    turretYawLimit: null,
    reloadMult: 0.15, // rapid 30mm twin autocannon bursts!
    recoilMult: 0.26,
    muzzleSpeedMult: 1.18,
    engineBaseFreq: 42,
    cannonBoomMult: 0.48,
    spawnX: -44,
    spawnZ: 332,
    spawnYaw: -0.14,
    barrelLengthFromPivot: 3.85,
  },
  t95: {
    id: "t95",
    code: "T-95",
    labelFa: "شهاب T-95",
    classFa: "ابر‌تانک مدرن",
    caliberLabel: "140mm",
    massTons: 68,
    maxHp: 245,
    armorFactor: 1.48,
    firepowerRating: 95,
    armorRating: 98,
    mobilityRating: 66,
    damageMult: 1.38,
    maxFwd: 10.6,
    maxBoostFwd: 15.0,
    maxRev: 4.4,
    accel: 4.4,
    boostAccel: 6.0,
    brakeDecel: 8.4,
    coastDrag: 2.7,
    turnRateStationary: 0.56,
    turnRateSpeedPenalty: 0.12,
    turretTraverseSpeed: 0.68,
    elevSpeed: 0.42,
    minPitch: -0.13,
    maxPitch: 0.34,
    turretYawLimit: null,
    reloadMult: 1.24,
    recoilMult: 1.22,
    muzzleSpeedMult: 1.14,
    engineBaseFreq: 29,
    cannonBoomMult: 1.3,
    spawnX: 66,
    spawnZ: 338,
    spawnYaw: 0.18,
    barrelLengthFromPivot: 5.95,
  },
};

export const TANK_ORDER: TankId[] = ["m74", "vanguard", "kodiak", "strider", "z30", "t95"];

export interface WorldBoxCollider {
  id: string;
  kind:
    | "bunker"
    | "barrier"
    | "shelter"
    | "tower"
    | "building"
    | "fueltank"
    | "crate"
    | "barrel"
    | "target"
    | "rock"
    | "tank"
    | "enemy"
    | "infantry";
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  baseY: number;
  destructible?: boolean;
  reactiveTarget?: boolean;
}

export interface HitFeedbackBanner {
  id: number;
  kind: "steel" | "prop" | "ricochet" | "kill" | "damage" | "air" | "capture" | "tactical" | "combo";
  labelFa: string;
  subLabel: string;
}

export interface KillFeedEntry {
  id: number;
  text: string;
  team: "ally" | "enemy" | "air" | "combo";
}

export type ZoneOwner = "neutral" | "ally" | "enemy";

export interface CaptureZoneSnapshot {
  id: "A" | "B" | "C";
  labelFa?: string;
  owner: ZoneOwner;
  progress: number; // -1 (enemy) .. 0 (neutral) .. +1 (ally)
  contested: boolean;
}

export type AircraftMode = "none" | "ai_strike" | "pilot" | "heli_pilot";

export const ARTILLERY_COST_SP = 150;
export const AIR_STRIKE_COST_SP = 220;
export const PILOT_HELI_COST_SP = 280;
export const PILOT_PLANE_COST_SP = 320;

export interface SamSiteSnapshot {
  id: string;
  team: "ally" | "enemy";
  code: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  battleSubMode: BattleSubMode;
  playerClass: PlayableClass;
  jetId: JetId;
  tankId: TankId;
  fleetHp: Record<TankId, number>;
  activeHp: number;
  activeMaxHp: number;
  enemiesAlive: number;
  enemiesTotal: number;
  alliesAlive: number;
  infantryAlliesAlive: number;
  infantryEnemiesAlive: number;
  enemyJetsAlive: number;
  allyJetsAlive: number;
  enemySamsAlive: number;
  allySamsAlive: number;
  kills: number;
  comboCount: number;
  comboTimer: number;
  scoreSp: number; // War Thunder Spawn Points earned for aircraft & artillery!
  allyTickets: number; // 0..1000
  enemyTickets: number; // 0..1000
  tdmAllyKills: number;
  tdmEnemyKills: number;
  tdmTargetKills: number;
  z30MissilesLeft: number;
  z30MaxMissiles: number;
  z30MissileCd: number;
  z30ReloadTimer: number;
  captureZones: CaptureZoneSnapshot[];
  samSites: SamSiteSnapshot[];
  aircraftMode: AircraftMode;
  aircraftTimeLeft: number; // seconds left when piloting or AI run active
  aircraftHp: number;
  aircraftMaxHp: number;
  aircraftBombsLeft: number;
  aircraftMissilesLeft: number;
  aircraftMaxMissiles: number;
  aircraftFlaresLeft: number;
  aircraftFlareCd: number;
  aircraftLockState: "none" | "locking" | "locked";
  aircraftLockProgress: number; // 0..1
  aircraftLockTargetLabel: string;
  aircraftLockTargetDistM: number;
  missileIncomingWarning: boolean;
  missileIncomingCount: number;
  aircraftSpeedKmh: number;
  aircraftAltM: number;
  aircraftAirbrake: boolean;
  heliRocketsLeft: number;
  heliMissilesLeft: number;
  heliSpeedKmh: number;
  heliAltM: number;
  heliHover: boolean;
  infantryWeapon: InfantryWeapon;
  infantryRpgAmmo: number;
  infantryGrenadeCd: number;
  thermalEnabled: boolean;
  killFeed: KillFeedEntry[];
  wave: number;
  maxWaves: number;
  damageFlash: number; // 0..1 incoming hit vignette
  lastAttackerLabel: string;
  threatAngleDeg: number | null; // relative degrees from player nose (0 = ahead, 180 = behind)
  speedKmh: number;
  headingDeg: number;
  turretRelDeg: number;
  barrelPitchDeg: number;
  turretYawLimitDeg: number | null;
  rangeMeters: number;
  ammo: AmmoType;
  reloadProgress: number; // 0..1 (1 = ready)
  shotsFired: number;
  hitsCount: number;
  cameraMode: CameraMode;
  gunnerZoom: number; // 1 or 2 (War Thunder sniper zoom levels)
  shellCamEnabled: boolean;
  slowMoEnabled: boolean;
  muted: boolean;
  dockOpen: boolean;
  classSwitcherOpen: boolean;
  barrelHeat: number; // 0..1
  mgHeat: number; // 0..1
  smokeCooldown: number;
  smokeMaxCooldown: number;
  smokeActive: boolean;
  repairCooldown: number;
  repairMaxCooldown: number;
  repairProgress: number; // 0 = idle, >0..1 = active repair progress
  artilleryCooldown: number;
  artilleryMaxCooldown: number;
  inShellCam: boolean;
  lastImpactType: "none" | "ground" | "steel" | "prop";
  hitBanner: HitFeedbackBanner | null;
}
