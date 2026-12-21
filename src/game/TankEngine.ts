import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  buildJetModel,
  createAircraftState,
  predictBombImpact,
  stepPilotAircraft,
  type AircraftFlightState,
  type AircraftRig,
} from "./aircraft";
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
  type LockCandidate,
  type SamSiteSimState,
} from "./airCombat";
import { TankAudioEngine } from "./audio";
import { buildSamSiteModel, type SamSiteRig } from "./samSiteModel";
import {
  computeBotDecision,
  getWaveSpawns,
  MAX_WAVES,
  resolveArmorHit,
  stepCaptureZones,
  type BotAiMemory,
} from "./combat";
import { createEffectsSystem, type ActiveProjectile } from "./effects";
import {
  applyFireRecoil,
  createInitialTankState,
  damp,
  predictBallisticImpact,
  solveBallisticPitch,
  stepProjectileBallistics,
  stepTankKinematics,
  stepTurretAim,
  wrapAngle,
  type TankKinematicsState,
} from "./physics";
import {
  buildHelicopterModel,
  createHelicopterState,
  stepHelicopterFlight,
  type HelicopterFlightState,
  type HelicopterRig,
} from "./helicopter";
import {
  buildInfantryCollider,
  buildPlayerCommandoRig,
  createPlayerCommandoState,
  createSharedInfantryAssets,
  getBattleInfantrySpawns,
  stepInfantryUnit,
  stepPlayerCommando,
  type InfantryRigHandle,
  type InfantrySimState,
  type PlayerCommandoRig,
  type PlayerCommandoState,
  type RpgRocketState,
  type SharedInfantryAssets,
} from "./infantry";
import { buildTankById } from "./tankVariants";
import type { TankModelRig } from "./tankModel";
import {
  CAPTURE_ZONES,
  driveSurfaceHeightAt,
  groundHeightAt,
  groundNormalAt,
  PLAYABLE_RADIUS,
} from "./terrainMath";
import { createProceduralTextures } from "./textures";
import {
  AIR_STRIKE_COST_SP,
  AMMO_ORDER,
  AMMO_SPECS,
  ARTILLERY_COST_SP,
  PILOT_HELI_COST_SP,
  PILOT_PLANE_COST_SP,
  TANK_ORDER,
  TANK_SPECS,
  type AircraftMode,
  type AmmoSpec,
  type AmmoType,
  type BattleSubMode,
  type CameraMode,
  type CaptureZoneSnapshot,
  type GameMode,
  type GamePhase,
  type HitFeedbackBanner,
  type HudSnapshot,
  type InfantryWeapon,
  type JetId,
  type KillFeedEntry,
  type PlayableClass,
  type SamSiteSnapshot,
  type TankId,
  type TankSpec,
  type WorldBoxCollider,
} from "./types";
import { buildWorldMap } from "./worldMap";

export interface EnemyScreenMarker {
  x: number;
  y: number;
  distM: number;
  hpRatio: number;
  code: string;
  visible: boolean;
  isAlly: boolean;
}

export interface MinimapSnapshot {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  playerTurretYaw: number;
  allies: Array<{ x: number; z: number; alive: boolean }>;
  enemies: Array<{ x: number; z: number; alive: boolean }>;
  infantryAllies: Array<{ x: number; z: number; alive: boolean }>;
  infantryEnemies: Array<{ x: number; z: number; alive: boolean }>;
  allyJets: Array<{ x: number; z: number; yaw: number; alive: boolean }>;
  enemyJets: Array<{ x: number; z: number; yaw: number; alive: boolean }>;
  sams: Array<{ x: number; z: number; team: "ally" | "enemy"; alive: boolean }>;
  aircraft: { active: boolean; x: number; z: number; yaw: number };
  zones: CaptureZoneSnapshot[];
}

export interface TankEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onReticleUpdate: (
    aimX: number,
    aimY: number,
    barrelX: number,
    barrelY: number,
    visible: boolean,
    aligned: boolean
  ) => void;
  onEnemyMarkersUpdate?: (markers: EnemyScreenMarker[]) => void;
  onMinimapUpdate?: (snap: MinimapSnapshot) => void;
  onMusicError?: (msg: string) => void;
}

const CAMERA_MODES: CameraMode[] = ["chase", "gunner", "orbit", "barrel"];

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function detectMobileDevice(): boolean {
  try {
    if (typeof window === "undefined") return false;
    const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    const ua = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
    return coarse || ua;
  } catch {
    return false;
  }
}

const MAX_ENEMY_MARKERS = 18;

interface FallingBomb {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  owner: "player" | "ai";
}

interface TankFleetUnit {
  id: TankId;
  spec: TankSpec;
  rig: TankModelRig;
  allyBeaconGroup: THREE.Group;
  state: TankKinematicsState;
  mem: BotAiMemory;
  hp: number;
  alive: boolean;
  smokeTimer: number;
  barrelHeat: number;
  reloadTimer: number;
  antennaPitch: number;
  antennaPitchVel: number;
  antennaRoll: number;
  antennaRollVel: number;
  prevSpeed: number;
  lastTrackX: number;
  lastTrackZ: number;
  collider: WorldBoxCollider;
}

interface EnemyBotUnit {
  id: string;
  tankId: TankId;
  spec: TankSpec;
  rig: TankModelRig;
  beaconGroup: THREE.Group;
  state: TankKinematicsState;
  mem: BotAiMemory;
  hp: number;
  maxHp: number;
  alive: boolean;
  isCommander: boolean;
  smokeTimer: number;
  barrelHeat: number;
  reloadTimer: number;
  collider: WorldBoxCollider;
}

interface InfantryUnit {
  state: InfantrySimState;
  rig: InfantryRigHandle;
  collider: WorldBoxCollider;
}

interface EnemyArtilleryDrop {
  delay: number;
  x: number;
  z: number;
  whistled: boolean;
  ring: THREE.Mesh;
}

export class TankEngine {
  private container: HTMLElement;
  private callbacks: TankEngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private isMobileDevice: boolean;
  private audio = new TankAudioEngine();
  private textures: ReturnType<typeof createProceduralTextures>;
  private world: ReturnType<typeof buildWorldMap>;
  private fleet: Record<TankId, TankFleetUnit>;
  private activeTankId: TankId = "m74";
  private effects: ReturnType<typeof createEffectsSystem>;
  private sunLight: THREE.DirectionalLight;

  // Game state & active playable class
  private phase: GamePhase = "title";
  private mode: GameMode = "range";
  private battleSubMode: BattleSubMode = "combined";
  private selectedClass: PlayableClass = "tank";
  private selectedJetId: JetId = "a79";
  private classSwitcherOpen = false;
  private wave = 1;
  private kills = 0;
  private enemiesTotalInWave = 0;
  private damageFlash = 0;
  private lastAttackerLabel = "";
  private threatAngleDeg: number | null = null;
  private threatTimer = 0;
  private autoSwitchTimer = 0;
  private airRespawnTimer = 0;
  private scoreSp = 100;
  private allyTickets = 1000;
  private enemyTickets = 1000;
  private tdmAllyKills = 0;
  private tdmEnemyKills = 0;
  private readonly tdmTargetKills = 25;
  private ticketDrainAccum = 0;
  private captureZones: CaptureZoneSnapshot[] = CAPTURE_ZONES.map((z) => ({
    id: z.id,
    labelFa: z.labelFa,
    owner: "neutral",
    progress: 0,
    contested: false,
  }));
  private enemies: EnemyBotUnit[] = [];
  private enemySeq = 0;
  private enemyBeaconGeo: THREE.OctahedronGeometry;
  private enemyBeaconMat: THREE.MeshBasicMaterial;
  private commanderBeaconMat: THREE.MeshBasicMaterial;
  private enemyStemGeo: THREE.CylinderGeometry;
  private enemyStemMat: THREE.MeshBasicMaterial;
  private allyBeaconMat: THREE.MeshBasicMaterial;
  private allyStemMat: THREE.MeshBasicMaterial;
  private enemyMarkersBuf: EnemyScreenMarker[] = Array.from({ length: MAX_ENEMY_MARKERS }, () => ({
    x: 0,
    y: 0,
    distM: 0,
    hpRatio: 1,
    code: "",
    visible: false,
    isAlly: false,
  }));

  // 3D Infantry Squads, Playable Commando & Ordnance
  private infantryAssets: SharedInfantryAssets;
  private infantryUnits: InfantryUnit[] = [];
  private rpgRockets: RpgRocketState[] = [];
  private infantrySeq = 0;
  private commandoRig: PlayerCommandoRig;
  private commandoState: PlayerCommandoState = createPlayerCommandoState(0, 314, 0);
  private commandoAimYaw = 0;
  private commandoAimPitch = 0;
  private commandoAds = false;
  private commandoDeadTimer = 0;
  private commandoRpgReloadTimer = 0;
  private commandoGrenades: Array<{
    mesh: THREE.Mesh;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    age: number;
  }> = [];
  private grenadeGeo: THREE.SphereGeometry;
  private grenadeMat: THREE.MeshStandardMaterial;

  // Excitement Systems: Kill Combos, Kill Feed, Incoming Artillery & Thermal Sight
  private comboCount = 0;
  private comboTimer = 0;
  private killFeed: KillFeedEntry[] = [];
  private killFeedSeq = 0;
  private thermalEnabled = false;
  private aircraftAirbrake = false;
  private allySupportTimer = 16;
  private enemyArtyTimer = 22;
  private enemyArtilleryDrops: EnemyArtilleryDrop[] = [];
  private enemyArtyRingGeo: THREE.RingGeometry;
  private enemyArtyRingMat: THREE.MeshBasicMaterial;

  // War Thunder CAS Aircraft, 4-Jet Roster, AI Dogfighters, SAM Sites & H-52 Helicopter
  private aircraftMode: AircraftMode = "none";
  private jetRigs!: Record<JetId, AircraftRig>;
  private aircraftRig: AircraftRig;
  private aircraftState: AircraftFlightState | null = null;
  private helicopterRig: HelicopterRig;
  private helicopterState: HelicopterFlightState | null = null;
  private heliHp = 190;
  private heliMaxHp = 190;
  private heliHoverToggle = false;
  private heliRearmTimer = 0;
  private jetRearmTimer = 0;
  private aiJets: Array<{ state: AiJetSimState; rig: AircraftRig }> = [];
  private samSites: Array<{
    state: SamSiteSimState;
    rig: SamSiteRig;
    smokeTimer: number;
    collider: WorldBoxCollider;
  }> = [];
  private guidedMissiles: Array<{
    state: GuidedMissileKinematics;
    mesh: THREE.Group;
    trailTimer: number;
  }> = [];
  private flares: Array<{
    mesh: THREE.Mesh;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    age: number;
  }> = [];
  private lockProgress = 0;
  private lockState: "none" | "locking" | "locked" = "none";
  private lockTarget: LockCandidate | null = null;
  private lockDistM = 0;
  private missileIncomingCount = 0;
  private guidedMissileBodyGeo: THREE.CylinderGeometry;
  private guidedMissileFinGeo: THREE.BoxGeometry;
  private allyMissileMat: THREE.MeshStandardMaterial;
  private enemyMissileMat: THREE.MeshStandardMaterial;
  private flareGeo: THREE.SphereGeometry;
  private flareMat: THREE.MeshBasicMaterial;
  private heliOrdnance: Array<{
    kind: "hydra" | "hellfire" | "commando_rpg";
    mesh: THREE.Group;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    age: number;
    trailTimer: number;
    targetId?: string;
  }> = [];
  private z30BarrelSide = 1;
  private readonly z30MaxMissiles = 6;
  private z30MissilesLeft = 6;
  private z30MissileCd = 0;
  private z30ReloadTimer = 0;
  private rmbZoomHeld = false;
  private rmbDownX = 0;
  private rmbDownY = 0;
  private bombRingGeo: THREE.RingGeometry;
  private bombRingMat: THREE.MeshBasicMaterial;
  private bombTargetRing: THREE.Mesh;
  private fallingBombGeo: THREE.CylinderGeometry;
  private fallingBombMat: THREE.MeshStandardMaterial;
  private fallingBombs: FallingBomb[] = [];
  private minimapSnap: MinimapSnapshot = {
    playerX: 0,
    playerZ: 0,
    playerYaw: 0,
    playerTurretYaw: 0,
    allies: Array.from({ length: TANK_ORDER.length }, () => ({ x: 0, z: 0, alive: true })),
    enemies: [],
    infantryAllies: [],
    infantryEnemies: [],
    allyJets: [],
    enemyJets: [],
    sams: [],
    aircraft: { active: false, x: 0, z: 0, yaw: 0 },
    zones: this.captureZones,
  };

  private ammo: AmmoType = "apfsds";
  private shotsFired = 0;
  private hitsCount = 0;
  private cameraMode: CameraMode = "chase";
  private gunnerZoom = 1; // 1 = standard 36°, 2 = high-mag 18°
  private shellCamEnabled = false;
  private slowMoEnabled = false;
  private dockOpen = false;
  private lastImpactType: "none" | "ground" | "steel" | "prop" = "none";
  private hitBanner: HitFeedbackBanner | null = null;
  private hitBannerTimer = 0;
  private hitBannerSeq = 0;

  // War Thunder Tactical Abilities: Coaxial MG [Q], Smoke Screen [X], Field Repair [E], Artillery [4]
  private mgHeldFromUi = false;
  private mgCooldown = 0;
  private mgHeat = 0;
  private mgOverheated = false;
  private smokeCooldown = 0;
  private readonly smokeMaxCooldown = 18;
  private smokeActiveTimer = 0;
  private repairCooldown = 0;
  private readonly repairMaxCooldown = 20;
  private repairActiveTimer = 0;
  private readonly repairDuration = 3.0;
  private artilleryCooldown = 0;
  private readonly artilleryMaxCooldown = 18;
  private pendingArtillery: Array<{ delay: number; x: number; z: number; whistled: boolean }> = [];

  // Simulation feel
  private trauma = 0;
  private hitstopTimer = 0;
  private exhaustAccum = 0;
  private trackMarkDist = 0;
  private effectiveSpecCache = new Map<string, AmmoSpec>();
  private _activeCollidersBuf: WorldBoxCollider[] = [];
  private _projCollidersBuf: WorldBoxCollider[] = [];
  private _botCollidersBuf: WorldBoxCollider[] = [];
  private _zoneAlliesBuf: Array<{ x: number; z: number }> = [];
  private _zoneEnemiesBuf: Array<{ x: number; z: number }> = [];

  private get activeUnit(): TankFleetUnit {
    return this.fleet[this.activeTankId];
  }
  private get tankState(): TankKinematicsState {
    return this.activeUnit.state;
  }
  private get tankRig(): TankModelRig {
    return this.activeUnit.rig;
  }
  private get tankSpec(): TankSpec {
    return this.activeUnit.spec;
  }
  private getEffectiveAmmoSpec(ammo: AmmoType = this.ammo, spec: TankSpec = this.tankSpec): AmmoSpec {
    const key = `${spec.id}:${ammo}`;
    let cached = this.effectiveSpecCache.get(key);
    if (!cached) {
      const base = AMMO_SPECS[ammo];
      cached = {
        ...base,
        muzzleSpeed: base.muzzleSpeed * spec.muzzleSpeedMult,
        reloadTime: base.reloadTime * spec.reloadMult,
        recoilImpulse: base.recoilImpulse * spec.recoilMult,
      };
      this.effectiveSpecCache.set(key, cached);
    }
    return cached;
  }

  // Aiming & camera orbit
  private pointerNdc = new THREE.Vector2(0, 0.04);
  private aimWorldPoint = new THREE.Vector3(0, 1.8, -28);
  private chaseYawOffset = 0;
  private chasePitchOffset = 0;
  private orbitYaw = 0.52;
  private orbitPitch = 0.24;
  private isDraggingOrbit = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private touchAimPointerId: number | null = null;
  private lastTouchAimX = 0;
  private lastTouchAimY = 0;
  private lastCanvasTapMs = 0;
  private lastCanvasTapX = 0;
  private lastCanvasTapY = 0;
  private forceLandscape = false;
  private smoothedCamPos = new THREE.Vector3(12, 6, 36);
  private smoothedCamLook = new THREE.Vector3(0, 1.8, 22);
  private camInit = false;

  // Shell follow cam state
  private shellCamActive = false;
  private shellCamHoldAfterHit = 0;
  private lastImpactPos = new THREE.Vector3();

  // Input state (continuous held vs edge-triggered)
  private keysHeld = new Set<string>();
  private fireBuffered = 0;
  private pointerDown = false;

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private elapsed = 0;
  private hudThrottle = 0;
  private minimapThrottle = 0;
  private viewWidth = 1280;
  private viewHeight = 720;
  private targetMaxDpr = 1.5;
  private currentDpr = 1;
  private avgFrameMs = 16.6;
  private dprCheckTimer = 0;
  private resizeObserver: ResizeObserver;

  // Pre-allocated scratch math helpers (zero GC in loop)
  private _raycaster = new THREE.Raycaster();
  private _v1 = new THREE.Vector3();
  private _v2 = new THREE.Vector3();
  private _v3 = new THREE.Vector3();
  private _normal = { x: 0, y: 1, z: 0 };
  private _groundUp = new THREE.Vector3(0, 1, 0);
  private _forward = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _quatYaw = new THREE.Quaternion();
  private _quatTilt = new THREE.Quaternion();
  private _bodyWorldQuat = new THREE.Quaternion();
  private _invBodyWorldQuat = new THREE.Quaternion();
  private _pivotPos = new THREE.Vector3();
  private _desiredDir = new THREE.Vector3();
  private _localDir = new THREE.Vector3();
  private _projTmp = new THREE.Vector3();
  private _barrelHitPoint = new THREE.Vector3();

  constructor(container: HTMLElement, callbacks: TankEngineCallbacks, autostart = false) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.isMobileDevice = detectMobileDevice();

    // Renderer configured for studio PBR + mobile/software-WebGL performance
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isMobileDevice,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.68;
    const rawDpr = window.devicePixelRatio || 1;
    const maxDprCap = this.isMobileDevice ? (Math.min(window.innerWidth, window.innerHeight) < 600 ? 1.0 : 1.25) : 1.5;
    this.targetMaxDpr = this.isSoftwareGl ? 1 : Math.min(rawDpr, maxDprCap);
    this.currentDpr = this.targetMaxDpr;
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && !this.isMobileDevice;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    container.appendChild(this.renderer.domElement);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.viewWidth = w;
    this.viewHeight = h;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.25, 2400);
    this.renderer.setSize(w, h, false);

    // Studio PBR environment reflection via RoomEnvironment + PMREMGenerator (all devices!)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    // Warm/Cool 3-point outdoor golden-hour lighting rig (1 shadow caster!)
    const hemi = new THREE.HemisphereLight(0x6c9bd1, 0x6e4324, 0.72);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffb86c, 2.55);
    this.sunLight.position.set(-42, 26, 24);
    this.sunLight.castShadow = !this.isSoftwareGl && !this.isMobileDevice;
    this.sunLight.shadow.mapSize.width = this.isMobileDevice ? 512 : 1024;
    this.sunLight.shadow.mapSize.height = this.isMobileDevice ? 512 : 1024;
    const d = 48;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 120;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Cool rim backlight separating tank turret silhouette from golden haze
    const rimLight = new THREE.DirectionalLight(0x6699d6, 0.85);
    rimLight.position.set(38, 16, -34);
    this.scene.add(rimLight);

    // Procedural PBR textures, proving-ground map, 4-vehicle live fleet, and pooled VFX
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildWorldMap(this.scene, this.textures, this.isSoftwareGl);

    // Shared enemy (crimson), commander (gold), & ally (emerald) beacon geometries/materials
    this.enemyBeaconGeo = new THREE.OctahedronGeometry(0.46, 0);
    this.enemyBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });
    this.commanderBeaconMat = new THREE.MeshBasicMaterial({ color: 0xffb838 });
    this.enemyStemGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.35, 6);
    this.enemyStemMat = new THREE.MeshBasicMaterial({ color: 0xff6247 });
    this.allyBeaconMat = new THREE.MeshBasicMaterial({ color: 0x45e68b });
    this.allyStemMat = new THREE.MeshBasicMaterial({ color: 0x65f0a2 });

    this.infantryAssets = createSharedInfantryAssets();
    this.enemyArtyRingGeo = new THREE.RingGeometry(4.6, 6.2, 28).rotateX(-Math.PI / 2);
    this.enemyArtyRingMat = new THREE.MeshBasicMaterial({
      color: 0xff3b2f,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    // Build all 4 distinct Fighter Jet rigs (A-79, F-24, S-57, J-15), H-52 Helicopter & Commando
    this.jetRigs = {} as Record<JetId, AircraftRig>;
    for (const jid of JET_ORDER) {
      const jr = buildJetModel(jid, this.textures);
      jr.root.visible = false;
      this.scene.add(jr.root);
      this.jetRigs[jid] = jr;
    }
    this.aircraftRig = this.jetRigs[this.selectedJetId];

    this.guidedMissileBodyGeo = new THREE.CylinderGeometry(0.14, 0.16, 2.35, 8).rotateX(Math.PI / 2);
    this.guidedMissileFinGeo = new THREE.BoxGeometry(0.68, 0.08, 0.42);
    this.allyMissileMat = new THREE.MeshStandardMaterial({ color: 0xf4f4ec, emissive: 0x3b2a10, emissiveIntensity: 0.4, roughness: 0.3, metalness: 0.45 });
    this.enemyMissileMat = new THREE.MeshStandardMaterial({ color: 0xff5438, emissive: 0x8f1a0a, emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.4 });
    this.flareGeo = new THREE.SphereGeometry(0.45, 6, 6);
    this.flareMat = new THREE.MeshBasicMaterial({ color: 0xffefad });

    this.helicopterRig = buildHelicopterModel(this.textures);
    this.helicopterRig.root.visible = false;
    this.scene.add(this.helicopterRig.root);

    this.commandoRig = buildPlayerCommandoRig();
    this.commandoRig.root.visible = false;
    this.scene.add(this.commandoRig.root);

    this.grenadeGeo = new THREE.SphereGeometry(0.16, 8, 8);
    this.grenadeMat = new THREE.MeshStandardMaterial({ color: 0x3b4d2b, roughness: 0.5, metalness: 0.5 });

    this.bombRingGeo = new THREE.RingGeometry(5.5, 7.5, 32).rotateX(-Math.PI / 2);
    this.bombRingMat = new THREE.MeshBasicMaterial({
      color: 0xffcf59,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.bombTargetRing = new THREE.Mesh(this.bombRingGeo, this.bombRingMat);
    this.bombTargetRing.visible = false;
    this.scene.add(this.bombTargetRing);

    this.fallingBombGeo = new THREE.CylinderGeometry(0.24, 0.28, 1.9, 8).rotateX(Math.PI / 2);
    this.fallingBombMat = new THREE.MeshStandardMaterial({
      color: 0x363d2d,
      roughness: 0.45,
      metalness: 0.7,
    });

    const zoneDefaults: Record<TankId, "A" | "B" | "C"> = {
      vanguard: "A",
      m74: "B",
      kodiak: "B",
      strider: "C",
      z30: "A",
      t95: "C",
    };

    const fleetMap = {} as Record<TankId, TankFleetUnit>;
    for (const id of TANK_ORDER) {
      const spec = TANK_SPECS[id];
      const rig = buildTankById(id, this.textures);
      this.scene.add(rig.root);

      const allyBeaconGroup = new THREE.Group();
      const stem = new THREE.Mesh(this.enemyStemGeo, this.allyStemMat);
      stem.position.y = 0.7;
      const diamond = new THREE.Mesh(this.enemyBeaconGeo, this.allyBeaconMat);
      diamond.position.y = 1.65;
      allyBeaconGroup.add(stem, diamond);
      allyBeaconGroup.visible = false;
      this.scene.add(allyBeaconGroup);

      const st = createInitialTankState(spec.spawnX, spec.spawnZ, spec.spawnYaw);
      fleetMap[id] = {
        id,
        spec,
        rig,
        allyBeaconGroup,
        state: st,
        mem: {
          anchorX: spec.spawnX,
          anchorZ: spec.spawnZ,
          waypointX: spec.spawnX,
          waypointZ: spec.spawnZ,
          replanTimer: 0.8 + Math.random() * 1.4,
          fireCooldown: 1.5 + Math.random() * 1.5,
          strafeSign: id === "vanguard" ? -1 : 1,
          assignedZone: zoneDefaults[id],
        },
        hp: spec.maxHp,
        alive: true,
        smokeTimer: 0,
        barrelHeat: 0,
        reloadTimer: 0,
        antennaPitch: 0,
        antennaPitchVel: 0,
        antennaRoll: 0,
        antennaRollVel: 0,
        prevSpeed: 0,
        lastTrackX: spec.spawnX,
        lastTrackZ: spec.spawnZ,
        collider: {
          id: `tank-${id}`,
          kind: "tank",
          x: spec.spawnX,
          z: spec.spawnZ,
          halfW: id === "kodiak" ? 2.1 : id === "vanguard" ? 1.65 : 1.9,
          halfD: id === "kodiak" ? 3.5 : id === "vanguard" ? 2.85 : 3.25,
          height: id === "vanguard" ? 2.2 : 2.9,
          baseY: groundHeightAt(spec.spawnX, spec.spawnZ),
        },
      };
    }
    this.fleet = fleetMap;
    this.effects = createEffectsSystem(this.scene, this.textures, this.isSoftwareGl);

    for (const id of TANK_ORDER) {
      this.syncUnitTransform(this.fleet[id], id === this.activeTankId);
    }
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    if (autostart) {
      this.startGame("range");
    } else {
      this.setPhase("title");
    }

    // Bind events
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Initial HUD emit & kick off loop
    this.emitHud();
    this.lastTimestamp = performance.now();
    this.tick();
  }

  private clearProjectiles(): void {
    const projs = this.effects.activeProjectiles;
    for (let i = 0; i < projs.length; i++) {
      projs[i].active = false;
    }
  }

  private clearEnemies(): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const bot = this.enemies[i];
      this.scene.remove(bot.rig.root);
      this.scene.remove(bot.beaconGroup);
      bot.rig.dispose();
    }
    this.enemies.length = 0;
    this.enemiesTotalInWave = 0;
  }

  private clearInfantry(): void {
    for (let i = 0; i < this.infantryUnits.length; i++) {
      this.scene.remove(this.infantryUnits[i].rig.root);
    }
    this.infantryUnits.length = 0;
    for (let i = 0; i < this.rpgRockets.length; i++) {
      this.scene.remove(this.rpgRockets[i].mesh);
    }
    this.rpgRockets.length = 0;
  }

  private clearEnemyArtillery(): void {
    for (let i = 0; i < this.enemyArtilleryDrops.length; i++) {
      this.scene.remove(this.enemyArtilleryDrops[i].ring);
    }
    this.enemyArtilleryDrops.length = 0;
  }

  private spawnBattleInfantry(waveNum: number): void {
    this.clearInfantry();
    const specs = getBattleInfantrySpawns(waveNum);
    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const y = driveSurfaceHeightAt(sp.x, sp.z);
      const state: InfantrySimState = {
        id: `infantry-${++this.infantrySeq}`,
        team: sp.team,
        role: sp.role,
        x: sp.x,
        y,
        z: sp.z,
        yaw: sp.team === "ally" ? 0 : Math.PI,
        vx: 0,
        vz: 0,
        hp: sp.role === "rpg" ? 38 : 30,
        maxHp: sp.role === "rpg" ? 38 : 30,
        alive: true,
        fireCooldown: 0.9 + Math.random() * 1.4,
        telegraphTimer: 0,
        assignedZone: sp.assignedZone,
        strafeSign: i % 2 === 0 ? 1 : -1,
        walkPhase: Math.random() * Math.PI * 2,
        deadTimer: 0,
      };
      const rig = this.infantryAssets.createRig(sp.team, sp.role);
      rig.syncPose(state, this.elapsed);
      this.scene.add(rig.root);
      this.infantryUnits.push({
        state,
        rig,
        collider: buildInfantryCollider(state),
      });
    }
  }

  private pushKillFeed(text: string, team: KillFeedEntry["team"]): void {
    this.killFeed = [{ id: ++this.killFeedSeq, text, team }, ...this.killFeed].slice(0, 4);
  }

  private registerPlayerKill(bonusText?: string): void {
    this.comboCount += 1;
    this.comboTimer = 9.0;
    if (this.comboCount >= 2) {
      const bonusSp = this.comboCount * 40;
      this.scoreSp += bonusSp;
      this.audio.playComboSting(this.comboCount);
      const comboName =
        this.comboCount === 2
          ? "کشتار دوگانه"
          : this.comboCount === 3
            ? "کشتار سه‌گانه"
            : `زنجیره شکار ×${this.comboCount}`;
      this.pushKillFeed(`${comboName}! (+${bonusSp} SP)`, "combo");
      this.showHitBanner("combo", `${comboName}! (+${bonusSp} SP)`, bonusText ?? `STREAK ×${this.comboCount}`, 2.4);
    }
  }

  private spawnEnemyWave(waveNum: number): void {
    this.clearEnemies();
    const spawns = getWaveSpawns(waveNum);
    this.enemiesTotalInWave = spawns.length;

    for (let i = 0; i < spawns.length; i++) {
      const sp = spawns[i];
      const spec = TANK_SPECS[sp.tankId];
      const rig = buildTankById(sp.tankId, this.textures);
      this.scene.add(rig.root);

      const beaconGroup = new THREE.Group();
      const stem = new THREE.Mesh(this.enemyStemGeo, this.enemyStemMat);
      stem.position.y = 0.7;
      const diamond = new THREE.Mesh(
        this.enemyBeaconGeo,
        sp.isCommander ? this.commanderBeaconMat : this.enemyBeaconMat
      );
      diamond.position.y = 1.65;
      beaconGroup.add(stem, diamond);
      if (sp.isCommander) beaconGroup.scale.setScalar(1.38);
      this.scene.add(beaconGroup);

      const id = `enemy-${++this.enemySeq}`;
      const st = createInitialTankState(sp.x, sp.z, sp.yaw);
      const waveMult = waveNum === 1 ? 0.78 : waveNum === 2 ? 0.92 : 1.0;
      const maxHp = Math.round(spec.maxHp * waveMult * (sp.isCommander ? 1.35 : 1.0));
      const bot: EnemyBotUnit = {
        id,
        tankId: sp.tankId,
        spec,
        rig,
        beaconGroup,
        state: st,
        mem: {
          anchorX: sp.x,
          anchorZ: sp.z,
          waypointX: sp.x,
          waypointZ: sp.z,
          replanTimer: 1.0 + Math.random() * 1.8,
          fireCooldown: 2.2 + i * 0.9 + Math.random() * 1.4,
          strafeSign: i % 2 === 0 ? 1 : -1,
          assignedZone: sp.targetZone,
        },
        hp: maxHp,
        maxHp,
        alive: true,
        isCommander: Boolean(sp.isCommander),
        smokeTimer: 0,
        barrelHeat: 0,
        reloadTimer: 0,
        collider: {
          id,
          kind: "enemy",
          x: sp.x,
          z: sp.z,
          halfW: sp.tankId === "kodiak" ? 2.15 : sp.tankId === "vanguard" ? 1.7 : 1.95,
          halfD: sp.tankId === "kodiak" ? 3.55 : sp.tankId === "vanguard" ? 2.9 : 3.3,
          height: sp.tankId === "vanguard" ? 2.35 : 3.05,
          baseY: groundHeightAt(sp.x, sp.z),
        },
      };
      this.syncEnemyTransform(bot);
      this.enemies.push(bot);
    }
  }

  private clearAircraftAndBombs(): void {
    this.aircraftMode = "none";
    this.aircraftState = null;
    this.helicopterState = null;
    this.heliHoverToggle = false;
    this.heliRearmTimer = 0;
    this.jetRearmTimer = 0;
    this.aircraftAirbrake = false;
    this.lockProgress = 0;
    this.lockState = "none";
    this.lockTarget = null;
    this.lockDistM = 0;
    this.missileIncomingCount = 0;
    this.airRespawnTimer = 0;
    for (const jid of JET_ORDER) {
      this.jetRigs[jid].root.visible = false;
    }
    this.helicopterRig.root.visible = false;
    this.bombTargetRing.visible = false;
    for (let i = 0; i < this.fallingBombs.length; i++) {
      this.scene.remove(this.fallingBombs[i].mesh);
    }
    this.fallingBombs.length = 0;
    for (let i = 0; i < this.heliOrdnance.length; i++) {
      this.scene.remove(this.heliOrdnance[i].mesh);
    }
    this.heliOrdnance.length = 0;
    for (let i = 0; i < this.commandoGrenades.length; i++) {
      this.scene.remove(this.commandoGrenades[i].mesh);
    }
    this.commandoGrenades.length = 0;
    for (let i = 0; i < this.guidedMissiles.length; i++) {
      this.scene.remove(this.guidedMissiles[i].mesh);
    }
    this.guidedMissiles.length = 0;
    for (let i = 0; i < this.flares.length; i++) {
      this.scene.remove(this.flares[i].mesh);
    }
    this.flares.length = 0;
  }

  private clearAiJets(): void {
    for (let i = 0; i < this.aiJets.length; i++) {
      this.scene.remove(this.aiJets[i].rig.root);
      this.aiJets[i].rig.dispose();
    }
    this.aiJets.length = 0;
  }

  private clearSamSites(): void {
    for (let i = 0; i < this.samSites.length; i++) {
      this.scene.remove(this.samSites[i].rig.root);
      this.samSites[i].rig.dispose();
    }
    this.samSites.length = 0;
  }

  private spawnSamSites(sub: BattleSubMode): void {
    this.clearSamSites();
    if (sub === "ground") return;
    const layout: Array<{ team: "ally" | "enemy"; code: string; x: number; z: number }> =
      sub === "air"
        ? [
            { team: "ally", code: "SAM-A1", x: -165, z: 220 },
            { team: "ally", code: "SAM-A2", x: 165, z: 220 },
            { team: "enemy", code: "SAM-1", x: -220, z: -185 },
            { team: "enemy", code: "SAM-2", x: 0, z: -260 },
            { team: "enemy", code: "SAM-3", x: 220, z: -185 },
          ]
        : [
            { team: "ally", code: "SAM-A1", x: -195, z: 235 },
            { team: "ally", code: "SAM-A2", x: 195, z: 235 },
            { team: "enemy", code: "SAM-1", x: -185, z: -225 },
            { team: "enemy", code: "SAM-2", x: 185, z: -225 },
          ];
    for (let i = 0; i < layout.length; i++) {
      const cfg = layout[i];
      const state = createSamSiteState(`sam-${i}-${cfg.team}`, cfg.team, cfg.code, cfg.x, cfg.z, 195);
      const rig = buildSamSiteModel(cfg.team);
      rig.root.position.set(state.x, state.y, state.z);
      this.scene.add(rig.root);
      const collider: WorldBoxCollider = {
        id: state.id,
        kind: "building",
        x: state.x,
        z: state.z,
        halfW: 5.5,
        halfD: 5.5,
        height: 4.8,
        baseY: state.y,
        destructible: true,
      };
      this.samSites.push({ state, rig, smokeTimer: 0, collider });
    }
  }

  private spawnAiJets(sub: BattleSubMode): void {
    this.clearAiJets();
    if (sub === "ground") return;
    const allyPool: JetId[] = ["f24", "j15"];
    const enemyPool: JetId[] = sub === "air" ? ["s57", "f24", "j15"] : ["s57", "f24"];

    for (let i = 0; i < allyPool.length; i++) {
      const jid = allyPool[i];
      const spec = JET_SPECS[jid];
      const sx = -180 + i * 360;
      const sz = 250 + i * 40;
      const sy = 88 + i * 14;
      const rig = buildJetModel(jid, this.textures);
      this.scene.add(rig.root);
      this.aiJets.push({
        rig,
        state: {
          id: `ally-jet-${i}`,
          team: "ally",
          jetId: jid,
          code: spec.code,
          x: sx,
          y: sy,
          z: sz,
          yaw: 0,
          pitch: 0,
          roll: 0,
          speed: spec.cruiseSpeed,
          hp: spec.maxHp,
          maxHp: spec.maxHp,
          alive: true,
          gunCooldown: 0.4,
          missileCooldown: 3.5 + i * 2,
          flareCooldown: 0,
          missilesLeft: spec.maxMissiles,
          orbitSign: i % 2 === 0 ? 1 : -1,
          altCruise: sy,
          respawnTimer: 0,
        },
      });
    }

    for (let i = 0; i < enemyPool.length; i++) {
      const jid = enemyPool[i];
      const spec = JET_SPECS[jid];
      const sx = -240 + i * 240;
      const sz = -250 - (i % 2) * 80;
      const sy = 92 + (i % 2) * 18;
      const rig = buildJetModel(jid, this.textures);
      this.scene.add(rig.root);
      this.aiJets.push({
        rig,
        state: {
          id: `enemy-jet-${i}`,
          team: "enemy",
          jetId: jid,
          code: spec.code,
          x: sx,
          y: sy,
          z: sz,
          yaw: Math.PI,
          pitch: 0,
          roll: 0,
          speed: spec.cruiseSpeed,
          hp: spec.maxHp,
          maxHp: spec.maxHp,
          alive: true,
          gunCooldown: 0.6,
          missileCooldown: 4.5 + i * 2.2,
          flareCooldown: 0,
          missilesLeft: spec.maxMissiles,
          orbitSign: i % 2 === 0 ? -1 : 1,
          altCruise: sy,
          respawnTimer: 0,
        },
      });
    }
  }

  private recordThreatFrom(sourceX: number, sourceZ: number, label: string): void {
    let refX = this.tankState.x;
    let refZ = this.tankState.z;
    let refYaw = this.tankState.yaw;
    if (this.aircraftMode === "pilot" && this.aircraftState) {
      refX = this.aircraftState.x;
      refZ = this.aircraftState.z;
      refYaw = this.aircraftState.yaw;
    } else if (this.aircraftMode === "heli_pilot" && this.helicopterState) {
      refX = this.helicopterState.x;
      refZ = this.helicopterState.z;
      refYaw = this.helicopterState.yaw;
    } else if (this.selectedClass === "infantry") {
      refX = this.commandoState.x;
      refZ = this.commandoState.z;
      refYaw = this.commandoAimYaw;
    }
    const worldAngle = Math.atan2(-(sourceX - refX), -(sourceZ - refZ));
    const relRad = wrapAngle(refYaw - worldAngle);
    this.threatAngleDeg = Math.round(((relRad * 180) / Math.PI + 360) % 360);
    this.lastAttackerLabel = label;
    this.threatTimer = 4.2;
  }

  private launchGuidedMissile(opts: {
    ownerTeam: "ally" | "enemy";
    sourceLabel: string;
    targetKind: GuidedMissileKinematics["targetKind"];
    targetId: string;
    x: number;
    y: number;
    z: number;
    dirX: number;
    dirY: number;
    dirZ: number;
    damage: number;
    proxRadius?: number;
    maxTurnRate?: number;
  }): void {
    const group = new THREE.Group();
    const mat = opts.ownerTeam === "enemy" ? this.enemyMissileMat : this.allyMissileMat;
    const body = new THREE.Mesh(this.guidedMissileBodyGeo, mat);
    const fins = new THREE.Mesh(this.guidedMissileFinGeo, mat);
    fins.position.z = 0.85;
    group.add(body, fins);
    group.position.set(opts.x, opts.y, opts.z);
    this.scene.add(group);

    const speed = 64;
    this.guidedMissiles.push({
      mesh: group,
      trailTimer: 0,
      state: {
        active: true,
        ownerTeam: opts.ownerTeam,
        sourceLabel: opts.sourceLabel,
        targetKind: opts.targetKind,
        targetId: opts.targetId,
        x: opts.x,
        y: opts.y,
        z: opts.z,
        vx: opts.dirX * speed,
        vy: opts.dirY * speed,
        vz: opts.dirZ * speed,
        speed,
        maxTurnRate: opts.maxTurnRate ?? 3.6,
        damage: opts.damage,
        age: 0,
        maxLife: 8.5,
        decoyed: false,
        proxRadius: opts.proxRadius ?? 9.5,
      },
    });
  }

  private damageSamSite(
    sam: { state: SamSiteSimState; rig: SamSiteRig; smokeTimer: number; collider: WorldBoxCollider },
    dmg: number,
    sourceLabel: string,
    isPlayerSource: boolean
  ): boolean {
    if (!sam.state.alive) return false;
    sam.state.hp = Math.max(0, sam.state.hp - dmg);
    if (isPlayerSource) {
      this.scoreSp += 25;
      this.hitsCount++;
    }
    if (sam.state.hp <= 0) {
      sam.state.alive = false;
      sam.collider.height = -10;
      sam.rig.updateVisual(sam.state.radarAngle, sam.state.launcherYaw, false, false, this.elapsed);
      this._v3.set(sam.state.x, sam.state.y + 1.5, sam.state.z);
      this.effects.spawnAmmoRackExplosion(this._v3);
      this.effects.spawnImpact(this._v3, this._v2.set(0, 1, 0), AMMO_SPECS.he, "prop");
      this.audio.playImpact("prop", "he", 22);
      if (sam.state.team === "enemy") {
        this.kills++;
        this.enemyTickets = Math.max(0, this.enemyTickets - 90);
        this.recordTdmKill("ally");
        if (isPlayerSource) {
          this.scoreSp += 180;
          this.audio.playKillDing();
          this.registerPlayerKill(`SAM DESTROYED · ${sam.state.code}`);
        }
        this.pushKillFeed(`${sourceLabel} ⟵ سامانه پدافند ${sam.state.code} منهدم شد! (+180 SP)`, "air");
        this.showHitBanner("air", `سامانه پدافند ${sam.state.code} نابود شد! (+180 SP)`, "AIR DEFENSE NEUTRALIZED", 2.8);
      } else {
        this.allyTickets = Math.max(0, this.allyTickets - 65);
        this.recordTdmKill("enemy");
        this.pushKillFeed(`دشمن ⟵ سامانه پدافند خودی ${sam.state.code}`, "enemy");
      }
      return true;
    } else if (isPlayerSource && sam.state.team === "enemy") {
      this.showHitBanner("steel", `اصابت به پدافند ${sam.state.code} (-${dmg})`, `${Math.round(sam.state.hp)}/${sam.state.maxHp} HP`, 1.4);
    }
    return false;
  }

  private damageAiJet(
    aj: { state: AiJetSimState; rig: AircraftRig },
    dmg: number,
    sourceLabel: string,
    isPlayerSource: boolean
  ): boolean {
    if (!aj.state.alive) return false;
    aj.state.hp = Math.max(0, aj.state.hp - dmg);
    if (isPlayerSource) {
      this.scoreSp += 30;
      this.hitsCount++;
    }
    if (aj.state.hp <= 0) {
      aj.state.alive = false;
      aj.state.respawnTimer = this.battleSubMode === "air" ? 9.0 : 18.0;
      aj.rig.root.visible = false;
      this._v3.set(aj.state.x, aj.state.y, aj.state.z);
      this.effects.spawnAmmoRackExplosion(this._v3);
      this.audio.playImpact("prop", "he", 26);
      if (aj.state.team === "enemy") {
        this.kills++;
        this.enemyTickets = Math.max(0, this.enemyTickets - 95);
        this.recordTdmKill("ally");
        if (isPlayerSource) {
          this.scoreSp += 220;
          this.audio.playKillDing();
          this.registerPlayerKill(`AIR KILL · ${aj.state.code}`);
        }
        this.pushKillFeed(`${sourceLabel} ⟵ جنگنده ${aj.state.code} سرنگون شد! (+220 SP)`, "air");
        this.showHitBanner("air", `جنگنده دشمن ${aj.state.code} سرنگون شد! (+220 SP)`, "SPLASH ONE · AIR VICTORY", 2.8);
      } else {
        this.allyTickets = Math.max(0, this.allyTickets - 60);
        this.recordTdmKill("enemy");
        this.pushKillFeed(`${sourceLabel} ⟵ جنگنده یار ${aj.state.code}`, "enemy");
      }
      return true;
    } else if (isPlayerSource && aj.state.team === "enemy") {
      this.showHitBanner("steel", `اصابت به ${aj.state.code} (-${dmg})`, `${Math.round(aj.state.hp)}/${aj.state.maxHp} HP`, 1.4);
    }
    return false;
  }

  private damagePlayerAircraft(dmg: number, sourceX: number, sourceZ: number, sourceLabel: string): void {
    this.recordThreatFrom(sourceX, sourceZ, sourceLabel);
    this.damageFlash = Math.min(1, this.damageFlash + 0.82);
    this.trauma = Math.min(1, this.trauma + 0.42);
    if (this.aircraftMode === "pilot" && this.aircraftState) {
      this.aircraftState.hp = Math.max(0, this.aircraftState.hp - dmg);
      if (this.aircraftState.hp <= 0) {
        this._v3.set(this.aircraftState.x, this.aircraftState.y, this.aircraftState.z);
        this.effects.spawnAmmoRackExplosion(this._v3);
        this.audio.playImpact("prop", "he", 12);
        this.allyTickets = Math.max(0, this.allyTickets - 55);
        this.recordTdmKill("enemy");
        this.pushKillFeed(`${sourceLabel} ⟵ جنگنده شما سرنگون شد!`, "enemy");
        if (this.battleSubMode === "air" || this.selectedClass === "jet") {
          this.aircraftRig.root.visible = false;
          this.bombTargetRing.visible = false;
          this.aircraftState = null;
          this.airRespawnTimer = 2.6;
          this.showHitBanner("damage", `سرنگونی توسط ${sourceLabel} · اعزام جنگنده جایگزین...`, "SHOT DOWN · RESPAWNING", 2.6);
        } else {
          this.aircraftMode = "none";
          this.aircraftState = null;
          this.aircraftRig.root.visible = false;
          this.bombTargetRing.visible = false;
          this.camInit = false;
          this.showHitBanner("damage", `جنگنده توسط ${sourceLabel} سقوط کرد · بازگشت به تانک`, "AIRCRAFT LOST", 2.4);
        }
      } else {
        this.showHitBanner("damage", `اصابت از ${sourceLabel} (-${dmg})`, `${Math.round(this.aircraftState.hp)}/${this.aircraftState.maxHp} HP`, 1.7);
      }
    } else if (this.aircraftMode === "heli_pilot" && this.helicopterState) {
      this.heliHp = Math.max(0, this.heliHp - dmg);
      if (this.heliHp <= 0) {
        this._v3.set(this.helicopterState.x, this.helicopterState.y, this.helicopterState.z);
        this.effects.spawnAmmoRackExplosion(this._v3);
        this.audio.playImpact("prop", "he", 12);
        this.allyTickets = Math.max(0, this.allyTickets - 55);
        this.recordTdmKill("enemy");
        this.pushKillFeed(`${sourceLabel} ⟵ هلیکوپتر شما سرنگون شد!`, "enemy");
        this.heliHp = this.heliMaxHp;
        if (this.selectedClass === "helicopter") {
          const sz = Math.min(340, 290);
          this.helicopterState = createHelicopterState(0, groundHeightAt(0, sz) + 32, sz, 0, 999, 16, 4);
          this.showHitBanner("damage", `سقوط توسط ${sourceLabel} · بازگشت هلیکوپتر جدید`, "H-52 RESPAWNED", 2.4);
        } else {
          this.aircraftMode = "none";
          this.helicopterState = null;
          this.helicopterRig.root.visible = false;
          this.camInit = false;
          this.showHitBanner("damage", `هلیکوپتر توسط ${sourceLabel} سرنگون شد`, "GUNSHIP LOST", 2.2);
        }
      } else {
        this.showHitBanner("damage", `اصابت از ${sourceLabel} (-${dmg})`, `${Math.round(this.heliHp)}/${this.heliMaxHp} HP`, 1.7);
      }
    }
  }

  private resetFleetAll(): void {
    const zoneDefaults: Record<TankId, "A" | "B" | "C"> = {
      vanguard: "A",
      m74: "B",
      kodiak: "B",
      strider: "C",
      z30: "A",
      t95: "C",
    };
    for (const id of TANK_ORDER) {
      const u = this.fleet[id];
      u.state = createInitialTankState(u.spec.spawnX, u.spec.spawnZ, u.spec.spawnYaw);
      u.hp = u.spec.maxHp;
      u.alive = true;
      u.smokeTimer = 0;
      u.reloadTimer = 0;
      u.barrelHeat = 0;
      u.prevSpeed = 0;
      u.antennaPitch = 0;
      u.antennaPitchVel = 0;
      u.antennaRoll = 0;
      u.antennaRollVel = 0;
      u.lastTrackX = u.spec.spawnX;
      u.lastTrackZ = u.spec.spawnZ;
      u.mem = {
        anchorX: u.spec.spawnX,
        anchorZ: u.spec.spawnZ,
        waypointX: u.spec.spawnX,
        waypointZ: u.spec.spawnZ,
        replanTimer: 0.4 + Math.random() * 0.8,
        fireCooldown: 1.5 + Math.random() * 1.4,
        strafeSign: id === "vanguard" || id === "z30" ? -1 : 1,
        assignedZone: zoneDefaults[id],
      };
      this.syncUnitTransform(u, id === this.activeTankId);
    }
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    document.body.dataset.state = phase;
    if (phase === "playing") {
      this.keysHeld.clear();
      this.pointerDown = false;
      this.audio.unlock();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      this.camInit = false; // glide cleanly into active camera rig
    } else if (phase === "paused" || phase === "victory" || phase === "defeat") {
      this.keysHeld.clear();
      this.pointerDown = false;
    }
    this.emitHud();
  }

  public setBattleSubMode(sub: BattleSubMode): void {
    this.battleSubMode = sub;
    if (sub === "air" && this.selectedClass !== "jet" && this.selectedClass !== "helicopter") {
      this.setPlayerClass("jet");
    } else if (sub === "ground" && (this.selectedClass === "jet" || this.selectedClass === "helicopter")) {
      this.setPlayerClass("tank");
    }
    this.emitHud();
  }

  public selectJet(id: JetId): void {
    this.selectedJetId = id;
    for (const jid of JET_ORDER) {
      this.jetRigs[jid].root.visible = false;
    }
    this.aircraftRig = this.jetRigs[id];
    if (this.phase === "title") {
      this.selectedClass = "jet";
      this.aircraftRig.root.visible = true;
      this.helicopterRig.root.visible = false;
      this.commandoRig.root.visible = false;
      this.fleet.m74.rig.root.visible = false;
    } else if (this.phase === "playing" && this.mode === "battle") {
      this.switchClassMidMatch("jet", id);
    }
    this.emitHud();
  }

  public toggleClassSwitcher(): void {
    this.classSwitcherOpen = !this.classSwitcherOpen;
    this.emitHud();
  }

  public switchClassMidMatch(cls: PlayableClass, jetId?: JetId): void {
    this.classSwitcherOpen = false;
    if (jetId) {
      this.selectedJetId = jetId;
    }
    for (const jid of JET_ORDER) {
      this.jetRigs[jid].root.visible = false;
    }
    this.aircraftRig = this.jetRigs[this.selectedJetId];
    this.selectedClass = cls;
    this.camInit = false;
    this.lockProgress = 0;
    this.lockState = "none";
    this.lockTarget = null;
    this.audio.unlock();
    if (cls === "tank") {
      this.aircraftMode = "none";
      this.aircraftState = null;
      this.helicopterState = null;
      this.helicopterRig.root.visible = false;
      this.commandoRig.root.visible = false;
      this.bombTargetRing.visible = false;
      const aliveId = this.fleet[this.activeTankId].alive
        ? this.activeTankId
        : (TANK_ORDER.find((t) => this.fleet[t].alive) ?? "m74");
      this.selectTank(aliveId);
    } else if (cls === "infantry") {
      this.aircraftMode = "none";
      this.helicopterState = null;
      this.aircraftState = null;
      this.helicopterRig.root.visible = false;
      this.bombTargetRing.visible = false;
      this.commandoRig.root.visible = true;
      const activeT = this.activeUnit.state;
      if (!this.commandoState.alive) {
        this.commandoState = createPlayerCommandoState(activeT.x + 3, activeT.z + 3, activeT.yaw);
      }
      this.showHitBanner("tactical", "کماندو پیاده‌نظام فعال شد", "COMMANDO SWITCHED", 2.0);
    } else if (cls === "helicopter") {
      this.aircraftState = null;
      this.bombTargetRing.visible = false;
      this.commandoRig.root.visible = false;
      this.aircraftMode = "heli_pilot";
      this.heliHp = this.heliMaxHp;
      this.heliHoverToggle = false;
      const sz = Math.min(340, this.tankState.z + 36);
      this.helicopterState = createHelicopterState(this.tankState.x, groundHeightAt(this.tankState.x, sz) + 28, sz, this.tankState.yaw, 999, 16, 4);
      this.helicopterRig.root.visible = true;
      this.helicopterRig.setMissilesVisible(4);
      this.audio.playAircraftFlyby();
      this.showHitBanner("air", "هلیکوپتر H-52 فعال شد · [X] فلیر · [F] موشک", "H-52 GUNSHIP SWITCHED", 2.4);
    } else if (cls === "jet") {
      this.helicopterState = null;
      this.helicopterRig.root.visible = false;
      this.commandoRig.root.visible = false;
      this.aircraftMode = "pilot";
      const jSpec = JET_SPECS[this.selectedJetId];
      this.aircraftState = createAircraftState(0, 88, 340, 0, 0, -48, 999, jSpec.maxBombs, this.selectedJetId);
      this.aircraftRig.root.visible = true;
      this.aircraftRig.setBombsVisible(jSpec.maxBombs);
      this.aircraftRig.setMissilesVisible(jSpec.maxMissiles);
      this.bombTargetRing.visible = true;
      this.audio.playAircraftFlyby();
      this.showHitBanner("air", `${jSpec.labelFa} به پرواز درآمد · [F] موشک هدایت‌شونده · [X] فلیر`, `${jSpec.code} AIRBORNE`, 2.6);
    }
    this.emitHud();
  }

  public setPlayerClass(cls: PlayableClass): void {
    this.selectedClass = cls;
    this.camInit = false;
    this.audio.unlock();
    if (this.phase === "title") {
      for (const jid of JET_ORDER) this.jetRigs[jid].root.visible = false;
      this.aircraftRig = this.jetRigs[this.selectedJetId];
      this.aircraftRig.root.visible = cls === "jet";
      this.helicopterRig.root.visible = cls === "helicopter";
      this.commandoRig.root.visible = cls === "infantry";
      this.fleet.m74.rig.root.visible = cls === "tank";
    } else if (this.phase === "playing" && this.mode === "battle") {
      this.switchClassMidMatch(cls, this.selectedJetId);
      return;
    }
    this.emitHud();
  }

  public fireGuidedMissile(): void {
    if (this.phase !== "playing" || this.aircraftMode !== "pilot" || !this.aircraftState) return;
    const a = this.aircraftState;
    if (a.missilesLeft <= 0 || a.missileCooldown > 0) return;
    if (!this.lockTarget || this.lockState !== "locked") {
      this.showHitBanner("tactical", "هنوز قفل حرارتی/رادار تکمیل نشده است!", "NO MISSILE LOCK", 1.2);
      return;
    }
    a.missilesLeft = Math.max(0, a.missilesLeft - 1);
    a.missileCooldown = 1.1;
    this.aircraftRig.setMissilesVisible(a.missilesLeft);
    const fwd = this._v2.set(0, 0, -1).applyQuaternion(this.aircraftRig.root.quaternion).normalize();
    this.launchGuidedMissile({
      ownerTeam: "ally",
      sourceLabel: JET_SPECS[a.jetId].code,
      targetKind: this.lockTarget.kind,
      targetId: this.lockTarget.id,
      x: a.x + fwd.x * 3,
      y: a.y - 0.8 + fwd.y * 2,
      z: a.z + fwd.z * 3,
      dirX: fwd.x,
      dirY: fwd.y,
      dirZ: fwd.z,
      damage: a.jetId === "s57" ? 185 : 155,
      proxRadius: this.lockTarget.kind === "jet" ? 13.5 : 10.5,
      maxTurnRate: a.jetId === "f24" || a.jetId === "s57" ? 4.4 : 3.6,
    });
    this.audio.playMissileLaunch();
    this.pushKillFeed(`شلیک موشک هدایت‌شونده به سمت ${this.lockTarget.label}!`, "air");
    this.showHitBanner("air", `موشک شلیک شد ⟵ ${this.lockTarget.label}`, "FOX-2 / FOX-3 AWAY", 1.5);
    this.emitHud();
  }

  public fireZ30SamMissile(): void {
    if (this.phase !== "playing" || this.selectedClass !== "tank" || this.aircraftMode !== "none" || this.activeTankId !== "z30") {
      return;
    }
    if (this.z30MissilesLeft <= 0 || this.z30MissileCd > 0) return;

    // Prefer locked target; otherwise fall back to closest alive enemy jet within 720m so firing feels snappy
    let target = this.lockTarget && this.lockTarget.kind === "jet" ? this.lockTarget : null;
    const u = this.activeUnit;
    const originX = u.state.x;
    const originY = groundHeightAt(u.state.x, u.state.z) + 3.2;
    const originZ = u.state.z;

    if (!target) {
      let bestDist = 720;
      for (let ji = 0; ji < this.aiJets.length; ji++) {
        const aj = this.aiJets[ji].state;
        if (!aj.alive || aj.team !== "enemy") continue;
        const d = Math.hypot(aj.x - originX, aj.y - originY, aj.z - originZ);
        if (d < bestDist) {
          bestDist = d;
          target = { id: aj.id, kind: "jet", label: aj.code, x: aj.x, y: aj.y, z: aj.z };
        }
      }
    }

    if (!target) {
      this.showHitBanner("tactical", "هدف هوایی دشمنی در محدوده رادار نیست", "NO AIR TARGET", 1.3);
      return;
    }

    this.z30MissilesLeft = Math.max(0, this.z30MissilesLeft - 1);
    this.z30MissileCd = 0.9;
    this.z30ReloadTimer = 9.0;

    const dx = target.x - originX;
    const dy = target.y - originY;
    const dz = target.z - originZ;
    const len = Math.max(1e-4, Math.hypot(dx, dy, dz));
    const dirX = dx / len;
    const dirY = Math.max(0.28, dy / len);
    const dirZ = dz / len;
    const norm = Math.max(1e-4, Math.hypot(dirX, dirY, dirZ));

    this.launchGuidedMissile({
      ownerTeam: "ally",
      sourceLabel: "Z-30 SAM",
      targetKind: "jet",
      targetId: target.id,
      x: originX,
      y: originY + 0.6,
      z: originZ,
      dirX: dirX / norm,
      dirY: dirY / norm,
      dirZ: dirZ / norm,
      damage: 170,
      proxRadius: 15.0,
      maxTurnRate: 4.8,
    });
    this.audio.playMissileLaunch();
    this.trauma = Math.min(1, this.trauma + 0.18);
    this.pushKillFeed(`Z-30 موشک زمین‌به‌هوا به سمت ${target.label} شلیک کرد!`, "air");
    this.showHitBanner("air", `موشک ضدهوایی شلیک شد ⟵ ${target.label}`, "SAM LAUNCH · Z-30", 1.6);
    this.emitHud();
  }

  private recordTdmKill(team: "ally" | "enemy"): void {
    if (this.mode !== "battle" || this.battleSubMode !== "tdm" || this.phase !== "playing") return;
    if (team === "ally") {
      this.tdmAllyKills++;
      if (this.tdmAllyKills >= this.tdmTargetKills) {
        this.pushKillFeed(`پیروزی تیم خودی در تیم‌دث‌مچ! (${this.tdmAllyKills}/${this.tdmTargetKills})`, "ally");
        this.setPhase("victory");
      }
    } else {
      this.tdmEnemyKills++;
      if (this.tdmEnemyKills >= this.tdmTargetKills) {
        this.pushKillFeed(`تیم دشمن در تیم‌دث‌مچ پیروز شد (${this.tdmEnemyKills}/${this.tdmTargetKills})`, "enemy");
        this.setPhase("defeat");
      }
    }
  }

  public deployFlares(): void {
    if (this.phase !== "playing") return;
    if (this.aircraftMode === "pilot" && this.aircraftState) {
      const a = this.aircraftState;
      if (a.flaresLeft <= 0 || a.flareCooldown > 0) return;
      a.flaresLeft -= 1;
      a.flareCooldown = 2.4;
      this.audio.playFlarePop();
      for (let i = 0; i < 6; i++) {
        const m = new THREE.Mesh(this.flareGeo, this.flareMat);
        m.position.set(a.x, a.y - 0.5, a.z);
        this.scene.add(m);
        this.flares.push({
          mesh: m,
          x: a.x,
          y: a.y - 0.5,
          z: a.z,
          vx: (Math.random() - 0.5) * 26,
          vy: -6 + Math.random() * 6,
          vz: (Math.random() - 0.5) * 26,
          age: 0,
        });
      }
      let decoyedAny = false;
      for (let i = 0; i < this.guidedMissiles.length; i++) {
        const gm = this.guidedMissiles[i].state;
        if (gm.active && gm.ownerTeam === "enemy" && gm.targetKind === "player_jet") {
          gm.decoyed = true;
          decoyedAny = true;
        }
      }
      this.showHitBanner(
        "tactical",
        decoyedAny ? "فلیر شلیک شد · موشک دشمن منحرف شد!" : "فلیرهای ضد‌موشک رها شدند",
        decoyedAny ? "MISSILE EVADED" : "FLARES DEPLOYED",
        1.6
      );
      this.emitHud();
    } else if (this.aircraftMode === "heli_pilot" && this.helicopterState) {
      const h = this.helicopterState;
      this.audio.playFlarePop();
      for (let i = 0; i < 5; i++) {
        const m = new THREE.Mesh(this.flareGeo, this.flareMat);
        m.position.set(h.x, h.y - 0.5, h.z);
        this.scene.add(m);
        this.flares.push({
          mesh: m,
          x: h.x,
          y: h.y - 0.5,
          z: h.z,
          vx: (Math.random() - 0.5) * 20,
          vy: -4 + Math.random() * 4,
          vz: (Math.random() - 0.5) * 20,
          age: 0,
        });
      }
      for (let i = 0; i < this.guidedMissiles.length; i++) {
        const gm = this.guidedMissiles[i].state;
        if (gm.active && gm.ownerTeam === "enemy" && gm.targetKind === "player_heli") {
          gm.decoyed = true;
        }
      }
      this.showHitBanner("tactical", "فلیر هلیکوپتر رها شد!", "FLARES OUT", 1.4);
      this.emitHud();
    }
  }

  public selectInfantryWeapon(w: InfantryWeapon): void {
    if (this.commandoState.weapon === w) return;
    this.commandoState.weapon = w;
    this.commandoRig.setWeapon(w);
    this.audio.playReloadReady();
    this.emitHud();
  }

  public startGame(mode: GameMode = "battle"): void {
    this.audio.unlock();
    this.mode = mode;
    this.classSwitcherOpen = false;
    this.shotsFired = 0;
    this.hitsCount = 0;
    this.kills = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.killFeed = [];
    this.wave = 1;
    this.scoreSp = mode === "battle" && this.battleSubMode === "air" ? 260 : 120;
    this.allyTickets = 1000;
    this.enemyTickets = 1000;
    this.tdmAllyKills = 0;
    this.tdmEnemyKills = 0;
    this.z30MissilesLeft = this.z30MaxMissiles;
    this.z30MissileCd = 0;
    this.z30ReloadTimer = 0;
    this.rmbZoomHeld = false;
    this.ticketDrainAccum = 0;
    this.enemyArtyTimer = 22;
    this.lastAttackerLabel = "";
    this.threatAngleDeg = null;
    this.threatTimer = 0;
    this.heliHp = this.heliMaxHp;
    for (let i = 0; i < this.captureZones.length; i++) {
      this.captureZones[i].owner = "neutral";
      this.captureZones[i].progress = 0;
      this.captureZones[i].contested = false;
    }
    this.world.setZoneVisuals(this.captureZones);
    this.damageFlash = 0;
    this.autoSwitchTimer = 0;
    this.hitBanner = null;
    this.hitBannerTimer = 0;
    this.mgCooldown = 0;
    this.mgHeat = 0;
    this.mgOverheated = false;
    this.mgHeldFromUi = false;
    this.smokeCooldown = 0;
    this.smokeActiveTimer = 0;
    this.repairCooldown = 0;
    this.repairActiveTimer = 0;
    this.artilleryCooldown = 0;
    this.pendingArtillery.length = 0;
    this.clearEnemyArtillery();
    this.trauma = 0;
    this.shellCamActive = false;
    this.shellCamHoldAfterHit = 0;
    this.chaseYawOffset = 0;
    this.chasePitchOffset = 0;
    this.pointerNdc.set(0, 0.04);
    this.clearProjectiles();
    this.clearAircraftAndBombs();
    this.clearAiJets();
    this.clearSamSites();
    this.clearInfantry();
    this.resetFleetAll();

    if (!this.activeUnit.alive) {
      this.activeTankId = "m74";
    }

    if (mode === "battle" && this.battleSubMode === "air" && this.selectedClass !== "jet" && this.selectedClass !== "helicopter") {
      this.selectedClass = "jet";
    }
    if (mode === "battle" && this.battleSubMode === "ground" && (this.selectedClass === "jet" || this.selectedClass === "helicopter")) {
      this.selectedClass = "tank";
    }

    this.aircraftRig = this.jetRigs[this.selectedJetId];

    // Reset Commando & Helicopter rigs
    this.commandoRig.root.visible = false;
    this.commandoState = createPlayerCommandoState(0, mode === "battle" ? 215 : 292, 0);
    this.commandoAimYaw = 0;
    this.commandoAimPitch = 0;
    this.commandoAds = false;
    this.commandoDeadTimer = 0;
    this.commandoRpgReloadTimer = 0;

    if (mode === "battle") {
      this.world.setRangeTargetsVisible(false);
      // Stage allied wingmen on open South FOB highway & West/East bridge lanes!
      const wingSlots: Array<[number, number, number]> = [
        [-210, 276, 0.04],
        [-48, 286, 0.06],
        [48, 286, -0.06],
        [210, 276, -0.04],
        [78, 298, -0.14],
        [-78, 298, 0.14],
      ];
      let slot = 0;
      for (const tid of TANK_ORDER) {
        if (this.selectedClass === "tank" && tid === this.activeTankId) continue;
        const [wx, wz, wyaw] = wingSlots[slot++ % wingSlots.length];
        const u = this.fleet[tid];
        u.state = createInitialTankState(wx, wz, wyaw);
        u.lastTrackX = wx;
        u.lastTrackZ = wz;
        this.syncUnitTransform(u, false);
      }
      this.spawnEnemyWave(1);
      this.spawnBattleInfantry(1);
      this.spawnSamSites(this.battleSubMode);
      this.spawnAiJets(this.battleSubMode);
      if (this.battleSubMode === "air") {
        this.pushKillFeed("جنگ تمام‌هوایی: جت‌های خودی و دشمن و پدافند SAM فعال شدند!", "air");
      } else if (this.battleSubMode === "ground") {
        this.pushKillFeed("جنگ تمام‌زمینی: نبرد تانک‌ها و پیاده‌نظام بدون هواپیما", "ally");
      } else if (this.battleSubMode === "tdm") {
        this.pushKillFeed(`تیم‌دث‌مچ: اولین تیم با ${this.tdmTargetKills} امتیاز برنده می‌شود!`, "combo");
      } else {
        this.pushKillFeed("نبرد ترکیبی: تانک‌ها، پیاده‌نظام، جنگنده‌ها و پدافند SAM", "ally");
      }
    } else {
      this.world.setRangeTargetsVisible(true);
      this.clearEnemies();
      this.clearInfantry();
    }

    // Activate chosen starting class!
    if (this.selectedClass === "infantry") {
      this.commandoRig.root.visible = true;
      this.commandoRig.setWeapon(this.commandoState.weapon);
      this.showHitBanner(
        "tactical",
        "نیروی کماندو آماده است · [1] تفنگ · [2] آرپی‌جی · [Q] نارنجک · [H] تغییر نیرو",
        "COMMANDO DEPLOYED · RIFLE & AT-84 RPG",
        3.4
      );
    } else if (this.selectedClass === "helicopter") {
      this.aircraftMode = "heli_pilot";
      const startZ = mode === "battle" ? 270 : 318;
      this.helicopterState = createHelicopterState(0, groundHeightAt(0, startZ) + 28, startZ, 0, 999, 16, 4);
      this.helicopterRig.root.visible = true;
      this.helicopterRig.setMissilesVisible(4);
      this.audio.playAircraftFlyby();
      this.showHitBanner(
        "air",
        "هلیکوپتر تهاجمی H-52 · [X] فلیر · [F] موشک ضدزره · [H] تغییر نیرو",
        "H-52 GUNSHIP ONLINE · HOVER [CTRL]",
        3.6
      );
    } else if (this.selectedClass === "jet") {
      const jSpec = JET_SPECS[this.selectedJetId];
      this.aircraftMode = "pilot";
      this.aircraftState = createAircraftState(0, 92, 340, 0, 0, -48, 999, jSpec.maxBombs, this.selectedJetId);
      this.aircraftRig.root.visible = true;
      this.aircraftRig.setBombsVisible(jSpec.maxBombs);
      this.aircraftRig.setMissilesVisible(jSpec.maxMissiles);
      this.bombTargetRing.visible = true;
      this.audio.playAircraftFlyby();
      this.showHitBanner(
        "air",
        `${jSpec.labelFa} · [F] موشک هدایت‌شونده · [X] فلیر · [Space] بمب · [H] تغییر نیرو`,
        `${jSpec.code} ARMED · IR SEEKER ONLINE`,
        3.6
      );
    } else if (mode === "battle") {
      this.showHitBanner(
        "capture",
        this.battleSubMode === "ground"
          ? "نبرد تمام‌زمینی آغاز شد · ۶ تانک یار و پیاده‌نظام"
          : this.battleSubMode === "tdm"
            ? `تیم‌دث‌مچ آغاز شد · اولین تیم با ${this.tdmTargetKills} امتیاز برنده است`
            : "نبرد ترکیبی آغاز شد · [H] تغییر کلاس وسط دست",
        this.battleSubMode === "tdm"
          ? `TEAM DEATHMATCH · FIRST TO ${this.tdmTargetKills}`
          : "1.4KM THEATER · PRESS [H] TO SWITCH CLASS",
        3.2
      );
    }

    this.setPhase("playing");
  }

  public restartBattle(): void {
    this.startGame(this.mode);
  }

  public togglePause(): void {
    if (this.phase === "playing") this.setPhase("paused");
    else if (this.phase === "paused") this.setPhase("playing");
  }

  public returnToTitle(): void {
    this.clearProjectiles();
    this.clearEnemies();
    this.clearInfantry();
    this.clearEnemyArtillery();
    this.clearAircraftAndBombs();
    this.clearAiJets();
    this.clearSamSites();
    this.classSwitcherOpen = false;
    this.audio.updateFlightAudio("none", 0, false, false, "none", false, 0.016);
    if (this.thermalEnabled) {
      this.thermalEnabled = false;
      this.world.setThermalVisuals(false);
      this.renderer.toneMappingExposure = 0.68;
      this.scene.environmentIntensity = 0.42;
      this.sunLight.intensity = 2.55;
    }
    this.world.setRangeTargetsVisible(true);
    this.resetFleetAll();
    this.mode = "range";
    this.damageFlash = 0;
    this.lastAttackerLabel = "";
    this.threatAngleDeg = null;
    this.hitBanner = null;
    this.hitBannerTimer = 0;
    this.autoSwitchTimer = 0;
    this.camInit = false;
    this.setPhase("title");
    this.setPlayerClass(this.selectedClass);
  }

  public selectTank(id: TankId): void {
    this.selectedClass = "tank";
    this.classSwitcherOpen = false;
    this.aircraftMode = "none";
    this.helicopterState = null;
    this.aircraftState = null;
    for (const jid of JET_ORDER) this.jetRigs[jid].root.visible = false;
    this.helicopterRig.root.visible = false;
    this.commandoRig.root.visible = false;
    this.bombTargetRing.visible = false;
    if (this.activeTankId === id && this.phase !== "title") {
      this.emitHud();
      return;
    }
    if (this.phase === "playing" && this.mode === "battle" && !this.fleet[id].alive) {
      return;
    }
    // Park previous tank cleanly (brake & stop throttle)
    this.activeUnit.state.throttleInput = 0;
    this.activeUnit.state.speed *= 0.25;
    this.activeTankId = id;
    this.autoSwitchTimer = 0;
    this.chaseYawOffset = 0;
    this.chasePitchOffset = 0;
    this.shellCamActive = false;
    this.shellCamHoldAfterHit = 0;
    this.camInit = false;
    this.audio.unlock();
    this.syncUnitTransform(this.activeUnit, true);
    this.emitHud();
  }

  public cycleTank(): void {
    const startIdx = TANK_ORDER.indexOf(this.activeTankId);
    for (let step = 1; step <= TANK_ORDER.length; step++) {
      const candidate = TANK_ORDER[(startIdx + step) % TANK_ORDER.length];
      if (this.phase !== "playing" || this.mode !== "battle" || this.fleet[candidate].alive) {
        this.selectTank(candidate);
        return;
      }
    }
  }

  public resetTank(): void {
    if (this.mode === "battle") {
      this.startGame("battle");
      return;
    }
    const u = this.activeUnit;
    u.state = createInitialTankState(u.spec.spawnX, u.spec.spawnZ, u.spec.spawnYaw);
    u.hp = u.spec.maxHp;
    u.alive = true;
    u.reloadTimer = 0;
    u.barrelHeat = 0;
    u.lastTrackX = u.spec.spawnX;
    u.lastTrackZ = u.spec.spawnZ;
    this.shellCamActive = false;
    this.shellCamHoldAfterHit = 0;
    this.trauma = 0;
    this.chaseYawOffset = 0;
    this.chasePitchOffset = 0;
    this.pointerNdc.set(0, 0.04);
    this.syncUnitTransform(u, true);
    this.camInit = false;
    if (this.phase === "paused") this.setPhase("playing");
    this.emitHud();
  }

  private showHitBanner(
    kind: HitFeedbackBanner["kind"],
    labelFa: string,
    subLabel: string,
    duration = 2.0
  ): void {
    this.hitBanner = {
      id: ++this.hitBannerSeq,
      kind,
      labelFa,
      subLabel,
    };
    this.hitBannerTimer = duration;
  }

  private vibrate(pattern: number | number[]): void {
    if (!this.isMobileDevice) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // Ignore blocked vibration in restricted browsers/WebViews
    }
  }

  public selectAmmo(ammo: AmmoType): void {
    if (this.ammo === ammo) return;
    this.ammo = ammo;
    const spec = this.getEffectiveAmmoSpec(ammo);
    this.activeUnit.reloadTimer = Math.max(this.activeUnit.reloadTimer, spec.reloadTime * 0.45);
    this.vibrate(10);
    this.emitHud();
  }

  public cycleAmmo(): void {
    const idx = AMMO_ORDER.indexOf(this.ammo);
    const next = AMMO_ORDER[(idx + 1) % AMMO_ORDER.length];
    this.selectAmmo(next);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.camInit = false;
    this.emitHud();
  }

  public toggleGunnerView(): void {
    this.audio.unlock();
    if (this.cameraMode === "gunner") {
      this.setCameraMode("chase");
    } else {
      this.setCameraMode("gunner");
    }
  }

  public cycleGunnerZoom(): void {
    this.gunnerZoom = this.gunnerZoom === 1 ? 2 : 1;
    this.emitHud();
  }

  public cycleCamera(): void {
    const idx = (CAMERA_MODES.indexOf(this.cameraMode) + 1) % CAMERA_MODES.length;
    this.setCameraMode(CAMERA_MODES[idx]);
  }

  public toggleShellCam(): void {
    this.shellCamEnabled = !this.shellCamEnabled;
    if (!this.shellCamEnabled) {
      this.shellCamActive = false;
      this.shellCamHoldAfterHit = 0;
    }
    this.emitHud();
  }

  public toggleSlowMo(): void {
    this.slowMoEnabled = !this.slowMoEnabled;
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public toggleDock(): void {
    this.dockOpen = !this.dockOpen;
    this.emitHud();
  }

  public toggleThermal(): void {
    if (this.phase !== "playing") return;
    this.thermalEnabled = !this.thermalEnabled;
    this.world.setThermalVisuals(this.thermalEnabled);
    this.renderer.toneMappingExposure = this.thermalEnabled ? 0.92 : 0.68;
    this.scene.environmentIntensity = this.thermalEnabled ? 0.22 : 0.42;
    this.sunLight.intensity = this.thermalEnabled ? 1.45 : 2.55;
    this.audio.playReloadReady();
    this.showHitBanner(
      "tactical",
      this.thermalEnabled ? "دید حرارتی FLIR فعال شد" : "دید عادی روزانه فعال شد",
      this.thermalEnabled ? "THERMAL OPTICS ON" : "DAYLIGHT OPTICS",
      1.6
    );
    this.emitHud();
  }

  public playMusicBlob(blob: Blob): void {
    this.audio.unlock();
    this.audio.playMusicBlob(blob);
  }

  public stopMusic(): void {
    this.audio.stopMusic();
  }

  public setMgFiring(firing: boolean): void {
    this.mgHeldFromUi = firing;
    if (firing) this.audio.unlock();
  }

  public triggerSmokeScreen(): void {
    if (this.phase !== "playing" || !this.activeUnit.alive || this.aircraftMode === "pilot") return;
    if (this.smokeCooldown > 0) return;

    const u = this.activeUnit;
    this.smokeCooldown = this.smokeMaxCooldown;
    this.smokeActiveTimer = 11.0;
    this._v1.set(u.state.x, driveSurfaceHeightAt(u.state.x, u.state.z), u.state.z);
    this._v2.set(-Math.sin(u.state.turretYaw), 0, -Math.cos(u.state.turretYaw)).normalize();
    this.effects.spawnSmokeScreen(this._v1, this._v2);
    this.audio.playSmokeLaunch();
    this.showHitBanner("tactical", "پرده دود تاکتیکی فعال شد! (۱۱ ثانیه استتار)", "SMOKE SCREEN DEPLOYED", 2.2);
    this.emitHud();
  }

  public triggerFieldRepair(): void {
    if (this.phase !== "playing" || !this.activeUnit.alive || this.aircraftMode === "pilot") return;
    if (this.repairCooldown > 0 || this.repairActiveTimer > 0) return;

    this.repairCooldown = this.repairMaxCooldown;
    this.repairActiveTimer = this.repairDuration;
    this.audio.playRepairChime(false);
    this.showHitBanner("tactical", "تیم مهندسی در حال تعمیر زره...", "FIELD REPAIR IN PROGRESS", 2.4);
    this.emitHud();
  }

  public callArtilleryStrike(): void {
    if (this.phase !== "playing" || !this.activeUnit.alive || this.aircraftMode === "pilot") return;
    if (this.artilleryCooldown > 0) return;
    if (this.mode === "battle" && this.scoreSp < ARTILLERY_COST_SP) return;

    if (this.mode === "battle") {
      this.scoreSp -= ARTILLERY_COST_SP;
    }
    this.artilleryCooldown = this.artilleryMaxCooldown;

    const tx = this.aimWorldPoint.x;
    const tz = this.aimWorldPoint.z;
    this.effects.spawnArtilleryFlare(this._v1.set(tx, groundHeightAt(tx, tz), tz));

    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + Math.random() * 0.8;
      const rad = i === 0 ? 1.5 : 4 + Math.random() * 9.5;
      this.pendingArtillery.push({
        delay: 0.75 + i * 0.55,
        x: tx + Math.cos(ang) * rad,
        z: tz + Math.sin(ang) * rad,
        whistled: false,
      });
    }
    this.audio.playCaptureChime(true);
    this.showHitBanner(
      "tactical",
      "درخواست آتش توپخانه ارسال شد! (۵ گلوله ۱۵۵ میلی‌متری)",
      "ARTILLERY BARRAGE INBOUND",
      2.6
    );
    this.emitHud();
  }

  private fireCoaxialMg(): void {
    const u = this.activeUnit;
    if (!u.alive || this.mgOverheated) return;
    this.mgCooldown = 0.085;
    this.mgHeat = Math.min(1, this.mgHeat + 0.042);
    if (this.mgHeat >= 1) {
      this.mgOverheated = true;
      this.showHitBanner("tactical", "تیربار ۱۲.۷ میلی‌متری داغ شد!", "COAXIAL MG OVERHEAT", 1.6);
    }

    const mgSpec: AmmoSpec = {
      ...AMMO_SPECS.apfsds,
      muzzleSpeed: 136,
      gravityScale: 0.35,
      drag: 0.03,
      blastRadius: 0.7,
      baseDamage: 9,
      penRating: 0.42,
      tracerColor: 0xffc854,
    };

    u.rig.getMuzzleWorld(this._v1, this._v2);
    this._right.set(-this._v2.z, 0, this._v2.x).normalize();
    this._v1.addScaledVector(this._right, 0.34).addScaledVector(this._v2, -0.6);
    this._v2.x += (Math.random() - 0.5) * 0.018;
    this._v2.y += (Math.random() - 0.5) * 0.015;
    this._v2.z += (Math.random() - 0.5) * 0.018;
    this._v2.normalize();

    this.effects.spawnProjectile(this._v1, this._v2, mgSpec, {
      owner: "player",
      tankId: u.id,
      isMg: true,
    });
    this.audio.playMachineGunShot();
  }

  public callAiAirstrike(): void {
    if (this.phase !== "playing" || this.mode !== "battle") return;
    if (this.aircraftMode !== "none") return;
    if (this.scoreSp < AIR_STRIKE_COST_SP) return;

    const aliveEnemies = this.enemies.filter((e) => e.alive);
    const tx = aliveEnemies.length > 0 ? aliveEnemies[0].state.x : 0;
    const tz = aliveEnemies.length > 0 ? aliveEnemies[0].state.z : -48;

    this.scoreSp -= AIR_STRIKE_COST_SP;
    this.aircraftMode = "ai_strike";
    this.aircraftState = createAircraftState(
      tx + 38,
      62,
      tz + 260,
      Math.atan2(38, 260),
      tx,
      tz,
      16,
      2
    );
    this.aircraftRig.root.visible = true;
    this.aircraftRig.setBombsVisible(2);
    this.bombTargetRing.visible = false;
    this.audio.playAircraftFlyby();
    this.pushKillFeed("پشتیبانی هوایی A-79 وارد منطقه شد", "air");
    this.showHitBanner("air", "حمله هوایی A-79 در حال نزدیک شدن!", "CAS AIRSTRIKE INBOUND", 2.8);
    this.emitHud();
  }

  public launchPilotHelicopter(): void {
    if (this.phase !== "playing" || this.mode !== "battle") return;
    if (this.aircraftMode === "heli_pilot") {
      if (this.selectedClass === "helicopter") return;
      this.aircraftMode = "none";
      this.helicopterState = null;
      this.helicopterRig.root.visible = false;
      this.camInit = false;
      this.emitHud();
      return;
    }
    if (this.aircraftMode !== "none") return;
    if (this.scoreSp < PILOT_HELI_COST_SP) return;

    this.scoreSp -= PILOT_HELI_COST_SP;
    this.aircraftMode = "heli_pilot";
    this.heliHoverToggle = false;
    const sz = Math.min(340, this.tankState.z + 32);
    this.helicopterState = createHelicopterState(this.tankState.x, groundHeightAt(this.tankState.x, sz) + 26, sz, this.tankState.yaw, 46, 16, 4);
    this.helicopterRig.root.visible = true;
    this.helicopterRig.setMissilesVisible(4);
    this.camInit = false;
    this.audio.playAircraftFlyby();
    this.pushKillFeed("هلیکوپتر تهاجمی H-52 تندر وارد منطقه شد", "air");
    this.showHitBanner(
      "air",
      "هلیکوپتر H-52 · کلیک توپ ۳۰م‌م · Space راکت هیدرا · F موشک ضدزره · E/Q ارتفاع · Ctrl هاور",
      "H-52 GUNSHIP READY · [U] RETURN",
      3.6
    );
    this.emitHud();
  }

  public launchPilotAircraft(): void {
    if (this.phase !== "playing" || this.mode !== "battle") return;
    if (this.aircraftMode === "pilot") {
      if (this.selectedClass === "jet") return;
      this.aircraftMode = "none";
      this.aircraftState = null;
      this.aircraftAirbrake = false;
      this.aircraftRig.root.visible = false;
      this.bombTargetRing.visible = false;
      this.camInit = false;
      this.emitHud();
      return;
    }
    if (this.aircraftMode !== "none") return;
    if (this.scoreSp < PILOT_PLANE_COST_SP) return;

    this.scoreSp -= PILOT_PLANE_COST_SP;
    this.aircraftMode = "pilot";
    this.aircraftAirbrake = false;
    const jSpec = JET_SPECS[this.selectedJetId];
    this.aircraftState = createAircraftState(
      this.tankState.x,
      82,
      Math.min(340, this.tankState.z + 48),
      0,
      0,
      -48,
      46,
      jSpec.maxBombs,
      this.selectedJetId
    );
    this.aircraftRig.root.visible = true;
    this.aircraftRig.setBombsVisible(jSpec.maxBombs);
    this.aircraftRig.setMissilesVisible(jSpec.maxMissiles);
    this.bombTargetRing.visible = true;
    this.camInit = false;
    this.audio.playAircraftFlyby();
    this.pushKillFeed(`${jSpec.labelFa} به پرواز درآمد`, "air");
    this.showHitBanner(
      "air",
      `${jSpec.labelFa} · [F] موشک هدایت‌شونده · [X] فلیر · [Space] بمب`,
      `${jSpec.code} CAS READY`,
      3.4
    );
    this.emitHud();
  }

  private fireHeliChinGun(): void {
    if (!this.helicopterState) return;
    const h = this.helicopterState;
    h.gunCooldown = 0.08;
    this.helicopterRig.root.updateMatrixWorld(true);
    this.helicopterRig.muzzleChin.getWorldPosition(this._v1);

    const aimYaw = h.yaw - this.pointerNdc.x * 0.52;
    const aimPitch = THREE.MathUtils.clamp(-0.22 + this.pointerNdc.y * 0.45, -0.78, 0.25);
    this.helicopterRig.setChinAim(-this.pointerNdc.x * 0.52, aimPitch - h.pitch);

    const dir = this._v2
      .set(-Math.sin(aimYaw) * Math.cos(aimPitch), Math.sin(aimPitch), -Math.cos(aimYaw) * Math.cos(aimPitch))
      .normalize();

    const gunSpec: AmmoSpec = {
      ...AMMO_SPECS.apfsds,
      muzzleSpeed: 165,
      gravityScale: 0.26,
      drag: 0.025,
      blastRadius: 2.2,
      baseDamage: 24,
      penRating: 95,
      tracerColor: 0xffd269,
    };
    this.effects.spawnProjectile(this._v1, dir, gunSpec, {
      owner: "player",
      tankId: this.activeTankId,
    });
    this.shotsFired++;
    this.audio.playAutocannonShot();
  }

  public fireHeliRocket(): void {
    if (!this.helicopterState || this.helicopterState.rocketsLeft <= 0 || this.helicopterState.rocketCooldown > 0) return;
    const h = this.helicopterState;
    h.rocketsLeft -= 1;
    h.rocketCooldown = 0.17;

    const side = h.rocketsLeft % 2 === 0 ? -1 : 1;
    const pod = side < 0 ? this.helicopterRig.rocketPodLeft : this.helicopterRig.rocketPodRight;
    pod.getWorldPosition(this._v1);

    const aimYaw = h.yaw - this.pointerNdc.x * 0.35;
    const aimPitch = THREE.MathUtils.clamp(-0.18 + this.pointerNdc.y * 0.38, -0.68, 0.18);
    const spd = 88;
    const mesh = this.infantryAssets.createRocketMesh();
    mesh.scale.setScalar(1.35);
    mesh.position.copy(this._v1);
    this.scene.add(mesh);

    this.heliOrdnance.push({
      kind: "hydra",
      mesh,
      x: this._v1.x,
      y: this._v1.y,
      z: this._v1.z,
      vx: -Math.sin(aimYaw) * Math.cos(aimPitch) * spd,
      vy: Math.sin(aimPitch) * spd,
      vz: -Math.cos(aimYaw) * Math.cos(aimPitch) * spd,
      age: 0,
      trailTimer: 0,
    });
    this.shotsFired++;
    this.audio.playRpgLaunch(6);
    this.emitHud();
  }

  public fireHeliMissile(): void {
    if (!this.helicopterState || this.helicopterState.missilesLeft <= 0 || this.helicopterState.missileCooldown > 0) return;
    const h = this.helicopterState;
    h.missilesLeft -= 1;
    h.missileCooldown = 0.75;
    this.helicopterRig.setMissilesVisible(h.missilesLeft);

    const fwdX = -Math.sin(h.yaw);
    const fwdZ = -Math.cos(h.yaw);
    let bestEnemy: EnemyBotUnit | null = null;
    let bestScore = -1;
    for (let i = 0; i < this.enemies.length; i++) {
      const eb = this.enemies[i];
      if (!eb.alive) continue;
      const dx = eb.state.x - h.x;
      const dz = eb.state.z - h.z;
      const d = Math.hypot(dx, dz);
      if (d < 15 || d > 420) continue;
      const dot = (dx * fwdX + dz * fwdZ) / d;
      if (dot > 0.55 && dot > bestScore) {
        bestScore = dot;
        bestEnemy = eb;
      }
    }

    const mesh = this.infantryAssets.createRocketMesh();
    mesh.scale.setScalar(1.85);
    const sx = h.x + Math.cos(h.yaw) * (h.missilesLeft % 2 === 0 ? -2.2 : 2.2);
    const sy = h.y - 0.5;
    const sz = h.z - Math.sin(h.yaw) * (h.missilesLeft % 2 === 0 ? -2.2 : 2.2);
    mesh.position.set(sx, sy, sz);
    this.scene.add(mesh);

    const aimPitch = -0.22;
    const spd = 76;
    this.heliOrdnance.push({
      kind: "hellfire",
      mesh,
      x: sx,
      y: sy,
      z: sz,
      vx: fwdX * Math.cos(aimPitch) * spd,
      vy: Math.sin(aimPitch) * spd,
      vz: fwdZ * Math.cos(aimPitch) * spd,
      age: 0,
      trailTimer: 0,
      targetId: bestEnemy?.id,
    });
    this.shotsFired++;
    this.audio.playRpgLaunch(4);
    this.showHitBanner(
      "air",
      bestEnemy ? `موشک هدایت‌شونده قفل شد: ${bestEnemy.spec.code}` : "موشک ضدزره شلیک شد",
      "HELLFIRE ATGM AWAY",
      1.8
    );
    this.emitHud();
  }

  private computeScreenRayDirection(from: THREE.Vector3, outDir: THREE.Vector3): void {
    this._raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this._raycaster.intersectObjects(this.world.raycastMeshes, false);
    let targetPoint: THREE.Vector3 | null = null;
    for (let i = 0; i < hits.length; i++) {
      if (!hits[i].object.visible) continue;
      if (hits[i].distance < 2.2) continue;
      targetPoint = hits[i].point;
      break;
    }
    if (!targetPoint) {
      targetPoint = this._v3
        .copy(this._raycaster.ray.origin)
        .addScaledVector(this._raycaster.ray.direction, 110);
    }
    outDir.copy(targetPoint).sub(from).normalize();
  }

  private fireCommandoWeapon(): void {
    const st = this.commandoState;
    if (!st.alive || st.fireCooldown > 0) return;

    this.commandoRig.root.updateMatrixWorld(true);
    this.computeScreenRayDirection(
      st.weapon === "rpg"
        ? this.commandoRig.muzzleRpg.getWorldPosition(this._v1)
        : this.commandoRig.muzzleRifle.getWorldPosition(this._v1),
      this._v2
    );
    st.yaw = Math.atan2(-this._v2.x, -this._v2.z);

    if (st.weapon === "rpg") {
      if (st.rpgAmmo <= 0) {
        this.showHitBanner("tactical", "در حال بارگذاری موشک آرپی‌جی...", "RPG RELOADING", 1.2);
        return;
      }
      st.rpgAmmo -= 1;
      st.fireCooldown = 1.15;
      const spd = 68;
      const mesh = this.infantryAssets.createRocketMesh();
      mesh.scale.setScalar(1.25);
      mesh.position.copy(this._v1);
      this.scene.add(mesh);
      this.heliOrdnance.push({
        kind: "commando_rpg",
        mesh,
        x: this._v1.x,
        y: this._v1.y,
        z: this._v1.z,
        vx: this._v2.x * spd,
        vy: this._v2.y * spd + 1.0,
        vz: this._v2.z * spd,
        age: 0,
        trailTimer: 0,
      });
      this.shotsFired++;
      this.trauma = Math.min(1, this.trauma + 0.16);
      this.audio.playRpgLaunch(3);
      this.emitHud();
      return;
    }

    // Rapid Assault Rifle 5.56mm tracer rounds!
    st.fireCooldown = 0.095;
    const spread = this.commandoAds ? 0.007 : 0.018;
    this._v2.x += (Math.random() - 0.5) * spread;
    this._v2.y += (Math.random() - 0.5) * spread;
    this._v2.z += (Math.random() - 0.5) * spread;
    this._v2.normalize();

    const rifleSpec: AmmoSpec = {
      ...AMMO_SPECS.apfsds,
      muzzleSpeed: 155,
      gravityScale: 0.18,
      drag: 0.02,
      blastRadius: 0.7,
      baseDamage: 18,
      penRating: 0.65,
      tracerColor: 0x65f0a2,
    };
    this.effects.spawnProjectile(this._v1, this._v2, rifleSpec, {
      owner: "player",
      tankId: this.activeTankId,
      isMg: true,
    });
    this.shotsFired++;
    this.audio.playInfantryShot(6);
  }

  public throwCommandoGrenade(): void {
    const st = this.commandoState;
    if (this.phase !== "playing" || this.selectedClass !== "infantry" || !st.alive) return;
    if (st.grenadeCooldown > 0) return;
    st.grenadeCooldown = 6.0;
    const origin = this._v1.set(st.x, st.y + 1.55, st.z);
    this.computeScreenRayDirection(origin, this._v2);
    const mesh = new THREE.Mesh(this.grenadeGeo, this.grenadeMat);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    const spd = 25;
    this.commandoGrenades.push({
      mesh,
      x: origin.x,
      y: origin.y,
      z: origin.z,
      vx: this._v2.x * spd,
      vy: Math.max(4.5, this._v2.y * spd + 5.5),
      vz: this._v2.z * spd,
      age: 0,
    });
    this.audio.playSmokeLaunch();
    this.emitHud();
  }

  public useCommandoMedkit(): void {
    const st = this.commandoState;
    if (this.phase !== "playing" || this.selectedClass !== "infantry" || !st.alive) return;
    if (st.medkitCooldown > 0 || st.hp >= st.maxHp) return;
    st.medkitCooldown = 16.0;
    st.hp = Math.min(st.maxHp, st.hp + 75);
    this.audio.playRepairChime(true);
    this.showHitBanner("tactical", "بسته پزشکی استفاده شد (+75 جان)", "MEDKIT APPLIED", 1.8);
    this.emitHud();
  }

  private fireAircraftAutocannons(): void {
    if (!this.aircraftState) return;
    const jSpec = JET_SPECS[this.aircraftState.jetId];
    this.aircraftState.gunCooldown = jSpec.gunCooldown;
    this.aircraftRig.root.updateMatrixWorld(true);
    const cannonSpec: AmmoSpec = {
      ...AMMO_SPECS.apfsds,
      muzzleSpeed: 195,
      gravityScale: 0.2,
      drag: 0.02,
      blastRadius: 2.8,
      baseDamage: jSpec.gunDamage,
      penRating: 105,
      tracerColor: jSpec.gunBurstColor,
    };
    const forward = this._v2.set(0, 0, -1).applyQuaternion(this.aircraftRig.root.quaternion).normalize();

    const ax = this.aircraftState.x;
    const ay = this.aircraftState.y;
    const az = this.aircraftState.z;
    let bestCos = 0.992; // forgiving 7° cone for exciting dogfights & SAM strafing
    let lockX = 0;
    let lockY = 0;
    let lockZ = 0;
    let hasLock = false;
    let lockedAirJet: { state: AiJetSimState; rig: AircraftRig } | null = null;
    let lockedSam: { state: SamSiteSimState; rig: SamSiteRig; smokeTimer: number; collider: WorldBoxCollider } | null = null;

    // Prioritize enemy airborne jets!
    for (let i = 0; i < this.aiJets.length; i++) {
      const entry = this.aiJets[i];
      if (!entry.state.alive || entry.state.team !== "enemy") continue;
      const dx = entry.state.x - ax;
      const dy = entry.state.y - ay;
      const dz = entry.state.z - az;
      const len = Math.hypot(dx, dy, dz);
      if (len < 16 || len > 310) continue;
      const dot = (dx * forward.x + dy * forward.y + dz * forward.z) / len;
      if (dot > bestCos) {
        bestCos = dot;
        lockX = dx / len;
        lockY = dy / len;
        lockZ = dz / len;
        hasLock = true;
        lockedAirJet = entry;
        lockedSam = null;
      }
    }
    if (!hasLock) {
      for (let i = 0; i < this.samSites.length; i++) {
        const sam = this.samSites[i];
        if (!sam.state.alive || sam.state.team !== "enemy") continue;
        const dx = sam.state.x - ax;
        const dy = sam.state.y + 2.4 - ay;
        const dz = sam.state.z - az;
        const len = Math.hypot(dx, dy, dz);
        if (len < 16 || len > 300) continue;
        const dot = (dx * forward.x + dy * forward.y + dz * forward.z) / len;
        if (dot > bestCos) {
          bestCos = dot;
          lockX = dx / len;
          lockY = dy / len;
          lockZ = dz / len;
          hasLock = true;
          lockedSam = sam;
          lockedAirJet = null;
        }
      }
    }
    if (!hasLock) {
      for (let i = 0; i < this.enemies.length; i++) {
        const bot = this.enemies[i];
        if (!bot.alive) continue;
        const dx = bot.state.x - ax;
        const dy = groundHeightAt(bot.state.x, bot.state.z) + 1.4 - ay;
        const dz = bot.state.z - az;
        const len = Math.hypot(dx, dy, dz);
        if (len < 18 || len > 280) continue;
        const dot = (dx * forward.x + dy * forward.y + dz * forward.z) / len;
        if (dot > bestCos) {
          bestCos = dot;
          lockX = dx / len;
          lockY = dy / len;
          lockZ = dz / len;
          hasLock = true;
        }
      }
    }
    if (hasLock) {
      forward.set(lockX, lockY, lockZ).normalize();
      if (lockedAirJet) {
        this.damageAiJet(lockedAirJet, jSpec.gunDamage, jSpec.code, true);
      } else if (lockedSam) {
        this.damageSamSite(lockedSam, jSpec.gunDamage, jSpec.code, true);
      }
    }

    for (const muzzle of [this.aircraftRig.muzzleLeft, this.aircraftRig.muzzleRight]) {
      muzzle.getWorldPosition(this._v1);
      this.effects.spawnProjectile(this._v1, forward, cannonSpec, {
        owner: "player",
        tankId: this.activeTankId,
      });
    }
    this.audio.playAutocannonShot();
  }

  private dropAircraftBomb(owner: "player" | "ai"): void {
    if (!this.aircraftState || this.aircraftState.bombsLeft <= 0) return;
    const st = this.aircraftState;
    st.bombsLeft -= 1;
    st.bombCooldown = 0.65;
    this.aircraftRig.setBombsVisible(st.bombsLeft);

    const mesh = new THREE.Mesh(this.fallingBombGeo, this.fallingBombMat);
    mesh.position.set(st.x, st.y - 1.1, st.z);
    this.scene.add(mesh);

    const cosP = Math.cos(st.pitch);
    this.fallingBombs.push({
      mesh,
      x: st.x,
      y: st.y - 1.1,
      z: st.z,
      vx: -Math.sin(st.yaw) * cosP * st.speed,
      vy: Math.sin(st.pitch) * st.speed - 2,
      vz: -Math.cos(st.yaw) * cosP * st.speed,
      age: 0,
      owner,
    });
    this.audio.playBombDrop();
    this.emitHud();
  }

  public triggerFire(): void {
    if (this.phase !== "playing") return;
    this.audio.unlock();
    if (this.aircraftMode === "pilot") {
      this.dropAircraftBomb("player");
      return;
    }
    if (this.aircraftMode === "heli_pilot") {
      this.fireHeliRocket();
      return;
    }
    if (this.selectedClass === "infantry") {
      this.fireCommandoWeapon();
      return;
    }
    this.fireBuffered = 0.14; // input buffer so presses just before reload complete fire instantly
  }

  private executeShot(): void {
    const u = this.activeUnit;
    if (!u.alive) return;
    const spec = this.getEffectiveAmmoSpec(this.ammo, u.spec);
    u.reloadTimer = spec.reloadTime;
    this.shotsFired++;
    u.barrelHeat = Math.min(1, u.barrelHeat + spec.heatGain * (u.spec.isAutocannon ? 0.25 : 1.0));

    // Get exact muzzle world transform (alternate twin 30mm barrels on Z-30 SPAAG!)
    u.rig.getMuzzleWorld(this._v1, this._v2);
    if (u.spec.isAutocannon) {
      this.z30BarrelSide = -this.z30BarrelSide;
      this._right.set(-this._v2.z, 0, this._v2.x).normalize();
      this._v1.addScaledVector(this._right, 0.24 * this.z30BarrelSide);
    }

    // Apply physical barrel & hull recoil scaled by caliber
    applyFireRecoil(u.state, spec.recoilImpulse);
    u.antennaPitchVel += 4.5 * spec.recoilImpulse;
    this.trauma = Math.min(1, this.trauma + Math.min(1.0, spec.camTrauma * (u.spec.isAutocannon ? 0.22 : 0.75 + u.spec.cannonBoomMult * 0.25)));
    if (!u.spec.isAutocannon) {
      this.hitstopTimer = spec.id === "he" || u.spec.cannonBoomMult > 1.2 ? 0.045 : 0.025;
      this.vibrate(spec.id === "he" ? [28, 12, 18] : 22);
    } else {
      this.vibrate(8);
    }

    // Trigger muzzle flash, shock ring, dust wave, smoke, sparks & 3D projectile!
    this.effects.triggerMuzzleBlast(this._v1, this._v2, spec);
    this.effects.spawnProjectile(this._v1, this._v2, spec, {
      owner: "player",
      tankId: u.id,
    });

    // Eject hot spent brass casing from turret roof chute
    if (!u.spec.isAutocannon || this.z30BarrelSide > 0) {
      u.rig.getEjectWorld(this._v1, this._v2, this._v3);
      this.effects.spawnEjectedCasing(this._v1, this._v2, this._v3, spec);
    }

    // Layered caliber-scaled cannon audio or crisp 30mm SPAAG autocannon!
    if (u.spec.isAutocannon) {
      this.audio.playAutocannonShot();
    } else {
      this.audio.playCannonShot(this.ammo, u.spec.cannonBoomMult);
    }

    if (this.shellCamEnabled && !u.spec.isAutocannon) {
      this.shellCamActive = true;
      this.shellCamHoldAfterHit = 0;
    }

    this.emitHud();
  }

  public setForceLandscape(active: boolean): void {
    this.forceLandscape = active;
    this.handleResize();
    window.setTimeout(() => {
      if (!this.disposed) this.handleResize();
    }, 60);
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.viewWidth = w;
    this.viewHeight = h;
    const rawDpr = window.devicePixelRatio || 1;
    const maxDprCap = this.isMobileDevice ? (Math.min(w, h) < 600 ? 1.0 : 1.25) : 1.5;
    this.targetMaxDpr = this.isSoftwareGl ? 1 : Math.min(rawDpr, maxDprCap);
    this.currentDpr = Math.min(this.currentDpr, this.targetMaxDpr);
    this.renderer.setPixelRatio(this.currentDpr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private onOrientationChange = () => {
    this.handleResize();
    window.setTimeout(() => {
      if (!this.disposed) this.handleResize();
    }, 180);
  };

  private setCameraFovSmooth(targetFov: number, lambda: number, dt: number): void {
    const nextFov = damp(this.camera.fov, targetFov, lambda, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Tab"].includes(code)) {
      e.preventDefault();
    }

    if (this.phase === "title") {
      if (code === "Enter" || code === "Space") {
        this.startGame("battle");
      } else if (code === "Tab" && !e.repeat) {
        this.cycleTank();
      } else if (code === "F1") { e.preventDefault(); this.selectTank("m74"); }
      else if (code === "F2") { e.preventDefault(); this.selectTank("vanguard"); }
      else if (code === "F3") { e.preventDefault(); this.selectTank("kodiak"); }
      else if (code === "F4") { e.preventDefault(); this.selectTank("strider"); }
      else if (code === "F5") { e.preventDefault(); this.selectTank("z30"); }
      else if (code === "F6") { e.preventDefault(); this.selectTank("t95"); }
      return;
    }

    if (this.phase === "victory" || this.phase === "defeat") {
      if (code === "Enter" || code === "KeyR") {
        this.restartBattle();
      }
      return;
    }

    if (code === "Escape" || code === "KeyP") {
      if (!e.repeat) this.togglePause();
      return;
    }

    if (code === "KeyM" && !e.repeat) {
      this.toggleMute();
      return;
    }
    if (code === "KeyH" && !e.repeat) {
      if (this.phase === "playing") this.toggleClassSwitcher();
      else this.toggleDock();
      return;
    }

    if (this.phase !== "playing") return;

    this.keysHeld.add(code);

    if (!e.repeat) {
      if (code === "Space") this.triggerFire();
      else if (code === "Digit1") {
        if (this.selectedClass === "infantry" && this.aircraftMode === "none") this.selectInfantryWeapon("rifle");
        else if (this.aircraftMode === "none") this.selectAmmo(AMMO_ORDER[0]);
      } else if (code === "Digit2") {
        if (this.selectedClass === "infantry" && this.aircraftMode === "none") this.selectInfantryWeapon("rpg");
        else if (this.aircraftMode === "heli_pilot") this.fireHeliRocket();
        else if (this.aircraftMode === "none") this.selectAmmo(AMMO_ORDER[1]);
      } else if (code === "Digit3") {
        if (this.aircraftMode === "heli_pilot") this.fireHeliMissile();
        else if (this.aircraftMode === "pilot") this.fireGuidedMissile();
        else if (this.aircraftMode === "none") this.selectAmmo(AMMO_ORDER[2]);
      } else if (code === "Digit4") {
        if (this.selectedClass === "infantry" && this.aircraftMode === "none") this.throwCommandoGrenade();
        else this.callArtilleryStrike();
      } else if (code === "Tab") this.cycleTank();
      else if (code === "F1") { e.preventDefault(); this.selectTank("m74"); }
      else if (code === "F2") { e.preventDefault(); this.selectTank("vanguard"); }
      else if (code === "F3") { e.preventDefault(); this.selectTank("kodiak"); }
      else if (code === "F4") { e.preventDefault(); this.selectTank("strider"); }
      else if (code === "F5") { e.preventDefault(); this.selectTank("z30"); }
      else if (code === "F6") { e.preventDefault(); this.selectTank("t95"); }
      else if (code === "KeyC") this.cycleCamera();
      else if (code === "KeyV") {
        if (this.selectedClass === "infantry" && this.aircraftMode === "none") {
          this.commandoAds = !this.commandoAds;
          this.emitHud();
        } else {
          this.toggleGunnerView();
        }
      } else if (code === "KeyZ") this.cycleGunnerZoom();
      else if (code === "KeyF") {
        if (this.aircraftMode === "heli_pilot") this.fireHeliMissile();
        else if (this.aircraftMode === "pilot") this.fireGuidedMissile();
        else if (this.selectedClass === "tank" && this.activeTankId === "z30") this.fireZ30SamMissile();
        else this.toggleShellCam();
      } else if (code === "KeyT") this.toggleSlowMo();
      else if (code === "KeyR") {
        if (this.aircraftMode === "heli_pilot") this.fireHeliMissile();
        else this.resetTank();
      } else if (code === "KeyX") {
        if (this.aircraftMode === "pilot" || this.aircraftMode === "heli_pilot") this.deployFlares();
        else this.triggerSmokeScreen();
      } else if (code === "KeyQ" && this.selectedClass === "infantry" && this.aircraftMode === "none") {
        this.throwCommandoGrenade();
      } else if (code === "KeyE") {
        if (this.selectedClass === "infantry" && this.aircraftMode === "none") this.useCommandoMedkit();
        else if (this.aircraftMode !== "heli_pilot") this.triggerFieldRepair();
      } else if (code === "KeyG") this.callAiAirstrike();
      else if (code === "KeyU") this.switchClassMidMatch("helicopter");
      else if (code === "KeyB") this.switchClassMidMatch("jet", this.selectedJetId);
      else if (code === "KeyN") this.toggleThermal();
      else if ((code === "ControlLeft" || code === "ControlRight") && this.aircraftMode === "heli_pilot") {
        this.heliHoverToggle = !this.heliHoverToggle;
        this.emitHud();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
  };

  private onBlur = () => {
    this.keysHeld.clear();
    this.pointerDown = false;
    this.isDraggingOrbit = false;
    this.touchAimPointerId = null;
  };

  public setVirtualKey(code: string, pressed: boolean): void {
    if (pressed) {
      this.audio.unlock();
      this.keysHeld.add(code);
    } else {
      this.keysHeld.delete(code);
    }
  }

  public setVirtualFireHeld(held: boolean): void {
    if (held) {
      this.audio.unlock();
      this.pointerDown = true;
      if (this.phase === "playing") this.triggerPrimaryFire();
    } else {
      this.pointerDown = false;
    }
  }

  public triggerPrimaryFire(): void {
    if (this.phase !== "playing") return;
    this.audio.unlock();
    if (this.aircraftMode === "heli_pilot") {
      if (this.helicopterState && this.helicopterState.gunCooldown <= 0) {
        this.fireHeliChinGun();
      }
    } else if (this.selectedClass === "infantry" && this.aircraftMode === "none") {
      this.fireCommandoWeapon();
    } else if (this.aircraftMode === "pilot") {
      this.triggerFire();
    } else {
      this.triggerFire();
    }
  }

  public toggleCommandoAds(): void {
    if (this.selectedClass === "infantry" && this.aircraftMode === "none") {
      this.commandoAds = !this.commandoAds;
      this.emitHud();
    }
  }

  private onPointerMove = (e: PointerEvent) => {
    const viewW = Math.max(1, this.viewWidth);
    const viewH = Math.max(1, this.viewHeight);
    if (e.pointerType !== "touch") {
      const rect = this.renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (this.forceLandscape) {
        const localX = e.clientY - rect.top;
        const localY = rect.right - e.clientX;
        this.pointerNdc.x = (localX / Math.max(1, rect.height)) * 2 - 1;
        this.pointerNdc.y = -(localY / Math.max(1, rect.width)) * 2 + 1;
      } else {
        this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      }
    }

    if (e.pointerType === "touch") {
      if (e.pointerId !== this.touchAimPointerId) return;
      const rawDx = e.clientX - this.lastTouchAimX;
      const rawDy = e.clientY - this.lastTouchAimY;
      this.lastTouchAimX = e.clientX;
      this.lastTouchAimY = e.clientY;
      const dx = this.forceLandscape ? rawDy : rawDx;
      const dy = this.forceLandscape ? -rawDx : rawDy;
      const speed = Math.hypot(dx, dy);
      // Precision curve: steady fine micro-aim, fast turret whip on swipes
      const gain = 0.85 + Math.min(0.85, speed * 0.045);
      if (this.selectedClass === "infantry" && this.aircraftMode === "none") {
        this.commandoAimYaw = wrapAngle(this.commandoAimYaw - dx * 0.0072 * gain);
        this.commandoAimPitch = THREE.MathUtils.clamp(this.commandoAimPitch - dy * 0.005 * gain, -0.55, 0.62);
      } else if (this.cameraMode === "orbit" && this.aircraftMode === "none") {
        this.orbitYaw -= dx * 0.0075 * gain;
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.0065 * gain, 0.06, 0.85);
      } else {
        const effW = Math.max(1, viewW);
        const effH = Math.max(1, viewH);
        this.pointerNdc.x = THREE.MathUtils.clamp(this.pointerNdc.x + (dx / effW) * 2.15 * gain, -0.92, 0.92);
        this.pointerNdc.y = THREE.MathUtils.clamp(this.pointerNdc.y - (dy / effH) * 2.15 * gain, -0.78, 0.78);
      }
      return;
    }

    if (this.isDraggingOrbit) {
      const rawDx = e.clientX - this.lastDragX;
      const rawDy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      const dx = this.forceLandscape ? rawDy : rawDx;
      const dy = this.forceLandscape ? -rawDx : rawDy;
      if (this.cameraMode === "orbit") {
        this.orbitYaw -= dx * 0.007;
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.006, 0.06, 0.85);
      } else if (this.selectedClass === "infantry" && this.aircraftMode === "none") {
        this.commandoAimYaw = wrapAngle(this.commandoAimYaw - dx * 0.0065);
        this.commandoAimPitch = THREE.MathUtils.clamp(this.commandoAimPitch - dy * 0.0045, -0.55, 0.62);
      } else {
        this.chaseYawOffset = wrapAngle(this.chaseYawOffset - dx * 0.0075);
        this.chasePitchOffset = THREE.MathUtils.clamp(this.chasePitchOffset + dy * 0.004, -0.18, 0.42);
      }
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.target !== this.renderer.domElement) return;
    this.audio.unlock();
    if (this.phase !== "playing") return;

    // Independent multi-touch aiming + double-tap zoom (never interrupted by joystick/fire fingers!)
    if (e.pointerType === "touch") {
      const now = performance.now();
      const dist = Math.hypot(e.clientX - this.lastCanvasTapX, e.clientY - this.lastCanvasTapY);
      if (now - this.lastCanvasTapMs < 280 && dist < 44) {
        this.lastCanvasTapMs = 0;
        if (this.selectedClass === "tank" && this.aircraftMode === "none") {
          this.cycleGunnerZoom();
          this.vibrate(14);
        } else if (this.selectedClass === "infantry" && this.aircraftMode === "none") {
          this.toggleCommandoAds();
          this.vibrate(14);
        }
      } else {
        this.lastCanvasTapMs = now;
        this.lastCanvasTapX = e.clientX;
        this.lastCanvasTapY = e.clientY;
      }

      if (this.touchAimPointerId === null) {
        this.touchAimPointerId = e.pointerId;
        this.lastTouchAimX = e.clientX;
        this.lastTouchAimY = e.clientY;
      }
      return;
    }

    if (e.button === 2 || (this.cameraMode === "orbit" && this.aircraftMode === "none" && this.selectedClass === "tank")) {
      this.isDraggingOrbit = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      if (e.button === 2) {
        this.rmbDownX = e.clientX;
        this.rmbDownY = e.clientY;
        this.rmbZoomHeld = true;
        if (this.selectedClass === "infantry" && this.aircraftMode === "none") {
          this.commandoAds = true;
          this.emitHud();
        }
        return;
      }
    }

    if (
      e.button === 0 &&
      (this.aircraftMode === "pilot" ||
        this.aircraftMode === "heli_pilot" ||
        this.selectedClass === "infantry" ||
        this.cameraMode !== "orbit")
    ) {
      this.pointerDown = true;
      if (this.aircraftMode === "heli_pilot") {
        if (this.helicopterState && this.helicopterState.gunCooldown <= 0) {
          this.fireHeliChinGun();
        }
      } else if (this.selectedClass === "infantry" && this.aircraftMode === "none") {
        this.fireCommandoWeapon();
      } else if (this.aircraftMode !== "pilot") {
        this.triggerFire();
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === "touch") {
      if (e.pointerId === this.touchAimPointerId) {
        this.touchAimPointerId = null;
      }
      return;
    }
    this.pointerDown = false;
    if (e.button === 2) {
      const wasQuickClick =
        this.rmbZoomHeld &&
        Math.hypot(e.clientX - this.rmbDownX, e.clientY - this.rmbDownY) < 9;
      this.rmbZoomHeld = false;
      if (
        wasQuickClick &&
        this.selectedClass === "tank" &&
        this.aircraftMode === "none" &&
        this.phase === "playing"
      ) {
        // War Thunder right-click zoom: toggle chase <-> gunner zoom, or cycle 1x <-> 2x
        if (this.cameraMode === "gunner") {
          if (this.gunnerZoom === 1) {
            this.gunnerZoom = 2;
          } else {
            this.gunnerZoom = 1;
            this.cameraMode = "chase";
          }
        } else {
          this.cameraMode = "gunner";
          this.gunnerZoom = 2;
        }
        this.camInit = false;
        this.emitHud();
      }
    }
    this.isDraggingOrbit = false;
    if (this.commandoAds && this.selectedClass === "infantry") {
      this.commandoAds = false;
      this.emitHud();
    }
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onWheel = (e: WheelEvent) => {
    if (this.phase !== "playing") return;
    if (this.cameraMode === "gunner") {
      this.gunnerZoom = e.deltaY < 0 ? 2 : 1;
      this.emitHud();
    }
  };

  private bindEvents(): void {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("orientationchange", this.onOrientationChange);
    window.addEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
    this.renderer.domElement.addEventListener("contextmenu", this.onContextMenu);
    this.renderer.domElement.addEventListener("wheel", this.onWheel, { passive: true });
  }

  private unbindEvents(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("orientationchange", this.onOrientationChange);
    window.removeEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerUp);
    this.renderer.domElement.removeEventListener("contextmenu", this.onContextMenu);
    this.renderer.domElement.removeEventListener("wheel", this.onWheel);
  }

  private syncUnitTransform(u: TankFleetUnit, isActive: boolean, dt = 0.016): void {
    const s = u.state;
    const h = driveSurfaceHeightAt(s.x, s.z);
    groundNormalAt(s.x, s.z, this._normal);

    u.rig.root.position.set(s.x, h, s.z);
    this._v1.set(this._normal.x, this._normal.y, this._normal.z);
    this._quatTilt.setFromUnitVectors(this._groundUp, this._v1);
    this._quatYaw.setFromAxisAngle(this._groundUp, s.yaw);
    u.rig.root.quaternion.copy(this._quatTilt).multiply(this._quatYaw);

    u.rig.setSuspension(s.suspPitch, s.suspRoll);
    u.rig.setTrackScroll(s.trackDistL, s.trackDistR);
    u.rig.setWheelRotation(s.wheelAngle);
    u.rig.setTurretYawLocal(wrapAngle(s.turretYaw - s.yaw));
    u.rig.setBarrelPitch(s.barrelPitch);
    u.rig.setRecoilOffset(s.recoilOffset);
    u.rig.setBarrelHeat(u.barrelHeat);
    u.rig.setBrakeLights(s.braking || s.speed < -0.5);
    u.rig.setAntennaSway(u.antennaPitch, u.antennaRoll);
    if (u.alive) u.rig.updateAux?.(dt);

    u.collider.x = s.x;
    u.collider.z = s.z;
    u.collider.baseY = h;

    const showAllyBeacon =
      this.phase === "playing" && this.mode === "battle" && !isActive && u.alive;
    u.allyBeaconGroup.visible = showAllyBeacon;
    if (showAllyBeacon) {
      u.allyBeaconGroup.position.set(s.x, h + u.collider.height + 0.18, s.z);
      u.allyBeaconGroup.rotation.y = this.elapsed * 2.0;
    }

    if (isActive && this.selectedClass === "tank" && this.aircraftMode === "none") {
      this.sunLight.position.set(s.x - 42, h + 34, s.z + 28);
      this.sunLight.target.position.set(s.x, h, s.z);
      this.sunLight.target.updateMatrixWorld();
    }
  }

  private syncEnemyTransform(bot: EnemyBotUnit, dt = 0.016): void {
    const s = bot.state;
    const h = driveSurfaceHeightAt(s.x, s.z);
    groundNormalAt(s.x, s.z, this._normal);

    bot.rig.root.position.set(s.x, h, s.z);
    this._v1.set(this._normal.x, this._normal.y, this._normal.z);
    this._quatTilt.setFromUnitVectors(this._groundUp, this._v1);
    this._quatYaw.setFromAxisAngle(this._groundUp, s.yaw);
    bot.rig.root.quaternion.copy(this._quatTilt).multiply(this._quatYaw);

    bot.rig.setSuspension(s.suspPitch, s.suspRoll);
    bot.rig.setTrackScroll(s.trackDistL, s.trackDistR);
    bot.rig.setWheelRotation(s.wheelAngle);
    bot.rig.setTurretYawLocal(wrapAngle(s.turretYaw - s.yaw));
    bot.rig.setBarrelPitch(bot.alive ? s.barrelPitch : -0.14);
    bot.rig.setRecoilOffset(s.recoilOffset);
    bot.rig.setBarrelHeat(bot.barrelHeat);
    bot.rig.setBrakeLights(bot.alive && (s.braking || s.speed < -0.4));
    if (bot.alive) bot.rig.updateAux?.(dt);

    bot.collider.x = s.x;
    bot.collider.z = s.z;
    bot.collider.baseY = h;

    bot.beaconGroup.visible = bot.alive;
    if (bot.alive) {
      bot.beaconGroup.position.set(s.x, h + bot.collider.height + 0.15, s.z);
      bot.beaconGroup.rotation.y = this.elapsed * 2.2;
    }
  }

  private fireAllyShot(ally: TankFleetUnit): void {
    const spec = this.getEffectiveAmmoSpec("apfsds", ally.spec);
    ally.barrelHeat = Math.min(1, ally.barrelHeat + 0.22);
    ally.mem.fireCooldown = 3.0 * ally.spec.reloadMult + Math.random() * 1.8;
    applyFireRecoil(ally.state, spec.recoilImpulse * 0.78);

    ally.rig.getMuzzleWorld(this._v1, this._v2);
    const spread = 0.022;
    this._v2.x += (Math.random() - 0.5) * spread;
    this._v2.y += (Math.random() - 0.5) * spread * 0.5;
    this._v2.z += (Math.random() - 0.5) * spread;
    this._v2.normalize();

    this.effects.triggerMuzzleBlast(this._v1, this._v2, spec);
    this.effects.spawnProjectile(this._v1, this._v2, spec, {
      owner: "ally",
      tankId: ally.id,
    });
    const dist = Math.hypot(ally.state.x - this.tankState.x, ally.state.z - this.tankState.z);
    if (dist < 115) {
      this.audio.playCannonShot("apfsds", ally.spec.cannonBoomMult * Math.max(0.22, 1 - dist / 130));
    }
  }

  private fireEnemyShot(bot: EnemyBotUnit): void {
    const spec = this.getEffectiveAmmoSpec("apfsds", bot.spec);
    bot.barrelHeat = Math.min(1, bot.barrelHeat + 0.25);
    bot.mem.fireCooldown = 3.2 * bot.spec.reloadMult + Math.random() * 1.9;
    applyFireRecoil(bot.state, spec.recoilImpulse * 0.85);

    bot.rig.getMuzzleWorld(this._v1, this._v2);
    // Smoke Screen reduces enemy gunnery accuracy dramatically while active!
    const smokeMult = this.smokeActiveTimer > 0 ? 3.8 : 1.0;
    const spread = (bot.tankId === "vanguard" ? 0.032 : 0.024) * smokeMult;
    this._v2.x += (Math.random() - 0.5) * spread;
    this._v2.y += (Math.random() - 0.5) * spread * 0.6;
    this._v2.z += (Math.random() - 0.5) * spread;
    this._v2.normalize();

    this.effects.triggerMuzzleBlast(this._v1, this._v2, spec);
    this.effects.spawnProjectile(this._v1, this._v2, spec, {
      owner: "enemy",
      tankId: bot.tankId,
      enemyId: bot.id,
    });
    const dist = Math.hypot(bot.state.x - this.tankState.x, bot.state.z - this.tankState.z);
    if (dist < 130) {
      this.audio.playCannonShot("apfsds", bot.spec.cannonBoomMult * Math.max(0.22, 1 - dist / 145));
    }
  }

  private updateAimRaycast(): void {
    const s = this.tankState;
    if (this.cameraMode === "gunner" || this.cameraMode === "barrel") {
      // Deterministic optic ray anchored to hull yaw + right-drag offset (no infinite spin feedback!)
      const yaw = wrapAngle(s.yaw + this.chaseYawOffset - this.pointerNdc.x * 1.15);
      const pitch = THREE.MathUtils.clamp(this.pointerNdc.y * 0.28 + 0.02, -0.14, 0.34);
      this.tankRig.root.updateMatrixWorld(true);
      this.tankRig.gunPivot.getWorldPosition(this._pivotPos);
      this._desiredDir.set(
        -Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch),
        -Math.cos(yaw) * Math.cos(pitch)
      ).normalize();
      this._raycaster.set(this._pivotPos, this._desiredDir);
    } else {
      this._raycaster.setFromCamera(this.pointerNdc, this.camera);
    }

    const hits = this._raycaster.intersectObjects(this.world.raycastMeshes, false);
    let found = false;
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      if (!hit.object.visible) continue;
      const d = Math.hypot(hit.point.x - s.x, hit.point.z - s.z);
      if (d < 5.5) continue; // ignore accidental self/under-hull grazing
      this.aimWorldPoint.copy(hit.point);
      found = true;
      break;
    }

    if (!found) {
      this.aimWorldPoint
        .copy(this._raycaster.ray.origin)
        .addScaledVector(this._raycaster.ray.direction, 80);
    }

    // Keep aim point safely beyond barrel length
    const dx = this.aimWorldPoint.x - s.x;
    const dz = this.aimWorldPoint.z - s.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < 64) {
      const dist = Math.max(0.01, Math.sqrt(distSq));
      this.aimWorldPoint.x = s.x + (dx / dist) * 12;
      this.aimWorldPoint.z = s.z + (dz / dist) * 12;
    }
  }

  private updateCamera(dt: number, liveProj: ActiveProjectile | null): void {
    const s = this.tankState;
    const h = driveSurfaceHeightAt(s.x, s.z);

    if (this.phase === "title") {
      // War Thunder Live 3D Hangar turntable framing whichever class is selected!
      const angle = Math.PI - 0.56 + Math.sin(this.elapsed * 0.16) * 0.3;
      let focusX = s.x;
      let focusZ = s.z;
      let lookY = h + 1.55;
      let dist =
        this.activeTankId === "vanguard" || this.activeTankId === "z30"
          ? 9.6
          : this.activeTankId === "kodiak" || this.activeTankId === "t95"
            ? 11.4
            : 10.6;
      let camElev = 2.75;

      if (this.selectedClass === "infantry") {
        focusX = 0;
        focusZ = 314;
        const ih = driveSurfaceHeightAt(focusX, focusZ);
        lookY = ih + 1.12;
        dist = 3.85;
        camElev = 1.65;
      } else if (this.selectedClass === "helicopter") {
        focusX = 0;
        focusZ = 312;
        const hh = driveSurfaceHeightAt(focusX, focusZ);
        lookY = hh + 2.55;
        dist = 12.2;
        camElev = 3.6;
      } else if (this.selectedClass === "jet") {
        focusX = 0;
        focusZ = 312;
        const jh = driveSurfaceHeightAt(focusX, focusZ);
        lookY = jh + 3.85;
        dist = 14.2;
        camElev = 4.65;
      }

      if (this.camera.aspect < 1.0) {
        dist *= Math.min(1.8, 1.0 / Math.max(0.55, this.camera.aspect));
      }
      const cx = focusX + Math.sin(angle) * dist;
      const cz = focusZ + Math.cos(angle) * dist;
      const baseFocusH = driveSurfaceHeightAt(focusX, focusZ);
      const cy = Math.max(groundHeightAt(cx, cz) + 1.4, baseFocusH + camElev + Math.sin(this.elapsed * 0.22) * 0.22);

      if (!this.camInit) {
        this.smoothedCamPos.set(cx, cy, cz);
        this.smoothedCamLook.set(focusX, lookY, focusZ);
        this.camInit = true;
      } else {
        this.smoothedCamPos.lerp(this._v1.set(cx, cy, cz), 1 - Math.exp(-5.5 * dt));
        this.smoothedCamLook.lerp(this._v2.set(focusX, lookY, focusZ), 1 - Math.exp(-6.5 * dt));
      }
      this.camera.position.copy(this.smoothedCamPos);
      this.camera.lookAt(this.smoothedCamLook);
      this.setCameraFovSmooth(this.selectedClass === "infantry" ? 42 : 46, 6, dt);
      return;
    }

    // Piloted H-52 Attack Helicopter chase camera!
    if (this.aircraftMode === "heli_pilot" && this.helicopterState) {
      const hs = this.helicopterState;
      const fwdX = -Math.sin(hs.yaw);
      const fwdZ = -Math.cos(hs.yaw);
      const camDist = 14.2;
      const desiredPos = this._v1.set(
        hs.x - fwdX * camDist,
        Math.max(groundHeightAt(hs.x, hs.z) + 4.5, hs.y + 4.2),
        hs.z - fwdZ * camDist
      );
      const desiredLook = this._v2.set(
        hs.x + fwdX * 26 - this.pointerNdc.x * 8 * Math.cos(hs.yaw),
        hs.y - 3.6 + this.pointerNdc.y * 8,
        hs.z + fwdZ * 26 + this.pointerNdc.x * 8 * Math.sin(hs.yaw)
      );
      if (!this.camInit) {
        this.smoothedCamPos.copy(desiredPos);
        this.smoothedCamLook.copy(desiredLook);
        this.camInit = true;
      } else {
        this.smoothedCamPos.lerp(desiredPos, 1 - Math.exp(-9 * dt));
        this.smoothedCamLook.lerp(desiredLook, 1 - Math.exp(-13 * dt));
      }
      this.camera.position.copy(this.smoothedCamPos);
      this.camera.lookAt(this.smoothedCamLook);
      this.setCameraFovSmooth(this.rmbZoomHeld ? 30 : 58, 10, dt);
      return;
    }

    // Piloted A-79 Thunderhawk chase camera (steady dive-attack framing)!
    if (this.aircraftMode === "pilot" && this.aircraftState) {
      const a = this.aircraftState;
      const fwdX = -Math.sin(a.yaw) * Math.cos(a.pitch);
      const fwdY = Math.sin(a.pitch);
      const fwdZ = -Math.cos(a.yaw) * Math.cos(a.pitch);
      const camDist = this.aircraftAirbrake ? 13.5 : 15.0;
      const desiredPos = this._v1.set(
        a.x - fwdX * camDist,
        Math.max(groundHeightAt(a.x, a.z) + 8, a.y - fwdY * (camDist - 2.0) + 4.4),
        a.z - fwdZ * camDist
      );
      const desiredLook = this._v2.set(a.x + fwdX * 34, a.y + fwdY * 28 - 2.0, a.z + fwdZ * 34);
      if (!this.camInit) {
        this.smoothedCamPos.copy(desiredPos);
        this.smoothedCamLook.copy(desiredLook);
        this.camInit = true;
      } else {
        this.smoothedCamPos.lerp(desiredPos, 1 - Math.exp(-11 * dt));
        this.smoothedCamLook.lerp(desiredLook, 1 - Math.exp(-15 * dt));
      }
      this.camera.position.copy(this.smoothedCamPos);
      this.camera.lookAt(this.smoothedCamLook);
      const baseJetFov = 60 + Math.max(0, (a.speed - 32) * 0.36);
      this.setCameraFovSmooth(this.rmbZoomHeld ? 32 : baseJetFov, 10, dt);
      return;
    }

    // Playable Commando over-the-shoulder tactical third-person camera!
    if (this.selectedClass === "infantry" && this.aircraftMode === "none") {
      const cs = this.commandoState;
      const yaw = this.commandoAimYaw;
      const pitch = this.commandoAimPitch;
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const backDist = this.commandoAds ? 2.1 : 3.6;
      const shoulderR = this.commandoAds ? 0.68 : 0.85;
      const desiredPos = this._v1.set(
        cs.x - fwdX * backDist + rightX * shoulderR,
        Math.max(groundHeightAt(cs.x, cs.z) + 1.45, cs.y + (this.commandoAds ? 1.72 : 2.15) - Math.sin(pitch) * 1.1),
        cs.z - fwdZ * backDist + rightZ * shoulderR
      );
      const desiredLook = this._v2.set(
        cs.x + fwdX * 22 + rightX * 0.25,
        cs.y + 1.55 + Math.sin(pitch) * 18,
        cs.z + fwdZ * 22 + rightZ * 0.25
      );
      if (!this.camInit) {
        this.smoothedCamPos.copy(desiredPos);
        this.smoothedCamLook.copy(desiredLook);
        this.camInit = true;
      } else {
        this.smoothedCamPos.lerp(desiredPos, 1 - Math.exp(-14 * dt));
        this.smoothedCamLook.lerp(desiredLook, 1 - Math.exp(-18 * dt));
      }
      const shake = this.trauma * this.trauma;
      this.camera.position.set(
        this.smoothedCamPos.x + (Math.random() - 0.5) * shake * 0.35,
        this.smoothedCamPos.y + (Math.random() - 0.5) * shake * 0.25,
        this.smoothedCamPos.z
      );
      this.camera.lookAt(this.smoothedCamLook);
      this.setCameraFovSmooth(this.commandoAds ? 34 : 58, 12, dt);
      return;
    }

    // Cinematic Shell Follow Cam!
    if (this.shellCamActive) {
      if (liveProj) {
        this._v1.copy(liveProj.vel).normalize();
        const desiredPos = this._v2
          .copy(liveProj.pos)
          .addScaledVector(this._v1, -5.8);
        desiredPos.x += 1.6;
        desiredPos.y += 1.35;
        desiredPos.y = Math.max(groundHeightAt(desiredPos.x, desiredPos.z) + 0.85, desiredPos.y);
        const lookAt = this._v3.copy(liveProj.pos).addScaledVector(this._v1, 4.0);
        this.smoothedCamPos.lerp(desiredPos, 1 - Math.exp(-16 * dt));
        this.smoothedCamLook.lerp(lookAt, 1 - Math.exp(-20 * dt));
        this.camera.position.copy(this.smoothedCamPos);
        this.camera.lookAt(this.smoothedCamLook);
        this.setCameraFovSmooth(60, 8, dt);
        return;
      } else {
        this.shellCamHoldAfterHit -= dt;
        this.camera.lookAt(this.lastImpactPos);
        if (this.shellCamHoldAfterHit <= 0) {
          this.shellCamActive = false;
          this.camInit = false;
        }
        return;
      }
    }

    // Camera presets
    let desiredPos = this._v1;
    let desiredLook = this._v2;
    let targetFov = 54;

    if (this.cameraMode === "chase") {
      // Follow tank hull yaw (+ optional right-drag offset) so aiming with mouse NEVER causes camera runaway!
      const yaw = wrapAngle(s.yaw + this.chaseYawOffset);
      const camElev = 4.55 + this.chasePitchOffset * 5.2;
      const camDist = 11.8;
      this._forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      desiredPos.set(
        s.x - this._forward.x * camDist,
        h + camElev,
        s.z - this._forward.z * camDist
      );
      desiredPos.y = Math.max(groundHeightAt(desiredPos.x, desiredPos.z) + 2.0, desiredPos.y);
      desiredLook.set(
        s.x + this._forward.x * 13.5,
        h + 2.05 - this.chasePitchOffset * 3.0,
        s.z + this._forward.z * 13.5
      );
      targetFov = 54 + Math.min(6, Math.abs(s.speed) * 0.4);
    } else if (this.cameraMode === "gunner") {
      // Clean War Thunder gunner optic sightline aligned straight down the active cannon axis
      this.tankRig.getMuzzleWorld(this._v3, this._forward);
      this._right.set(-this._forward.z, 0, this._forward.x).normalize();
      desiredPos
        .copy(this._v3)
        .addScaledVector(this._forward, -(this.tankSpec.barrelLengthFromPivot - 1.35))
        .addScaledVector(this._right, -0.32);
      desiredPos.y += 0.56;
      desiredLook.copy(this.aimWorldPoint);
      targetFov = this.gunnerZoom === 2 ? 19 : 35;
    } else if (this.cameraMode === "barrel") {
      // Dramatic low over-the-barrel action view watching the muzzle brake blast & projectile leave!
      this.tankRig.getMuzzleWorld(this._v3, this._forward);
      this._right.set(-this._forward.z, 0, this._forward.x).normalize();
      desiredPos
        .copy(this._v3)
        .addScaledVector(this._forward, -5.8)
        .addScaledVector(this._right, 2.45);
      desiredPos.y = Math.max(groundHeightAt(desiredPos.x, desiredPos.z) + 1.5, desiredPos.y + 0.85);
      desiredLook.copy(this._v3).addScaledVector(this._forward, 9.0);
      targetFov = 50;
    } else {
      // Free orbit inspect camera around the M-74 Ironclad
      const dist = 10.6;
      desiredPos.set(
        s.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * dist,
        h + 1.8 + Math.sin(this.orbitPitch) * dist,
        s.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * dist
      );
      desiredPos.y = Math.max(groundHeightAt(desiredPos.x, desiredPos.z) + 1.4, desiredPos.y);
      desiredLook.set(s.x, h + 1.6, s.z);
      targetFov = 48;
    }

    if (!this.camInit) {
      this.smoothedCamPos.copy(desiredPos);
      this.smoothedCamLook.copy(desiredLook);
      this.camInit = true;
    } else {
      const k = this.cameraMode === "gunner" ? 18 : 8.5;
      this.smoothedCamPos.lerp(desiredPos, 1 - Math.exp(-k * dt));
      this.smoothedCamLook.lerp(desiredLook, 1 - Math.exp(-12 * dt));
    }

    // Apply decaying trauma * trauma rotational & positional shake
    const shake = this.trauma * this.trauma;
    const sx = (Math.random() - 0.5) * shake * 0.65;
    const sy = (Math.random() - 0.5) * shake * 0.45;
    this.camera.position.set(
      this.smoothedCamPos.x + sx,
      this.smoothedCamPos.y + sy,
      this.smoothedCamPos.z
    );
    this.camera.lookAt(this.smoothedCamLook);
    const speedBoostFov =
      this.cameraMode === "chase" && this.selectedClass === "tank"
        ? Math.min(4.2, Math.max(0, (Math.abs(s.speed) - 8) * 0.42))
        : 0;
    this.setCameraFovSmooth(targetFov + speedBoostFov + shake * 3.5, 10, dt);
  }

  private emitHud(): void {
    const u = this.activeUnit;
    const s = u.state;
    const spec = this.getEffectiveAmmoSpec(this.ammo, u.spec);
    const rangeMeters = Math.hypot(
      this.aimWorldPoint.x - s.x,
      this.aimWorldPoint.z - s.z
    );
    const headingDeg = ((Math.round((-s.yaw * 180) / Math.PI) % 360) + 360) % 360;
    const turretRelDeg = Math.round((wrapAngle(s.turretYaw - s.yaw) * 180) / Math.PI);
    const barrelPitchDeg = Math.round((s.barrelPitch * 180) / Math.PI);
    const turretYawLimitDeg =
      u.spec.turretYawLimit !== null ? Math.round((u.spec.turretYawLimit * 180) / Math.PI) : null;

    let enemiesAlive = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].alive) enemiesAlive++;
    }
    let alliesAlive = 0;
    const fleetHp = {} as Record<TankId, number>;
    for (const tid of TANK_ORDER) {
      fleetHp[tid] = Math.max(0, Math.round(this.fleet[tid].hp));
      if (this.fleet[tid].alive) alliesAlive++;
    }

    let infantryAlliesAlive = 0;
    let infantryEnemiesAlive = 0;
    for (let i = 0; i < this.infantryUnits.length; i++) {
      const inf = this.infantryUnits[i].state;
      if (!inf.alive) continue;
      if (inf.team === "ally") infantryAlliesAlive++;
      else infantryEnemiesAlive++;
    }

    let enemyJetsAlive = 0;
    let allyJetsAlive = 0;
    for (let i = 0; i < this.aiJets.length; i++) {
      if (!this.aiJets[i].state.alive) continue;
      if (this.aiJets[i].state.team === "enemy") enemyJetsAlive++;
      else allyJetsAlive++;
    }
    let enemySamsAlive = 0;
    let allySamsAlive = 0;
    const samSnapshots: SamSiteSnapshot[] = [];
    for (let i = 0; i < this.samSites.length; i++) {
      const ss = this.samSites[i].state;
      if (ss.alive) {
        if (ss.team === "enemy") enemySamsAlive++;
        else allySamsAlive++;
      }
      samSnapshots.push({
        id: ss.id,
        team: ss.team,
        code: ss.code,
        x: ss.x,
        z: ss.z,
        hp: Math.round(ss.hp),
        maxHp: ss.maxHp,
        alive: ss.alive,
      });
    }

    // FIX phantom aircraft HP bug: ALWAYS report the currently piloted vehicle's REAL HP!
    const aircraftHpVal =
      this.aircraftMode === "pilot" && this.aircraftState
        ? Math.max(0, Math.round(this.aircraftState.hp))
        : this.aircraftMode === "heli_pilot"
          ? Math.max(0, Math.round(this.heliHp))
          : 0;
    const aircraftMaxHpVal =
      this.aircraftMode === "pilot" && this.aircraftState
        ? this.aircraftState.maxHp
        : this.aircraftMode === "heli_pilot"
          ? this.heliMaxHp
          : JET_SPECS[this.selectedJetId].maxHp;

    const activeHpVal =
      this.aircraftMode === "pilot" && this.aircraftState
        ? aircraftHpVal
        : this.aircraftMode === "heli_pilot"
          ? aircraftHpVal
          : this.selectedClass === "infantry"
            ? Math.max(0, Math.round(this.commandoState.hp))
            : Math.max(0, Math.round(u.hp));
    const activeMaxHpVal =
      this.aircraftMode === "pilot" && this.aircraftState
        ? aircraftMaxHpVal
        : this.aircraftMode === "heli_pilot"
          ? this.heliMaxHp
          : this.selectedClass === "infantry"
            ? this.commandoState.maxHp
            : u.spec.maxHp;
    const activeSpeedVal =
      this.aircraftMode === "pilot" && this.aircraftState
        ? Math.round(this.aircraftState.speed * 3.6)
        : this.aircraftMode === "heli_pilot" && this.helicopterState
          ? Math.round(this.helicopterState.speed * 3.6)
          : this.selectedClass === "infantry"
            ? Math.round(this.commandoState.speed * 3.6)
            : Math.round(Math.abs(s.speed) * 3.6);

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      battleSubMode: this.battleSubMode,
      playerClass: this.selectedClass,
      jetId: this.selectedJetId,
      tankId: this.activeTankId,
      fleetHp,
      activeHp: activeHpVal,
      activeMaxHp: activeMaxHpVal,
      enemiesAlive,
      enemiesTotal: this.enemiesTotalInWave,
      alliesAlive,
      infantryAlliesAlive,
      infantryEnemiesAlive,
      enemyJetsAlive,
      allyJetsAlive,
      enemySamsAlive,
      allySamsAlive,
      kills: this.kills,
      comboCount: this.comboCount,
      comboTimer: this.comboTimer,
      wave: this.wave,
      maxWaves: MAX_WAVES,
      scoreSp: Math.round(this.scoreSp),
      allyTickets: Math.max(0, Math.round(this.allyTickets)),
      enemyTickets: Math.max(0, Math.round(this.enemyTickets)),
      tdmAllyKills: this.tdmAllyKills,
      tdmEnemyKills: this.tdmEnemyKills,
      tdmTargetKills: this.tdmTargetKills,
      z30MissilesLeft: this.z30MissilesLeft,
      z30MaxMissiles: this.z30MaxMissiles,
      z30MissileCd: this.z30MissileCd,
      z30ReloadTimer: this.z30ReloadTimer,
      captureZones: this.captureZones.map((z) => ({ ...z })),
      samSites: samSnapshots,
      aircraftMode: this.aircraftMode,
      aircraftTimeLeft:
        this.aircraftMode === "heli_pilot" && this.helicopterState
          ? Math.max(0, Math.ceil(this.helicopterState.timeLeft))
          : this.aircraftState
            ? Math.max(0, Math.ceil(this.aircraftState.timeLeft))
            : 0,
      aircraftHp: aircraftHpVal,
      aircraftMaxHp: aircraftMaxHpVal,
      aircraftBombsLeft: this.aircraftState ? this.aircraftState.bombsLeft : 0,
      aircraftMissilesLeft: this.aircraftState ? this.aircraftState.missilesLeft : 0,
      aircraftMaxMissiles: this.aircraftState ? this.aircraftState.maxMissiles : JET_SPECS[this.selectedJetId].maxMissiles,
      aircraftFlaresLeft: this.aircraftState ? this.aircraftState.flaresLeft : 0,
      aircraftFlareCd: this.aircraftState ? this.aircraftState.flareCooldown : 0,
      aircraftLockState: this.lockState,
      aircraftLockProgress: this.lockProgress,
      aircraftLockTargetLabel: this.lockTarget ? this.lockTarget.label : "",
      aircraftLockTargetDistM: this.lockDistM,
      missileIncomingWarning: this.missileIncomingCount > 0,
      missileIncomingCount: this.missileIncomingCount,
      aircraftSpeedKmh: this.aircraftState ? Math.round(this.aircraftState.speed * 3.6) : 0,
      aircraftAltM: this.aircraftState
        ? Math.max(0, Math.round(this.aircraftState.y - groundHeightAt(this.aircraftState.x, this.aircraftState.z)))
        : 0,
      aircraftAirbrake: this.aircraftAirbrake,
      heliRocketsLeft: this.helicopterState ? this.helicopterState.rocketsLeft : 0,
      heliMissilesLeft: this.helicopterState ? this.helicopterState.missilesLeft : 0,
      heliSpeedKmh: this.helicopterState ? Math.round(this.helicopterState.speed * 3.6) : 0,
      heliAltM: this.helicopterState
        ? Math.max(0, Math.round(this.helicopterState.y - groundHeightAt(this.helicopterState.x, this.helicopterState.z)))
        : 0,
      heliHover: this.helicopterState ? this.helicopterState.hover : false,
      infantryWeapon: this.commandoState.weapon,
      infantryRpgAmmo: this.commandoState.rpgAmmo,
      infantryGrenadeCd: this.commandoState.grenadeCooldown,
      thermalEnabled: this.thermalEnabled,
      killFeed: this.killFeed,
      damageFlash: this.damageFlash,
      lastAttackerLabel: this.lastAttackerLabel,
      threatAngleDeg: this.threatAngleDeg,
      speedKmh: activeSpeedVal,
      headingDeg,
      turretRelDeg,
      barrelPitchDeg,
      turretYawLimitDeg,
      rangeMeters: Math.round(rangeMeters),
      ammo: this.ammo,
      reloadProgress: u.reloadTimer <= 0 ? 1 : Math.max(0, 1 - u.reloadTimer / spec.reloadTime),
      shotsFired: this.shotsFired,
      hitsCount: this.hitsCount,
      cameraMode: this.cameraMode,
      gunnerZoom: this.gunnerZoom,
      shellCamEnabled: this.shellCamEnabled,
      slowMoEnabled: this.slowMoEnabled,
      muted: this.audio.isMuted(),
      dockOpen: this.dockOpen,
      classSwitcherOpen: this.classSwitcherOpen,
      barrelHeat: u.barrelHeat,
      mgHeat: this.mgHeat,
      smokeCooldown: this.smokeCooldown,
      smokeMaxCooldown: this.smokeMaxCooldown,
      smokeActive: this.smokeActiveTimer > 0,
      repairCooldown: this.repairCooldown,
      repairMaxCooldown: this.repairMaxCooldown,
      repairProgress:
        this.repairActiveTimer > 0
          ? Math.max(0.02, Math.min(1, 1 - this.repairActiveTimer / this.repairDuration))
          : 0,
      artilleryCooldown: this.artilleryCooldown,
      artilleryMaxCooldown: this.artilleryMaxCooldown,
      inShellCam: this.shellCamActive,
      lastImpactType: this.lastImpactType,
      hitBanner: this.hitBanner,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;
    this.elapsed += rawDt;

    // Trauma, incoming hit flash, threat direction timer & kill streak combo decay
    this.trauma = Math.max(0, this.trauma - rawDt * 1.9);
    this.damageFlash = Math.max(0, this.damageFlash - rawDt * 2.0);
    if (this.threatTimer > 0) {
      this.threatTimer -= rawDt;
      if (this.threatTimer <= 0) {
        this.threatAngleDeg = null;
        this.lastAttackerLabel = "";
      }
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= rawDt;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.comboCount = 0;
      }
    }

    // Hit banner decay
    if (this.hitBannerTimer > 0) {
      this.hitBannerTimer -= rawDt;
      if (this.hitBannerTimer <= 0) {
        this.hitBanner = null;
        this.emitHud();
      }
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
    } else if (this.phase !== "paused") {
      const liveProj = this.effects.getLatestProjectile();
      const timeScale =
        this.shellCamActive && liveProj
          ? 0.24
          : this.slowMoEnabled
            ? 0.35
            : 1.0;
      const simDt = rawDt * timeScale;
      const u = this.activeUnit;

      // Handle brief auto-switch to next alive crew tank after knockout (when playing tank in non-air mode)
      if (
        this.phase === "playing" &&
        this.mode === "battle" &&
        this.battleSubMode !== "air" &&
        this.selectedClass === "tank" &&
        this.aircraftMode === "none" &&
        !u.alive &&
        this.autoSwitchTimer > 0
      ) {
        this.autoSwitchTimer -= rawDt;
        if (this.autoSwitchTimer <= 0) {
          const nextAlive = TANK_ORDER.find((tid) => this.fleet[tid].alive);
          if (nextAlive) {
            this.selectTank(nextAlive);
          } else {
            this.setPhase("defeat");
          }
        }
      }

      // Respawn player fighter jet cleanly in air mode after shot down
      if (this.phase === "playing" && this.mode === "battle" && this.airRespawnTimer > 0) {
        this.airRespawnTimer -= rawDt;
        if (this.airRespawnTimer <= 0) {
          const jSpec = JET_SPECS[this.selectedJetId];
          this.aircraftMode = "pilot";
          this.aircraftState = createAircraftState(0, 92, 340, 0, 0, -48, 999, jSpec.maxBombs, this.selectedJetId);
          this.aircraftRig = this.jetRigs[this.selectedJetId];
          this.aircraftRig.root.visible = true;
          this.aircraftRig.setBombsVisible(jSpec.maxBombs);
          this.aircraftRig.setMissilesVisible(jSpec.maxMissiles);
          this.bombTargetRing.visible = true;
          this.camInit = false;
          this.showHitBanner("air", `${jSpec.labelFa} مجدداً به آسمان بازگشت!`, "JET RESPAWNED", 2.0);
        }
      }

      // Build reusable collision array containing world + parked tanks + enemies
      this._activeCollidersBuf.length = 0;
      for (let i = 0; i < this.world.colliders.length; i++) {
        this._activeCollidersBuf.push(this.world.colliders[i]);
      }
      for (const tid of TANK_ORDER) {
        if (tid !== this.activeTankId) {
          this._activeCollidersBuf.push(this.fleet[tid].collider);
        }
      }
      for (let i = 0; i < this.enemies.length; i++) {
        this._activeCollidersBuf.push(this.enemies[i].collider);
      }

      if (this.phase === "playing") {
        // Reload cooldown & barrel cooling across all player vehicles + wreck smoke
        for (const tid of TANK_ORDER) {
          const unit = this.fleet[tid];
          if (unit.reloadTimer > 0) {
            unit.reloadTimer -= simDt;
            if (unit.reloadTimer <= 0) {
              unit.reloadTimer = 0;
              if (tid === this.activeTankId && unit.alive) this.audio.playReloadReady();
            }
          }
          unit.barrelHeat = Math.max(0, unit.barrelHeat - simDt * 0.11);
          if (!unit.alive) {
            unit.smokeTimer += simDt;
            if (unit.smokeTimer >= 0.14) {
              unit.smokeTimer = 0;
              this._v1.set(unit.state.x, groundHeightAt(unit.state.x, unit.state.z) + 2.3, unit.state.z);
              this.effects.spawnExhaustSmoke(this._v1, 1.0);
            }
          }
        }

        const groundTankControl = this.selectedClass === "tank" && this.aircraftMode === "none";

        // Tactical ability cooldowns, repair progress, coaxial 12.7mm MG & pending artillery shells
        this.smokeCooldown = Math.max(0, this.smokeCooldown - rawDt);
        this.smokeActiveTimer = Math.max(0, this.smokeActiveTimer - rawDt);
        this.repairCooldown = Math.max(0, this.repairCooldown - rawDt);
        this.artilleryCooldown = Math.max(0, this.artilleryCooldown - rawDt);
        this.mgCooldown = Math.max(0, this.mgCooldown - rawDt);
        const mgInputActive = groundTankControl && u.alive && (this.keysHeld.has("KeyQ") || this.mgHeldFromUi);
        if (mgInputActive && !this.mgOverheated) {
          if (this.mgCooldown <= 0) this.fireCoaxialMg();
        } else {
          this.mgHeat = Math.max(0, this.mgHeat - rawDt * (this.mgOverheated ? 0.28 : 0.36));
          if (this.mgOverheated && this.mgHeat <= 0.15) {
            this.mgOverheated = false;
          }
        }

        if (this.repairActiveTimer > 0 && u.alive) {
          this.repairActiveTimer -= rawDt;
          if (this.repairActiveTimer <= 0) {
            this.repairActiveTimer = 0;
            const healAmt = Math.round(u.spec.maxHp * 0.45);
            u.hp = Math.min(u.spec.maxHp, u.hp + healAmt);
            u.barrelHeat = 0;
            this.mgHeat = 0;
            this.mgOverheated = false;
            this.audio.playRepairChime(true);
            this.showHitBanner("tactical", `تعمیر کامل شد (+${healAmt} زره)`, "FIELD REPAIR COMPLETE", 2.1);
            this.emitHud();
          }
        }

        for (let a = this.pendingArtillery.length - 1; a >= 0; a--) {
          const shell = this.pendingArtillery[a];
          shell.delay -= simDt;
          if (!shell.whistled && shell.delay <= 0.6) {
            shell.whistled = true;
            this.audio.playArtilleryWhistle();
          }
          if (shell.delay <= 0) {
            this.pendingArtillery.splice(a, 1);
            const ay = groundHeightAt(shell.x, shell.z);
            this._v1.set(shell.x, ay + 0.45, shell.z);
            this._v2.set(0, 1, 0);
            this.effects.spawnImpact(this._v1, this._v2, AMMO_SPECS.he, "prop");
            const distP = Math.hypot(shell.x - u.state.x, shell.z - u.state.z);
            this.audio.playImpact("prop", "he", Math.max(18, distP * 0.7));
            this.trauma = Math.min(1, this.trauma + Math.max(0.18, 0.75 - distP / 95));

            let artyKills = 0;
            for (let e = 0; e < this.enemies.length; e++) {
              const bot = this.enemies[e];
              if (!bot.alive) continue;
              const d = Math.hypot(bot.state.x - shell.x, bot.state.z - shell.z);
              if (d <= 24) {
                const dmg = Math.round(145 * (1 - (d / 24) * 0.55));
                bot.hp = Math.max(0, bot.hp - dmg);
                if (bot.hp <= 0) {
                  bot.alive = false;
                  this.kills++;
                  const reward = bot.isCommander ? 270 : 150;
                  this.scoreSp += reward;
                  this.enemyTickets = Math.max(0, this.enemyTickets - (bot.isCommander ? 110 : 75));
                  this.recordTdmKill("ally");
                  artyKills++;
                  this._v3.set(bot.state.x, groundHeightAt(bot.state.x, bot.state.z), bot.state.z);
                  this.effects.spawnAmmoRackExplosion(this._v3);
                  this.pushKillFeed(`توپخانه ⟵ ${bot.spec.code} (+${reward} SP)`, "ally");
                  this.registerPlayerKill("ARTILLERY STRIKE");
                  this.syncEnemyTransform(bot);
                }
              }
            }
            for (let infIdx = 0; infIdx < this.infantryUnits.length; infIdx++) {
              const iu = this.infantryUnits[infIdx];
              if (!iu.state.alive || iu.state.team !== "enemy") continue;
              if (Math.hypot(iu.state.x - shell.x, iu.state.z - shell.z) <= 22) {
                iu.state.hp = 0;
                iu.state.alive = false;
                iu.collider.height = -10;
                this.scoreSp += 35;
                iu.rig.syncPose(iu.state, this.elapsed);
              }
            }
            if (artyKills > 0) {
              this.showHitBanner("kill", `آتش توپخانه ${artyKills} دشمن را منهدم کرد!`, "ARTILLERY KILL", 2.6);
              this.checkWaveAdvance();
            }
          }
        }

        // Enemy Incoming Artillery Barrages (Wave 2-3 excitement!)
        if (this.mode === "battle" && (this.wave >= 2 || this.captureZones.some((z) => z.owner === "enemy"))) {
          this.enemyArtyTimer -= simDt;
          if (this.enemyArtyTimer <= 0) {
            this.enemyArtyTimer = Math.max(16, 25 - this.wave * 2.5);
            const targetX = u.alive ? u.state.x + (Math.random() - 0.5) * 26 : 0;
            const targetZ = u.alive ? u.state.z + (Math.random() - 0.5) * 26 : -48;
            this.audio.playIncomingWarning();
            this.pushKillFeed("هشدار! رگبار توپخانه دشمن در حال فرود", "enemy");
            this.showHitBanner("damage", "هشدار! آتش توپخانه دشمن در راه است", "INCOMING ENEMY ARTILLERY", 2.6);
            for (let k = 0; k < 3; k++) {
              const ang = (k / 3) * Math.PI * 2 + Math.random() * 0.7;
              const rad = 4 + Math.random() * 10;
              const sx = targetX + Math.cos(ang) * rad;
              const sz = targetZ + Math.sin(ang) * rad;
              const ring = new THREE.Mesh(this.enemyArtyRingGeo, this.enemyArtyRingMat);
              ring.position.set(sx, groundHeightAt(sx, sz) + 0.25, sz);
              this.scene.add(ring);
              this.enemyArtilleryDrops.push({
                delay: 2.3 + k * 0.65,
                x: sx,
                z: sz,
                whistled: false,
                ring,
              });
            }
          }
        }
        for (let ea = this.enemyArtilleryDrops.length - 1; ea >= 0; ea--) {
          const drop = this.enemyArtilleryDrops[ea];
          drop.delay -= simDt;
          const pulse = 0.85 + Math.sin(this.elapsed * 18) * 0.2;
          drop.ring.scale.setScalar(pulse);
          if (!drop.whistled && drop.delay <= 0.6) {
            drop.whistled = true;
            this.audio.playArtilleryWhistle();
          }
          if (drop.delay <= 0) {
            this.scene.remove(drop.ring);
            this.enemyArtilleryDrops.splice(ea, 1);
            const ay = groundHeightAt(drop.x, drop.z);
            this._v1.set(drop.x, ay + 0.45, drop.z);
            this._v2.set(0, 1, 0);
            this.effects.spawnImpact(this._v1, this._v2, AMMO_SPECS.he, "prop");
            const distP = Math.hypot(drop.x - u.state.x, drop.z - u.state.z);
            this.audio.playImpact("prop", "he", Math.max(20, distP * 0.65));
            this.trauma = Math.min(1, this.trauma + Math.max(0.12, 0.55 - distP / 85));
            for (const tid of TANK_ORDER) {
              const fu = this.fleet[tid];
              if (!fu.alive) continue;
              const d = Math.hypot(fu.state.x - drop.x, fu.state.z - drop.z);
              if (d < 15) {
                const dmg = Math.round(28 * (1 - d / 16));
                fu.hp = Math.max(1, fu.hp - dmg);
                if (tid === this.activeTankId) {
                  this.damageFlash = Math.min(1, this.damageFlash + 0.65);
                }
              }
            }
          }
        }

        // Input buffer fire (tank only when in ground tank control)
        if (groundTankControl) {
          if (this.fireBuffered > 0) this.fireBuffered -= rawDt;
          if (this.pointerDown && u.alive && u.reloadTimer <= 0 && this.cameraMode !== "orbit") {
            this.fireBuffered = 0.05;
          }
          if (this.fireBuffered > 0 && u.alive && u.reloadTimer <= 0) {
            this.fireBuffered = 0;
            this.executeShot();
          }
        }

        // Tank hull kinematics using active tank's physical profile when player controls tank
        const driveInput =
          u.alive && groundTankControl
            ? {
                forward: this.keysHeld.has("KeyW") || this.keysHeld.has("ArrowUp"),
                backward: this.keysHeld.has("KeyS") || this.keysHeld.has("ArrowDown"),
                left: this.keysHeld.has("KeyA") || this.keysHeld.has("ArrowLeft"),
                right: this.keysHeld.has("KeyD") || this.keysHeld.has("ArrowRight"),
                boost: this.keysHeld.has("ShiftLeft") || this.keysHeld.has("ShiftRight"),
              }
            : { forward: false, backward: false, left: false, right: false, boost: false };

        if (groundTankControl || this.mode !== "battle") {
          stepTankKinematics(u.state, driveInput, simDt, this._activeCollidersBuf, u.spec);
        }

        // Tank track crushing of destructible supply crates & fuel barrels on drive contact!
        if (groundTankControl && u.alive && Math.abs(u.state.speed) > 0.6) {
          for (let c = 0; c < this.world.colliders.length; c++) {
            const col = this.world.colliders[c];
            if (!col.destructible || col.height <= 0.1) continue;
            if (Math.hypot(col.x - u.state.x, col.z - u.state.z) < 2.85) {
              const res = this.world.hitTarget(col.id);
              if (res === "prop") {
                this._v1.set(col.x, groundHeightAt(col.x, col.z) + 0.6, col.z);
                this._v2.set(0, 1, 0);
                this.effects.spawnImpact(this._v1, this._v2, AMMO_SPECS.he, "prop");
                this.audio.playImpact("prop", "he", 8);
                this.scoreSp += 10;
              }
            }
          }
        }

        // Autonomous moving Allied Squad AI in battle mode (also controls all 6 tanks when player pilots Heli/Jet/Commando!)
        for (const tid of TANK_ORDER) {
          if (groundTankControl && tid === this.activeTankId) continue;
          const ally = this.fleet[tid];
          if (this.mode !== "battle" || !ally.alive) {
            stepTankKinematics(
              ally.state,
              { forward: false, backward: false, left: false, right: false, boost: false },
              simDt,
              [],
              ally.spec
            );
            continue;
          }

          // Nearest alive enemy as combat target
          let targetEnemy: EnemyBotUnit | null = null;
          let bestEDist = Infinity;
          for (let e = 0; e < this.enemies.length; e++) {
            const eb = this.enemies[e];
            if (!eb.alive) continue;
            const d = Math.hypot(eb.state.x - ally.state.x, eb.state.z - ally.state.z);
            if (d < bestEDist) {
              bestEDist = d;
              targetEnemy = eb;
            }
          }

          // Assigned capture zone objective (prefer uncaptured zone!)
          let zoneDef = CAPTURE_ZONES.find((cz) => cz.id === ally.mem.assignedZone) ?? CAPTURE_ZONES[1];
          const zSnap = this.captureZones.find((cz) => cz.id === zoneDef.id);
          if (zSnap && zSnap.owner === "ally") {
            const needed = CAPTURE_ZONES.find((cz) => {
              const s = this.captureZones.find((cs) => cs.id === cz.id);
              return s && s.owner !== "ally";
            });
            if (needed) zoneDef = needed;
          }

          this._botCollidersBuf.length = 0;
          for (let c = 0; c < this.world.colliders.length; c++) {
            this._botCollidersBuf.push(this.world.colliders[c]);
          }
          for (const otid of TANK_ORDER) {
            if (otid !== tid && this.fleet[otid].alive) this._botCollidersBuf.push(this.fleet[otid].collider);
          }
          for (let e = 0; e < this.enemies.length; e++) {
            if (this.enemies[e].alive) this._botCollidersBuf.push(this.enemies[e].collider);
          }

          const tx = targetEnemy ? targetEnemy.state.x : zoneDef.x;
          const tz = targetEnemy ? targetEnemy.state.z : zoneDef.z;
          const decision = computeBotDecision(
            ally.state,
            ally.spec,
            ally.mem,
            tx,
            tz,
            simDt,
            Math.random,
            zoneDef.x,
            zoneDef.z,
            122
          );
          stepTankKinematics(ally.state, decision.drive, simDt, this._botCollidersBuf, ally.spec);

          const distToT = Math.hypot(tx - ally.state.x, tz - ally.state.z);
          const tH = groundHeightAt(tx, tz) + 1.45;
          const aH = groundHeightAt(ally.state.x, ally.state.z) + 2.0;
          const allyAmmo = this.getEffectiveAmmoSpec("apfsds", ally.spec);
          const allyPitch = solveBallisticPitch(
            Math.max(6, distToT - ally.spec.barrelLengthFromPivot),
            tH - aH,
            allyAmmo
          );
          stepTurretAim(ally.state, decision.targetYaw, allyPitch, simDt, ally.spec);

          if (decision.wantFire && targetEnemy) {
            this.fireAllyShot(ally);
          }
        }

        // Independent turret aiming with exact ballistic gravity solve & hull-slope tilt compensation
        if (u.alive && groundTankControl && this.cameraMode !== "orbit") {
          this.updateAimRaycast();
          u.rig.root.updateMatrixWorld(true);
          u.rig.gunPivot.getWorldPosition(this._pivotPos);
          const dx = this.aimWorldPoint.x - this._pivotPos.x;
          const dy = this.aimWorldPoint.y - this._pivotPos.y;
          const dz = this.aimWorldPoint.z - this._pivotPos.z;
          const distFromPivot = Math.hypot(dx, dz);
          const flightDist = Math.max(4, distFromPivot - u.spec.barrelLengthFromPivot);
          const worldYaw = Math.atan2(-dx, -dz);
          const spec = this.getEffectiveAmmoSpec(this.ammo, u.spec);
          const worldPitch = solveBallisticPitch(flightDist, dy, spec);

          this._desiredDir.set(
            -Math.sin(worldYaw) * Math.cos(worldPitch),
            Math.sin(worldPitch),
            -Math.cos(worldYaw) * Math.cos(worldPitch)
          );
          u.rig.bodyGroup.getWorldQuaternion(this._bodyWorldQuat);
          this._invBodyWorldQuat.copy(this._bodyWorldQuat).invert();
          this._localDir.copy(this._desiredDir).applyQuaternion(this._invBodyWorldQuat);

          const localRelYaw = Math.atan2(-this._localDir.x, -this._localDir.z);
          const localHoriz = Math.hypot(this._localDir.x, this._localDir.z);
          const targetTurretYaw = wrapAngle(u.state.yaw + localRelYaw);
          const targetBarrelPitch = Math.atan2(this._localDir.y, localHoriz);
          stepTurretAim(u.state, targetTurretYaw, targetBarrelPitch, simDt, u.spec);
        } else if (u.alive && groundTankControl && this.cameraMode === "orbit" && this.keysHeld.has("KeyZ")) {
          stepTurretAim(u.state, u.state.turretYaw + u.spec.turretTraverseSpeed * simDt, u.state.barrelPitch, simDt, u.spec);
        }

        // Physical whipping antenna spring dynamics
        const accel = (u.state.speed - u.prevSpeed) / Math.max(simDt, 1e-4);
        u.prevSpeed = u.state.speed;
        const targetAntP = THREE.MathUtils.clamp(-accel * 0.02 + u.state.speed * 0.015, -0.38, 0.38);
        const targetAntR = THREE.MathUtils.clamp(u.state.turnRate * 0.2, -0.28, 0.28);
        u.antennaPitchVel += ((targetAntP - u.antennaPitch) * 28 - u.antennaPitchVel * 4.5) * simDt;
        u.antennaPitch += u.antennaPitchVel * simDt;
        u.antennaRollVel += ((targetAntR - u.antennaRoll) * 28 - u.antennaRollVel * 4.5) * simDt;
        u.antennaRoll += u.antennaRollVel * simDt;

        // Track tread decals on desert sand
        const movedDist = Math.hypot(u.state.x - u.lastTrackX, u.state.z - u.lastTrackZ);
        if (movedDist > 0.85) {
          this.effects.spawnTrackMark(u.state.x, u.state.z, u.state.yaw);
          u.lastTrackX = u.state.x;
          u.lastTrackZ = u.state.z;
          this.trackMarkDist += movedDist;
        }

        // Subtle diesel exhaust plumes from twin rear ports
        this.exhaustAccum += simDt;
        const load = Math.abs(u.state.throttleInput) + Math.abs(u.state.speed) / 14;
        if (u.alive && this.exhaustAccum >= (load > 0.2 ? 0.14 : 0.42)) {
          this.exhaustAccum = 0;
          u.rig.exhaustLeft.getWorldPosition(this._v1);
          this.effects.spawnExhaustSmoke(this._v1, Math.min(1, load));
          u.rig.exhaustRight.getWorldPosition(this._v2);
          this.effects.spawnExhaustSmoke(this._v2, Math.min(1, load));
        }

        // Update enemy bots, capture zones, and tickets in battle mode
        if (this.mode === "battle") {
          for (let i = 0; i < this.enemies.length; i++) {
            const bot = this.enemies[i];
            bot.barrelHeat = Math.max(0, bot.barrelHeat - simDt * 0.1);
            if (!bot.alive) {
              stepTankKinematics(
                bot.state,
                { forward: false, backward: false, left: false, right: false, boost: false },
                simDt,
                [],
                bot.spec
              );
              bot.smokeTimer += simDt;
              if (bot.smokeTimer >= 0.16) {
                bot.smokeTimer = 0;
                this._v1.set(bot.state.x, groundHeightAt(bot.state.x, bot.state.z) + 2.35, bot.state.z);
                this.effects.spawnExhaustSmoke(this._v1, 1.0);
              }
              this.syncEnemyTransform(bot);
              continue;
            }

            // Pick nearest alive ally (player OR autonomous allied tank!)
            let bestAlly: TankFleetUnit | null = null;
            let bestDist = Infinity;
            for (const tid of TANK_ORDER) {
              const cand = this.fleet[tid];
              if (!cand.alive) continue;
              const d = Math.hypot(cand.state.x - bot.state.x, cand.state.z - bot.state.z);
              if (d < bestDist) {
                bestDist = d;
                bestAlly = cand;
              }
            }
            const targetUnit = bestAlly ?? u;

            const zoneDef = CAPTURE_ZONES.find((cz) => cz.id === bot.mem.assignedZone) ?? CAPTURE_ZONES[1];

            // Build collision array excluding self
            this._botCollidersBuf.length = 0;
            for (let c = 0; c < this.world.colliders.length; c++) {
              this._botCollidersBuf.push(this.world.colliders[c]);
            }
            for (const tid of TANK_ORDER) {
              if (this.fleet[tid].alive) this._botCollidersBuf.push(this.fleet[tid].collider);
            }
            for (let j = 0; j < this.enemies.length; j++) {
              if (i !== j && this.enemies[j].alive) this._botCollidersBuf.push(this.enemies[j].collider);
            }

            const decision = computeBotDecision(
              bot.state,
              bot.spec,
              bot.mem,
              targetUnit.state.x,
              targetUnit.state.z,
              simDt,
              Math.random,
              zoneDef.x,
              zoneDef.z,
              175
            );
            stepTankKinematics(bot.state, decision.drive, simDt, this._botCollidersBuf, bot.spec);

            // Aim bot turret with ballistic gravity compensation toward chosen ally
            const dx = targetUnit.state.x - bot.state.x;
            const dz = targetUnit.state.z - bot.state.z;
            const dist = Math.hypot(dx, dz);
            const targetH = groundHeightAt(targetUnit.state.x, targetUnit.state.z) + 1.45;
            const botH = groundHeightAt(bot.state.x, bot.state.z) + 2.0;
            const botAmmo = this.getEffectiveAmmoSpec("apfsds", bot.spec);
            const botPitch = solveBallisticPitch(Math.max(6, dist - bot.spec.barrelLengthFromPivot), targetH - botH, botAmmo);
            stepTurretAim(bot.state, decision.targetYaw, botPitch, simDt, bot.spec);

            this.syncEnemyTransform(bot);

            if (decision.wantFire && targetUnit.alive) {
              this.fireEnemyShot(bot);
            }
          }

          // Update 3D Infantry Squads, Rifle Fire, RPG Launchers & Tank Tread Crushing
          const allTanksPos: Array<{ x: number; z: number }> = [];
          for (const tid of TANK_ORDER) {
            if (this.fleet[tid].alive) allTanksPos.push({ x: this.fleet[tid].state.x, z: this.fleet[tid].state.z });
          }
          for (let e = 0; e < this.enemies.length; e++) {
            if (this.enemies[e].alive) allTanksPos.push({ x: this.enemies[e].state.x, z: this.enemies[e].state.z });
          }

          for (let i = 0; i < this.infantryUnits.length; i++) {
            const iu = this.infantryUnits[i];
            const st = iu.state;

            // Player or allied tank treads crush enemy soldiers on direct contact!
            if (st.alive && st.team === "enemy") {
              for (const tid of TANK_ORDER) {
                const allyU = this.fleet[tid];
                if (!allyU.alive || Math.abs(allyU.state.speed) < 0.8) continue;
                if (Math.hypot(st.x - allyU.state.x, st.z - allyU.state.z) < 2.65) {
                  st.hp = 0;
                  st.alive = false;
                  iu.collider.height = -10;
                  if (tid === this.activeTankId) {
                    this.scoreSp += 35;
                    this.pushKillFeed("زیر گرفتن پیاده‌نظام دشمن (+35 SP)", "ally");
                    this.registerPlayerKill("TREAD CRUSH");
                  }
                  this.audio.playImpact("prop", "he", 12);
                  break;
                }
              }
            }

            if (!st.alive) {
              iu.rig.syncPose(st, this.elapsed);
              continue;
            }

            // Pick nearest enemy tank & nearest enemy soldier
            let nearestTank: { id: string; x: number; z: number; vx: number; vz: number } | null = null;
            let bestTDist = Infinity;
            if (st.team === "ally") {
              for (let e = 0; e < this.enemies.length; e++) {
                const eb = this.enemies[e];
                if (!eb.alive) continue;
                const d = Math.hypot(eb.state.x - st.x, eb.state.z - st.z);
                if (d < bestTDist) {
                  bestTDist = d;
                  nearestTank = {
                    id: eb.id,
                    x: eb.state.x,
                    z: eb.state.z,
                    vx: -Math.sin(eb.state.yaw) * eb.state.speed,
                    vz: -Math.cos(eb.state.yaw) * eb.state.speed,
                  };
                }
              }
            } else {
              for (const tid of TANK_ORDER) {
                const fu = this.fleet[tid];
                if (!fu.alive) continue;
                const d = Math.hypot(fu.state.x - st.x, fu.state.z - st.z);
                if (d < bestTDist) {
                  bestTDist = d;
                  nearestTank = {
                    id: `tank-${tid}`,
                    x: fu.state.x,
                    z: fu.state.z,
                    vx: -Math.sin(fu.state.yaw) * fu.state.speed,
                    vz: -Math.cos(fu.state.yaw) * fu.state.speed,
                  };
                }
              }
            }

            let nearestSoldier: { id: string; x: number; z: number } | null = null;
            let bestSDist = Infinity;
            for (let j = 0; j < this.infantryUnits.length; j++) {
              const other = this.infantryUnits[j].state;
              if (!other.alive || other.team === st.team) continue;
              const d = Math.hypot(other.x - st.x, other.z - st.z);
              if (d < bestSDist) {
                bestSDist = d;
                nearestSoldier = { id: other.id, x: other.x, z: other.z };
              }
            }
            if (
              st.team === "enemy" &&
              this.selectedClass === "infantry" &&
              this.aircraftMode === "none" &&
              this.commandoState.alive
            ) {
              const dc = Math.hypot(this.commandoState.x - st.x, this.commandoState.z - st.z);
              if (dc < bestSDist) {
                bestSDist = dc;
                nearestSoldier = { id: "player-commando", x: this.commandoState.x, z: this.commandoState.z };
              }
            }

            const infRes = stepInfantryUnit(st, nearestTank, nearestSoldier, allTanksPos, simDt);
            iu.collider.x = st.x;
            iu.collider.z = st.z;
            iu.collider.baseY = st.y;
            iu.collider.height = 1.95;
            iu.rig.syncPose(st, this.elapsed);

            const distToPlayer = Math.hypot(st.x - u.state.x, st.z - u.state.z);

            if (infRes.fireTracer) {
              const tr = infRes.fireTracer;
              this._v1.set(tr.fromX, tr.fromY, tr.fromZ);
              this._v2.set(tr.toX, tr.toY, tr.toZ);
              this.effects.spawnTracerLine(
                this._v1,
                this._v2,
                st.team === "ally" ? 0x65f0a2 : 0xff7043,
                0.28,
                0.15
              );
              if (distToPlayer < 95) {
                this.audio.playInfantryShot(distToPlayer);
              }
              if (tr.damage > 0) {
                if (tr.targetKind === "infantry") {
                  if (tr.targetId === "player-commando" && this.commandoState.alive) {
                    const dmg = Math.max(3, Math.round(tr.damage * 0.45));
                    this.commandoState.hp = Math.max(0, this.commandoState.hp - dmg);
                    this.damageFlash = Math.min(1, this.damageFlash + 0.45);
                    if (this.commandoState.hp <= 0) {
                      this.commandoState.alive = false;
                      this.commandoDeadTimer = 2.2;
                      this.allyTickets = Math.max(0, this.allyTickets - 25);
                      this.recordTdmKill("enemy");
                      this.showHitBanner("damage", "کماندو مجروح شد · بازگشت به خط مقدم...", "RESPAWNING", 2.1);
                    }
                  } else {
                    const targetUnit = this.infantryUnits.find((x) => x.state.id === tr.targetId && x.state.alive);
                    if (targetUnit) {
                      targetUnit.state.hp = Math.max(0, targetUnit.state.hp - tr.damage);
                      if (targetUnit.state.hp <= 0) {
                        targetUnit.state.alive = false;
                        targetUnit.collider.height = -10;
                        targetUnit.rig.syncPose(targetUnit.state, this.elapsed);
                      }
                    }
                  }
                } else if (tr.targetKind === "tank" && tr.targetId.startsWith("tank-")) {
                  const tid = tr.targetId.replace("tank-", "") as TankId;
                  const fu = this.fleet[tid];
                  if (fu && fu.alive && fu.hp > 5) fu.hp -= 1;
                }
              }
            }

            if (infRes.fireRpg && this.rpgRockets.length < 8) {
              const r = infRes.fireRpg;
              const mesh = this.infantryAssets.createRocketMesh();
              mesh.position.set(r.fromX, r.fromY, r.fromZ);
              this.scene.add(mesh);
              this.rpgRockets.push({
                active: true,
                team: st.team,
                x: r.fromX,
                y: r.fromY,
                z: r.fromZ,
                vx: r.vx,
                vy: r.vy,
                vz: r.vz,
                age: 0,
                mesh,
                trailTimer: 0,
              });
              if (distToPlayer < 130) {
                this.audio.playRpgLaunch(distToPlayer);
              }
            }
          }

          // Update flying RPG anti-tank rockets
          for (let r = this.rpgRockets.length - 1; r >= 0; r--) {
            const rk = this.rpgRockets[r];
            rk.age += simDt;
            rk.vy -= 9.5 * simDt;
            rk.x += rk.vx * simDt;
            rk.y += rk.vy * simDt;
            rk.z += rk.vz * simDt;
            rk.mesh.position.set(rk.x, rk.y, rk.z);
            rk.mesh.lookAt(rk.x + rk.vx, rk.y + rk.vy, rk.z + rk.vz);

            rk.trailTimer += simDt;
            if (rk.trailTimer >= 0.045) {
              rk.trailTimer = 0;
              this._v1.set(rk.x, rk.y, rk.z);
              this.effects.spawnExhaustSmoke(this._v1, 0.7);
            }

            let exploded = rk.age > 3.6 || rk.y <= groundHeightAt(rk.x, rk.z) + 0.15;
            if (!exploded) {
              if (rk.team === "enemy") {
                for (const tid of TANK_ORDER) {
                  const fu = this.fleet[tid];
                  if (!fu.alive) continue;
                  const gh = driveSurfaceHeightAt(fu.state.x, fu.state.z);
                  if (Math.hypot(rk.x - fu.state.x, rk.z - fu.state.z) < 2.9 && rk.y < gh + 3.0) {
                    exploded = true;
                    const dmg = tid === this.activeTankId ? 18 : 14;
                    fu.hp = Math.max(0, fu.hp - dmg);
                    if (tid === this.activeTankId) {
                      this.damageFlash = 0.85;
                      this.trauma = Math.min(1, this.trauma + 0.42);
                      this.showHitBanner("damage", `اصابت موشک RPG! (-${dmg})`, "ANTI-TANK RPG HIT", 1.8);
                    }
                    if (fu.hp <= 0) {
                      fu.alive = false;
                      this.allyTickets = Math.max(0, this.allyTickets - 45);
                      this.recordTdmKill("enemy");
                      if (tid === this.activeTankId) {
                        const nextAlive = TANK_ORDER.find((id) => this.fleet[id].alive);
                        if (nextAlive) this.autoSwitchTimer = 1.15;
                        else this.setPhase("defeat");
                      }
                    }
                    break;
                  }
                }
              } else {
                for (let e = 0; e < this.enemies.length; e++) {
                  const bot = this.enemies[e];
                  if (!bot.alive) continue;
                  const gh = driveSurfaceHeightAt(bot.state.x, bot.state.z);
                  if (Math.hypot(rk.x - bot.state.x, rk.z - bot.state.z) < 3.0 && rk.y < gh + 3.1) {
                    exploded = true;
                    bot.hp = Math.max(0, bot.hp - 24);
                    if (bot.hp <= 0) {
                      bot.alive = false;
                      this.kills++;
                      this.enemyTickets = Math.max(0, this.enemyTickets - 75);
                      this.recordTdmKill("ally");
                      this.pushKillFeed(`جوخه RPG یار ⟵ ${bot.spec.code}`, "ally");
                      this.syncEnemyTransform(bot);
                      this.checkWaveAdvance();
                    }
                    break;
                  }
                }
              }
            }

            if (exploded) {
              this.scene.remove(rk.mesh);
              this.rpgRockets.splice(r, 1);
              this._v1.set(rk.x, Math.max(groundHeightAt(rk.x, rk.z) + 0.2, rk.y), rk.z);
              this._v2.set(0, 1, 0);
              this.effects.spawnImpact(this._v1, this._v2, AMMO_SPECS.inc, "prop");
              const d = Math.hypot(rk.x - u.state.x, rk.z - u.state.z);
              if (d < 110) this.audio.playImpact("prop", "he", Math.max(16, d));
            }
          }

          // Step Capture Zones A / B / C (including infantry squad & playable Commando!)
          this._zoneAlliesBuf.length = 0;
          for (const tid of TANK_ORDER) {
            if (this.fleet[tid].alive) {
              this._zoneAlliesBuf.push({ x: this.fleet[tid].state.x, z: this.fleet[tid].state.z });
            }
          }
          if (this.selectedClass === "infantry" && this.aircraftMode === "none" && this.commandoState.alive) {
            this._zoneAlliesBuf.push({ x: this.commandoState.x, z: this.commandoState.z });
          }
          this._zoneEnemiesBuf.length = 0;
          for (let e = 0; e < this.enemies.length; e++) {
            if (this.enemies[e].alive) {
              this._zoneEnemiesBuf.push({ x: this.enemies[e].state.x, z: this.enemies[e].state.z });
            }
          }
          for (let i = 0; i < this.infantryUnits.length; i++) {
            const inf = this.infantryUnits[i].state;
            if (!inf.alive) continue;
            if (inf.team === "ally") this._zoneAlliesBuf.push({ x: inf.x, z: inf.z });
            else this._zoneEnemiesBuf.push({ x: inf.x, z: inf.z });
          }
          const flips = stepCaptureZones(this.captureZones, this._zoneAlliesBuf, this._zoneEnemiesBuf, simDt);
          for (let f = 0; f < flips.length; f++) {
            const ev = flips[f];
            if (ev.newOwner === "ally") {
              this.scoreSp += 120;
              this.audio.playCaptureChime(true);
              this.pushKillFeed(`نقطه ${ev.id} به کنترل خودی درآمد (+120 SP)`, "ally");
              this.showHitBanner("capture", `نقطه ${ev.id} تصرف شد! (+120 SP)`, `ZONE ${ev.id} SECURED`, 2.6);
            } else {
              this.audio.playCaptureChime(false);
              this.pushKillFeed(`نقطه ${ev.id} توسط دشمن اشغال شد`, "enemy");
              this.showHitBanner("damage", `نقطه ${ev.id} به دست دشمن افتاد`, `ZONE ${ev.id} LOST`, 2.2);
            }
          }
          this.world.setZoneVisuals(this.captureZones);

          // Ticket drain based on zone control differential (skipped in TDM mode!)
          if (this.battleSubMode !== "tdm") {
            this.ticketDrainAccum += simDt;
            if (this.ticketDrainAccum >= 0.5) {
              let allyZones = 0;
              let enemyZones = 0;
              for (let z = 0; z < this.captureZones.length; z++) {
                if (this.captureZones[z].owner === "ally") allyZones++;
                else if (this.captureZones[z].owner === "enemy") enemyZones++;
              }
              if (allyZones > enemyZones) {
                this.enemyTickets = Math.max(0, this.enemyTickets - (allyZones - enemyZones) * 4.5);
              } else if (enemyZones > allyZones) {
                this.allyTickets = Math.max(0, this.allyTickets - (enemyZones - allyZones) * 4.0);
              }
              this.ticketDrainAccum = 0;
              if (this.enemyTickets <= 0) {
                this.setPhase("victory");
              } else if (this.allyTickets <= 0) {
                this.setPhase("defeat");
              }
            }
          }

          // Autonomous Allied Air Support reinforcements (skipped in ground-only mode!)
          if (this.battleSubMode !== "ground") {
            this.allySupportTimer -= simDt;
            if (this.allySupportTimer <= 0) {
              this.allySupportTimer = 20 + Math.random() * 10;
              const aliveEnemies = this.enemies.filter((e) => e.alive);
              if (aliveEnemies.length > 0) {
                const target = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
                target.hp = Math.max(0, target.hp - 95);
                this.audio.playAircraftFlyby();
                this.pushKillFeed(`پشتیبانی هوایی خودی ⟵ ${target.spec.code} را بمباران کرد`, "air");
                if (target.hp <= 0 && target.alive) {
                  target.alive = false;
                  this.enemyTickets = Math.max(0, this.enemyTickets - 85);
                  this.recordTdmKill("ally");
                  this._v3.set(target.state.x, groundHeightAt(target.state.x, target.state.z), target.state.z);
                  this.effects.spawnAmmoRackExplosion(this._v3);
                  this.pushKillFeed(`پشتیبانی هوایی خودی تانک دشمن ${target.spec.code} را منهدم کرد! (+150 SP)`, "ally");
                  this.scoreSp += 150;
                  this.checkWaveAdvance();
                }
              }
            }
          }
        }

        // Update Playable Commando (Infantry class)
        if (this.selectedClass === "infantry" && this.aircraftMode === "none") {
          const cs = this.commandoState;
          if (!cs.alive) {
            this.commandoDeadTimer -= rawDt;
            if (this.commandoDeadTimer <= 0) {
              const rz = this.mode === "battle" ? 215 : 292;
              this.commandoState = createPlayerCommandoState(0, rz, 0);
              this.commandoRpgReloadTimer = 0;
              this.commandoRig.setWeapon(this.commandoState.weapon);
              this.showHitBanner("tactical", "کماندو به خط مقدم بازگشت!", "COMMANDO DEPLOYED", 1.8);
            }
          } else {
            this._activeCollidersBuf.push(this.fleet[this.activeTankId].collider);
            stepPlayerCommando(
              cs,
              {
                forward: this.keysHeld.has("KeyW") || this.keysHeld.has("ArrowUp"),
                backward: this.keysHeld.has("KeyS") || this.keysHeld.has("ArrowDown"),
                left: this.keysHeld.has("KeyA") || this.keysHeld.has("ArrowLeft"),
                right: this.keysHeld.has("KeyD") || this.keysHeld.has("ArrowRight"),
                sprint: !this.commandoAds && (this.keysHeld.has("ShiftLeft") || this.keysHeld.has("ShiftRight")),
                aiming: this.commandoAds,
              },
              this.commandoAimYaw,
              this._activeCollidersBuf,
              simDt
            );
            this.commandoRig.root.position.set(cs.x, cs.y, cs.z);
            this.commandoRig.root.rotation.y = cs.yaw;
            this.commandoRig.updateAnim(simDt, cs.speed, this.commandoAds, this.commandoAimPitch);

            if (this.pointerDown && cs.weapon === "rifle" && cs.fireCooldown <= 0) {
              this.fireCommandoWeapon();
            }
            if (cs.rpgAmmo < 6) {
              this.commandoRpgReloadTimer += rawDt;
              if (this.commandoRpgReloadTimer >= 6.5) {
                this.commandoRpgReloadTimer = 0;
                cs.rpgAmmo = Math.min(6, cs.rpgAmmo + 1);
              }
            }
            this.sunLight.position.set(cs.x - 36, cs.y + 30, cs.z + 24);
            this.sunLight.target.position.set(cs.x, cs.y, cs.z);
            this.sunLight.target.updateMatrixWorld();
          }
        }

        // Update Commando Frag Grenades
        for (let g = this.commandoGrenades.length - 1; g >= 0; g--) {
          const gr = this.commandoGrenades[g];
          gr.age += simDt;
          gr.vy -= 18 * simDt;
          gr.x += gr.vx * simDt;
          gr.y += gr.vy * simDt;
          gr.z += gr.vz * simDt;
          gr.mesh.position.set(gr.x, gr.y, gr.z);
          gr.mesh.rotation.x += simDt * 6;
          gr.mesh.rotation.z += simDt * 5;
          const gh = groundHeightAt(gr.x, gr.z);
          if (gr.y <= gh + 0.16 || gr.age >= 2.1) {
            this.scene.remove(gr.mesh);
            this.commandoGrenades.splice(g, 1);
            this._v1.set(gr.x, Math.max(gh + 0.25, gr.y), gr.z);
            this._v2.set(0, 1, 0);
            this.effects.spawnImpact(this._v1, this._v2, AMMO_SPECS.he, "prop");
            this.audio.playImpact("prop", "he", 16);
            this.trauma = Math.min(1, this.trauma + 0.28);

            let hitAny = false;
            for (let e = 0; e < this.enemies.length; e++) {
              const bot = this.enemies[e];
              if (!bot.alive) continue;
              const d = Math.hypot(bot.state.x - gr.x, bot.state.z - gr.z);
              if (d <= 14) {
                hitAny = true;
                const dmg = Math.round(78 * (1 - (d / 14) * 0.5));
                bot.hp = Math.max(0, bot.hp - dmg);
                if (bot.hp <= 0) {
                  bot.alive = false;
                  this.kills++;
                  const reward = bot.isCommander ? 270 : 150;
                  this.scoreSp += reward;
                  this.enemyTickets = Math.max(0, this.enemyTickets - (bot.isCommander ? 110 : 75));
                  this.recordTdmKill("ally");
                  this._v3.set(bot.state.x, groundHeightAt(bot.state.x, bot.state.z), bot.state.z);
                  this.effects.spawnAmmoRackExplosion(this._v3);
                  this.pushKillFeed(`نارنجک کماندو ⟵ ${bot.spec.code} (+${reward} SP)`, "ally");
                  this.registerPlayerKill("GRENADE KILL");
                  this.syncEnemyTransform(bot);
                  this.checkWaveAdvance();
                }
              }
            }
            for (let infIdx = 0; infIdx < this.infantryUnits.length; infIdx++) {
              const iu = this.infantryUnits[infIdx];
              if (!iu.state.alive || iu.state.team !== "enemy") continue;
              if (Math.hypot(iu.state.x - gr.x, iu.state.z - gr.z) <= 13) {
                iu.state.hp = 0;
                iu.state.alive = false;
                iu.collider.height = -10;
                this.scoreSp += 40;
                hitAny = true;
                iu.rig.syncPose(iu.state, this.elapsed);
              }
            }
            if (hitAny) this.hitsCount++;
          }
        }

        // Update Piloted H-52 Attack Helicopter!
        if (this.aircraftMode === "heli_pilot" && this.helicopterState) {
          const hs = this.helicopterState;
          if (this.selectedClass === "helicopter") {
            hs.timeLeft = 999;
            if (hs.rocketsLeft < 16 || hs.missilesLeft < 4) {
              this.heliRearmTimer += rawDt;
              if (this.heliRearmTimer >= 8.0) {
                this.heliRearmTimer = 0;
                hs.rocketsLeft = Math.min(16, hs.rocketsLeft + 4);
                hs.missilesLeft = Math.min(4, hs.missilesLeft + 1);
                this.helicopterRig.setMissilesVisible(hs.missilesLeft);
                this.showHitBanner("air", "مهمات هلیکوپتر بارگذاری شد!", "H-52 REARMED", 1.5);
              }
            }
          }
          stepHelicopterFlight(
            hs,
            {
              moveZ:
                (this.keysHeld.has("KeyW") || this.keysHeld.has("ArrowUp") ? 1 : 0) -
                (this.keysHeld.has("KeyS") || this.keysHeld.has("ArrowDown") ? 1 : 0),
              strafeX: 0,
              turnYaw:
                (this.keysHeld.has("KeyA") || this.keysHeld.has("ArrowLeft") ? 1 : 0) -
                (this.keysHeld.has("KeyD") || this.keysHeld.has("ArrowRight") ? 1 : 0) -
                this.pointerNdc.x * 0.45,
              climb: (this.keysHeld.has("KeyE") ? 1 : 0) - (this.keysHeld.has("KeyQ") ? 1 : 0),
              boost: this.keysHeld.has("ShiftLeft") || this.keysHeld.has("ShiftRight"),
              hover: this.heliHoverToggle,
            },
            rawDt
          );

          this.helicopterRig.root.position.set(hs.x, hs.y, hs.z);
          this.helicopterRig.root.rotation.order = "YXZ";
          this.helicopterRig.root.rotation.set(hs.pitch, hs.yaw, hs.roll);
          this.helicopterRig.updateRotors(rawDt, hs.hover ? 0.65 : Math.min(1, 0.72 + hs.speed / 28));
          const aimPitch = THREE.MathUtils.clamp(-0.22 + this.pointerNdc.y * 0.45, -0.78, 0.25);
          this.helicopterRig.setChinAim(-this.pointerNdc.x * 0.52, aimPitch - hs.pitch);

          if (this.pointerDown && hs.gunCooldown <= 0) {
            this.fireHeliChinGun();
          }
          this.sunLight.position.set(hs.x - 42, hs.y + 34, hs.z + 28);
          this.sunLight.target.position.set(hs.x, hs.y - 12, hs.z);
          this.sunLight.target.updateMatrixWorld();

          if (hs.timeLeft <= 0 && this.selectedClass !== "helicopter") {
            this.aircraftMode = "none";
            this.helicopterState = null;
            this.helicopterRig.root.visible = false;
            this.camInit = false;
            this.showHitBanner("air", "پایان پرواز هلیکوپتر · بازگشت به تانک", "H-52 SORTIE COMPLETE", 2.0);
          }
        }

        // Update Helicopter Hydra Rockets, Homing Hellfire ATGMs & Commando AT-84 RPGs
        for (let r = this.heliOrdnance.length - 1; r >= 0; r--) {
          const ord = this.heliOrdnance[r];
          ord.age += simDt;

          if (ord.kind === "hellfire" && ord.targetId) {
            const tgt = this.enemies.find((e) => e.id === ord.targetId && e.alive);
            if (tgt) {
              const tx = tgt.state.x - ord.x;
              const ty = groundHeightAt(tgt.state.x, tgt.state.z) + 1.4 - ord.y;
              const tz = tgt.state.z - ord.z;
              const d = Math.max(0.01, Math.hypot(tx, ty, tz));
              const spd = 78;
              const blend = Math.min(1, simDt * 5.2);
              ord.vx += ((tx / d) * spd - ord.vx) * blend;
              ord.vy += ((ty / d) * spd - ord.vy) * blend;
              ord.vz += ((tz / d) * spd - ord.vz) * blend;
            }
          } else if (ord.kind === "commando_rpg") {
            ord.vy -= 7.2 * simDt;
          } else {
            ord.vy -= 2.8 * simDt;
          }

          ord.x += ord.vx * simDt;
          ord.y += ord.vy * simDt;
          ord.z += ord.vz * simDt;
          ord.mesh.position.set(ord.x, ord.y, ord.z);
          ord.mesh.lookAt(ord.x + ord.vx, ord.y + ord.vy, ord.z + ord.vz);

          ord.trailTimer += simDt;
          if (ord.trailTimer >= 0.04) {
            ord.trailTimer = 0;
            this._v1.set(ord.x, ord.y, ord.z);
            this.effects.spawnExhaustSmoke(this._v1, 0.85);
          }

          const gh = groundHeightAt(ord.x, ord.z);
          let hitNow = ord.age > 5.5 || ord.y <= gh + 0.25;
          if (!hitNow) {
            for (let e = 0; e < this.enemies.length; e++) {
              const bot = this.enemies[e];
              if (!bot.alive) continue;
              const bgh = driveSurfaceHeightAt(bot.state.x, bot.state.z);
              if (Math.hypot(ord.x - bot.state.x, ord.z - bot.state.z) < 3.5 && ord.y < bgh + 3.6) {
                hitNow = true;
                break;
              }
            }
          }
          if (!hitNow) {
            for (let infIdx = 0; infIdx < this.infantryUnits.length; infIdx++) {
              const iu = this.infantryUnits[infIdx];
              if (!iu.state.alive || iu.state.team !== "enemy") continue;
              if (Math.hypot(ord.x - iu.state.x, ord.z - iu.state.z) < 1.8 && ord.y < iu.state.y + 2.2) {
                hitNow = true;
                break;
              }
            }
          }
          if (!hitNow) {
            for (let c = 0; c < this.world.colliders.length; c++) {
              const col = this.world.colliders[c];
              if (
                Math.abs(ord.x - col.x) < col.halfW &&
                Math.abs(ord.z - col.z) < col.halfD &&
                ord.y <= col.baseY + col.height
              ) {
                hitNow = true;
                if (col.destructible) this.world.hitTarget(col.id);
                break;
              }
            }
          }

          if (hitNow) {
            this.scene.remove(ord.mesh);
            this.heliOrdnance.splice(r, 1);
            const iy = Math.max(gh + 0.3, ord.y);
            this._v1.set(ord.x, iy, ord.z);
            this._v2.set(0, 1, 0);
            this.effects.spawnImpact(this._v1, this._v2, AMMO_SPECS.he, "prop");
            if (ord.kind === "hellfire") this.effects.spawnAmmoRackExplosion(this._v1);
            this.audio.playImpact("prop", "he", 18);
            this.trauma = Math.min(1, this.trauma + (ord.kind === "hellfire" ? 0.45 : 0.25));

            const splashR = ord.kind === "hellfire" ? 11.5 : ord.kind === "hydra" ? 9.5 : 6.8;
            const maxDmg = ord.kind === "hellfire" ? 152 : ord.kind === "hydra" ? 56 : 74;
            let gotKill = false;
            let scoredHit = false;
            for (let e = 0; e < this.enemies.length; e++) {
              const bot = this.enemies[e];
              if (!bot.alive) continue;
              const d = Math.hypot(bot.state.x - ord.x, bot.state.z - ord.z);
              if (d <= splashR) {
                scoredHit = true;
                const dmg = Math.round(maxDmg * (1 - (d / splashR) * 0.48));
                bot.hp = Math.max(0, bot.hp - dmg);
                this.scoreSp += 35;
                if (bot.hp <= 0) {
                  bot.alive = false;
                  gotKill = true;
                  this.kills++;
                  const reward = bot.isCommander ? 270 : 150;
                  this.scoreSp += reward;
                  this.enemyTickets = Math.max(0, this.enemyTickets - (bot.isCommander ? 110 : 75));
                  this.recordTdmKill("ally");
                  this._v3.set(bot.state.x, groundHeightAt(bot.state.x, bot.state.z), bot.state.z);
                  this.effects.spawnAmmoRackExplosion(this._v3);
                  const srcTag =
                    ord.kind === "hellfire" ? "H-52 موشک" : ord.kind === "hydra" ? "H-52 راکت" : "کماندو آرپی‌جی";
                  this.pushKillFeed(`${srcTag} ⟵ ${bot.spec.code} (+${reward} SP)`, "air");
                  this.registerPlayerKill(ord.kind === "commando_rpg" ? "AT-84 RPG KILL" : "GUNSHIP KILL");
                  this.syncEnemyTransform(bot);
                } else {
                  this.showHitBanner("steel", `اصابت موشک (-${dmg}) +35 SP`, `${bot.spec.code} · ${Math.round(bot.hp)}/${bot.maxHp} HP`, 1.7);
                }
              }
            }
            for (let infIdx = 0; infIdx < this.infantryUnits.length; infIdx++) {
              const iu = this.infantryUnits[infIdx];
              if (!iu.state.alive || iu.state.team !== "enemy") continue;
              if (Math.hypot(iu.state.x - ord.x, iu.state.z - ord.z) <= splashR) {
                iu.state.hp = 0;
                iu.state.alive = false;
                iu.collider.height = -10;
                this.scoreSp += 40;
                scoredHit = true;
                iu.rig.syncPose(iu.state, this.elapsed);
              }
            }
            for (let si = 0; si < this.samSites.length; si++) {
              const sam = this.samSites[si];
              if (!sam.state.alive || sam.state.team !== "enemy") continue;
              if (Math.hypot(sam.state.x - ord.x, sam.state.z - ord.z) <= splashR + 4.2) {
                scoredHit = true;
                this.damageSamSite(sam, maxDmg, ord.kind === "commando_rpg" ? "کماندو آرپی‌جی" : "H-52", true);
              }
            }
            if (scoredHit) this.hitsCount++;
            if (gotKill) this.checkWaveAdvance();
          }
        }

        // Update CAS A-79 Aircraft (AI airstrike OR piloted flight!)
        if ((this.aircraftMode === "pilot" || this.aircraftMode === "ai_strike") && this.aircraftState) {
          const a = this.aircraftState;
          this.aircraftRig.updateProp(rawDt);

          if (this.aircraftMode === "ai_strike") {
            a.timeLeft -= rawDt;
            a.gunCooldown = Math.max(0, a.gunCooldown - rawDt);
            const dx = a.targetX - a.x;
            const dz = a.targetZ - a.z;
            const dist = Math.hypot(dx, dz);
            const desiredYaw = Math.atan2(-dx, -dz);
            let diff = wrapAngle(desiredYaw - a.yaw);
            if (dist > 28 && !a.strikeFired) {
              a.yaw += Math.max(-0.9 * rawDt, Math.min(0.9 * rawDt, diff * 1.4 * rawDt));
              a.roll = THREE.MathUtils.clamp(-diff * 0.45, -0.5, 0.5);
            } else {
              a.roll *= 0.92;
            }
            a.x += -Math.sin(a.yaw) * a.speed * rawDt;
            a.z += -Math.cos(a.yaw) * a.speed * rawDt;
            a.pitch = dist < 95 && !a.strikeFired ? -0.11 : 0.08;
            a.y = Math.max(groundHeightAt(a.x, a.z) + 26, a.y + Math.sin(a.pitch) * a.speed * rawDt);

            if (dist < 105 && dist > 38 && a.gunCooldown <= 0 && !a.strikeFired) {
              this.fireAircraftAutocannons();
            }
            if (dist < 56 && !a.strikeFired) {
              a.strikeFired = true;
              this.dropAircraftBomb("ai");
              window.setTimeout(() => {
                if (!this.disposed && this.aircraftMode === "ai_strike") this.dropAircraftBomb("ai");
              }, 260);
            }
            if (a.timeLeft <= 0 || Math.hypot(a.x, a.z) > PLAYABLE_RADIUS + 40) {
              this.aircraftMode = "none";
              this.aircraftState = null;
              this.aircraftRig.root.visible = false;
              this.bombTargetRing.visible = false;
            }
          } else {
            const jSpec = JET_SPECS[a.jetId];
            if (this.selectedClass === "jet") {
              a.timeLeft = 999;
              if (a.bombsLeft < jSpec.maxBombs || a.missilesLeft < jSpec.maxMissiles) {
                this.jetRearmTimer += rawDt;
                if (this.jetRearmTimer >= 8.5) {
                  this.jetRearmTimer = 0;
                  a.bombsLeft = Math.min(jSpec.maxBombs, a.bombsLeft + 2);
                  a.missilesLeft = Math.min(jSpec.maxMissiles, a.missilesLeft + 1);
                  this.aircraftRig.setBombsVisible(a.bombsLeft);
                  this.aircraftRig.setMissilesVisible(a.missilesLeft);
                  this.showHitBanner("air", `مهمات ${jSpec.code} مجدداً شارژ شد!`, "MISSILES & BOMBS REARMED", 1.5);
                }
              }
            }
            this.aircraftAirbrake = this.keysHeld.has("ControlLeft");
            const steerX =
              (this.keysHeld.has("KeyD") || this.keysHeld.has("ArrowRight") ? 1 : 0) -
              (this.keysHeld.has("KeyA") || this.keysHeld.has("ArrowLeft") ? 1 : 0) +
              this.pointerNdc.x * 0.42;
            const pitchY =
              (this.keysHeld.has("KeyW") || this.keysHeld.has("ArrowUp") ? 0.6 : 0) -
              (this.keysHeld.has("KeyS") || this.keysHeld.has("ArrowDown") ? 0.6 : 0) +
              this.pointerNdc.y * 0.38;
            const boostingJet = this.keysHeld.has("ShiftLeft") || this.keysHeld.has("ShiftRight");
            stepPilotAircraft(
              a,
              {
                steerX: Math.max(-1, Math.min(1, steerX)),
                pitchY: Math.max(-1, Math.min(1, pitchY)),
                boost: boostingJet,
                brake: this.aircraftAirbrake,
              },
              rawDt
            );
            this.aircraftRig.updateProp(rawDt, boostingJet, this.aircraftAirbrake);
            if (this.pointerDown && a.gunCooldown <= 0) {
              this.fireAircraftAutocannons();
            }
            const pred = predictBombImpact(a, 22);
            this.bombTargetRing.visible = a.bombsLeft > 0;
            this.bombTargetRing.position.set(pred.x, pred.y + 0.45, pred.z);

            // IR / Radar Guided Missile Lock-On Acquisition!
            const fwd = this._v2.set(0, 0, -1).applyQuaternion(this.aircraftRig.root.quaternion).normalize();
            const candidates: LockCandidate[] = [];
            for (let ji = 0; ji < this.aiJets.length; ji++) {
              const aj = this.aiJets[ji].state;
              if (!aj.alive || aj.team !== "enemy") continue;
              candidates.push({ id: aj.id, kind: "jet", label: aj.code, x: aj.x, y: aj.y, z: aj.z });
            }
            for (let si = 0; si < this.samSites.length; si++) {
              const ss = this.samSites[si].state;
              if (!ss.alive || ss.team !== "enemy") continue;
              candidates.push({ id: ss.id, kind: "sam", label: ss.code, x: ss.x, y: ss.y + 2.5, z: ss.z });
            }
            for (let ei = 0; ei < this.enemies.length; ei++) {
              const bot = this.enemies[ei];
              if (!bot.alive) continue;
              candidates.push({
                id: bot.id,
                kind: "tank",
                label: bot.spec.code,
                x: bot.state.x,
                y: groundHeightAt(bot.state.x, bot.state.z) + 1.8,
                z: bot.state.z,
              });
            }
            const lockRes = findMissileLockTarget(a.x, a.y, a.z, fwd.x, fwd.y, fwd.z, candidates);
            if (lockRes.target && a.missilesLeft > 0) {
              if (this.lockTarget && this.lockTarget.id === lockRes.target.id) {
                this.lockProgress = Math.min(1, this.lockProgress + rawDt * 1.15);
              } else {
                this.lockTarget = lockRes.target;
                this.lockProgress = Math.min(0.35, rawDt * 1.15);
              }
              this.lockDistM = Math.round(lockRes.distM);
              this.lockState = this.lockProgress >= 0.99 ? "locked" : "locking";
            } else {
              this.lockTarget = null;
              this.lockProgress = Math.max(0, this.lockProgress - rawDt * 2.5);
              this.lockState = "none";
              this.lockDistM = 0;
            }

            if (a.timeLeft <= 0 && this.selectedClass !== "jet") {
              this.aircraftMode = "none";
              this.aircraftState = null;
              this.aircraftAirbrake = false;
              this.aircraftRig.root.visible = false;
              this.bombTargetRing.visible = false;
              this.lockState = "none";
              this.lockProgress = 0;
              this.camInit = false;
              this.showHitBanner("air", "پایان پرواز جنگنده · بازگشت به تانک", "SORTIE COMPLETE", 2.0);
            }
          }

          if (this.aircraftState) {
            this.aircraftRig.root.position.set(this.aircraftState.x, this.aircraftState.y, this.aircraftState.z);
            this.aircraftRig.root.rotation.order = "YXZ";
            this.aircraftRig.root.rotation.set(
              this.aircraftState.pitch,
              this.aircraftState.yaw,
              this.aircraftState.roll
            );
          }
        } else if (
          this.phase === "playing" &&
          this.selectedClass === "tank" &&
          this.activeTankId === "z30" &&
          this.aircraftMode === "none"
        ) {
          // Z-30 Surface-to-Air Guided Missile Seeker & Auto-Reload!
          this.z30MissileCd = Math.max(0, this.z30MissileCd - rawDt);
          if (this.z30MissilesLeft < this.z30MaxMissiles) {
            this.z30ReloadTimer -= rawDt;
            if (this.z30ReloadTimer <= 0) {
              this.z30MissilesLeft++;
              this.z30ReloadTimer = this.z30MissilesLeft < this.z30MaxMissiles ? 9.0 : 0;
            }
          }
          const u = this.activeUnit;
          this.tankRig.getMuzzleWorld(this._v1, this._forward);
          const airCandidates: LockCandidate[] = [];
          for (let ji = 0; ji < this.aiJets.length; ji++) {
            const aj = this.aiJets[ji].state;
            if (!aj.alive || aj.team !== "enemy") continue;
            airCandidates.push({ id: aj.id, kind: "jet", label: aj.code, x: aj.x, y: aj.y, z: aj.z });
          }
          const lockRes = findMissileLockTarget(
            u.state.x,
            groundHeightAt(u.state.x, u.state.z) + 3.2,
            u.state.z,
            this._forward.x,
            Math.max(0.18, this._forward.y),
            this._forward.z,
            airCandidates,
            720,
            Math.cos(0.62)
          );
          if (lockRes.target && this.z30MissilesLeft > 0) {
            if (this.lockTarget && this.lockTarget.id === lockRes.target.id) {
              this.lockProgress = Math.min(1, this.lockProgress + rawDt * 1.45);
            } else {
              this.lockTarget = lockRes.target;
              this.lockProgress = Math.min(0.45, rawDt * 1.45);
            }
            this.lockDistM = Math.round(lockRes.distM);
            this.lockState = this.lockProgress >= 0.99 ? "locked" : "locking";
          } else {
            this.lockTarget = null;
            this.lockProgress = Math.max(0, this.lockProgress - rawDt * 2.5);
            this.lockState = "none";
            this.lockDistM = 0;
          }
        } else {
          this.lockState = "none";
          this.lockProgress = 0;
          this.lockTarget = null;
        }

        // Step AI Fighter Jets (Allied & Enemy Dogfighting!)
        if (this.phase === "playing" && this.mode === "battle") {
          for (let ji = 0; ji < this.aiJets.length; ji++) {
            const entry = this.aiJets[ji];
            const aj = entry.state;
            if (!aj.alive) {
              if (aj.respawnTimer > 0) {
                aj.respawnTimer -= rawDt;
                if (aj.respawnTimer <= 0 && (aj.team === "ally" ? this.allyTickets : this.enemyTickets) > 0) {
                  const jSpec = JET_SPECS[aj.jetId];
                  aj.alive = true;
                  aj.hp = jSpec.maxHp;
                  aj.missilesLeft = jSpec.maxMissiles;
                  aj.x = (Math.random() - 0.5) * 420;
                  aj.y = 95 + Math.random() * 25;
                  aj.z = aj.team === "ally" ? 310 : -310;
                  aj.yaw = aj.team === "ally" ? 0 : Math.PI;
                  entry.rig.root.visible = true;
                }
              }
              continue;
            }
            // Pick best opposing airborne target (enemy jets target player jet/heli or ally jets!)
            let tgt: { id: string; kind: GuidedMissileKinematics["targetKind"]; x: number; y: number; z: number } | null = null;
            let bestDist = Infinity;
            if (aj.team === "enemy") {
              if (this.aircraftMode === "pilot" && this.aircraftState) {
                const d = Math.hypot(this.aircraftState.x - aj.x, this.aircraftState.y - aj.y, this.aircraftState.z - aj.z);
                if (d < bestDist) {
                  bestDist = d;
                  tgt = { id: "player_jet", kind: "player_jet", x: this.aircraftState.x, y: this.aircraftState.y, z: this.aircraftState.z };
                }
              } else if (this.aircraftMode === "heli_pilot" && this.helicopterState) {
                const d = Math.hypot(this.helicopterState.x - aj.x, this.helicopterState.y - aj.y, this.helicopterState.z - aj.z);
                if (d < bestDist) {
                  bestDist = d;
                  tgt = { id: "player_heli", kind: "player_heli", x: this.helicopterState.x, y: this.helicopterState.y, z: this.helicopterState.z };
                }
              }
            }
            for (let oi = 0; oi < this.aiJets.length; oi++) {
              const other = this.aiJets[oi].state;
              if (!other.alive || other.team === aj.team) continue;
              const d = Math.hypot(other.x - aj.x, other.y - aj.y, other.z - aj.z);
              if (d < bestDist) {
                bestDist = d;
                tgt = { id: other.id, kind: "jet", x: other.x, y: other.y, z: other.z };
              }
            }
            const dec = stepAiJet(aj, tgt, simDt);
            entry.rig.root.position.set(aj.x, aj.y, aj.z);
            entry.rig.root.rotation.order = "YXZ";
            entry.rig.root.rotation.set(aj.pitch, aj.yaw, aj.roll);
            entry.rig.updateProp(rawDt, dec.distToTarget > 240, false);

            if (dec.fireGun && tgt) {
              aj.gunCooldown = 0.24;
              const fwdX = -Math.sin(aj.yaw) * Math.cos(aj.pitch);
              const fwdY = Math.sin(aj.pitch);
              const fwdZ = -Math.cos(aj.yaw) * Math.cos(aj.pitch);
              this._v1.set(aj.x + fwdX * 4, aj.y + fwdY * 4, aj.z + fwdZ * 4);
              this._v2.set(fwdX, fwdY, fwdZ).normalize();
              this.effects.spawnProjectile(this._v1, this._v2, {
                ...AMMO_SPECS.apfsds,
                muzzleSpeed: 185,
                gravityScale: 0.08,
                drag: 0.01,
                baseDamage: 12,
                blastRadius: 1.5,
                tracerColor: aj.team === "enemy" ? 0xff4532 : 0x62f2ff,
              }, { owner: aj.team === "enemy" ? "enemy" : "ally", tankId: "m74", isMg: true });
              // Direct tracer splash hit check vs airborne target
              if (Math.random() < 0.22 && tgt.kind === "player_jet") {
                this.damagePlayerAircraft(9, aj.x, aj.z, `جنگنده ${aj.code}`);
              } else if (Math.random() < 0.22 && tgt.kind === "player_heli") {
                this.damagePlayerAircraft(11, aj.x, aj.z, `جنگنده ${aj.code}`);
              } else if (Math.random() < 0.3 && tgt.kind === "jet") {
                const otherObj = this.aiJets.find((x) => x.state.id === tgt!.id);
                if (otherObj) this.damageAiJet(otherObj, 14, aj.code, false);
              }
            }
            if (dec.fireMissile && tgt) {
              aj.missileCooldown = 11.5 + Math.random() * 5.0;
              aj.missilesLeft = Math.max(0, aj.missilesLeft - 1);
              const dx = tgt.x - aj.x;
              const dy = tgt.y - aj.y;
              const dz = tgt.z - aj.z;
              const len = Math.max(1, Math.hypot(dx, dy, dz));
              this.launchGuidedMissile({
                ownerTeam: aj.team,
                sourceLabel: `جنگنده ${aj.code}`,
                targetKind: tgt.kind,
                targetId: tgt.id,
                x: aj.x,
                y: aj.y - 1,
                z: aj.z,
                dirX: dx / len,
                dirY: dy / len,
                dirZ: dz / len,
                damage: aj.team === "enemy" ? 48 : 85,
                proxRadius: 12,
                maxTurnRate: 2.9,
              });
              if (tgt.kind === "player_jet" || tgt.kind === "player_heli") {
                this.pushKillFeed(`هشدار: ${aj.code} موشک شلیک کرد! [X] فلیر`, "enemy");
                this.recordThreatFrom(aj.x, aj.z, `جنگنده ${aj.code}`);
              }
            }
          }

          // Step Destructible Air Defense SAM Sites!
          for (let si = 0; si < this.samSites.length; si++) {
            const sam = this.samSites[si];
            if (!sam.state.alive) {
              sam.smokeTimer -= rawDt;
              if (sam.smokeTimer <= 0) {
                sam.smokeTimer = 0.25;
                this._v1.set(sam.state.x, sam.state.y + 1.8, sam.state.z);
                this.effects.spawnExhaustSmoke(this._v1, 2.2);
              }
              continue;
            }
            let tgt: { id: string; kind: GuidedMissileKinematics["targetKind"]; x: number; y: number; z: number } | null = null;
            let bestDist = sam.state.range;
            if (sam.state.team === "enemy") {
              if (this.aircraftMode === "pilot" && this.aircraftState) {
                const d = Math.hypot(this.aircraftState.x - sam.state.x, this.aircraftState.y - sam.state.y, this.aircraftState.z - sam.state.z);
                if (d < bestDist) {
                  bestDist = d;
                  tgt = { id: "player_jet", kind: "player_jet", x: this.aircraftState.x, y: this.aircraftState.y, z: this.aircraftState.z };
                }
              } else if (this.aircraftMode === "heli_pilot" && this.helicopterState) {
                const d = Math.hypot(this.helicopterState.x - sam.state.x, this.helicopterState.y - sam.state.y, this.helicopterState.z - sam.state.z);
                if (d < bestDist) {
                  bestDist = d;
                  tgt = { id: "player_heli", kind: "player_heli", x: this.helicopterState.x, y: this.helicopterState.y, z: this.helicopterState.z };
                }
              }
            }
            for (let ji = 0; ji < this.aiJets.length; ji++) {
              const aj = this.aiJets[ji].state;
              if (!aj.alive || aj.team === sam.state.team) continue;
              const d = Math.hypot(aj.x - sam.state.x, aj.y - sam.state.y, aj.z - sam.state.z);
              if (d < bestDist) {
                bestDist = d;
                tgt = { id: aj.id, kind: "jet", x: aj.x, y: aj.y, z: aj.z };
              }
            }
            const res = stepSamSite(sam.state, tgt, simDt);
            sam.rig.updateVisual(sam.state.radarAngle, sam.state.launcherYaw, true, Boolean(res.lockingOnTargetId), this.elapsed);
            if (res.shouldFire && tgt) {
              sam.rig.muzzlePoint.getWorldPosition(this._v1);
              const dx = tgt.x - this._v1.x;
              const dy = tgt.y - this._v1.y;
              const dz = tgt.z - this._v1.z;
              const len = Math.max(1, Math.hypot(dx, dy, dz));
              this.launchGuidedMissile({
                ownerTeam: sam.state.team,
                sourceLabel: `سامانه پدافند ${sam.state.code}`,
                targetKind: tgt.kind,
                targetId: tgt.id,
                x: this._v1.x,
                y: this._v1.y,
                z: this._v1.z,
                dirX: dx / len,
                dirY: dy / len,
                dirZ: dz / len,
                damage: sam.state.team === "enemy" ? 56 : 115,
                proxRadius: 11.5,
                maxTurnRate: 3.1,
              });
              if (tgt.kind === "player_jet" || tgt.kind === "player_heli") {
                this.pushKillFeed(`هشدار پدافند: ${sam.state.code} موشک شلیک کرد! [X] فلیر`, "enemy");
                this.recordThreatFrom(sam.state.x, sam.state.z, `پدافند ${sam.state.code}`);
              }
            }
          }
        }

        // Step Active Guided Missiles & Countermeasure Flares!
        let incomingCount = 0;
        for (let i = this.guidedMissiles.length - 1; i >= 0; i--) {
          const entry = this.guidedMissiles[i];
          const gm = entry.state;
          let targetPos: { x: number; y: number; z: number } | null = null;
          if (gm.targetKind === "player_jet" && this.aircraftMode === "pilot" && this.aircraftState) {
            targetPos = { x: this.aircraftState.x, y: this.aircraftState.y, z: this.aircraftState.z };
            if (!gm.decoyed && gm.ownerTeam === "enemy") incomingCount++;
          } else if (gm.targetKind === "player_heli" && this.aircraftMode === "heli_pilot" && this.helicopterState) {
            targetPos = { x: this.helicopterState.x, y: this.helicopterState.y, z: this.helicopterState.z };
            if (!gm.decoyed && gm.ownerTeam === "enemy") incomingCount++;
          } else if (gm.targetKind === "jet") {
            const aj = this.aiJets.find((x) => x.state.id === gm.targetId && x.state.alive);
            if (aj) targetPos = { x: aj.state.x, y: aj.state.y, z: aj.state.z };
          } else if (gm.targetKind === "sam") {
            const ss = this.samSites.find((x) => x.state.id === gm.targetId && x.state.alive);
            if (ss) targetPos = { x: ss.state.x, y: ss.state.y + 2.5, z: ss.state.z };
          } else if (gm.targetKind === "tank") {
            const bot = this.enemies.find((e) => e.id === gm.targetId && e.alive);
            if (bot) targetPos = { x: bot.state.x, y: groundHeightAt(bot.state.x, bot.state.z) + 1.8, z: bot.state.z };
          }

          const stepRes = stepGuidedMissile(gm, targetPos, simDt);
          entry.mesh.position.set(gm.x, gm.y, gm.z);
          entry.mesh.lookAt(gm.x + gm.vx, gm.y + gm.vy, gm.z + gm.vz);
          entry.trailTimer -= rawDt;
          if (entry.trailTimer <= 0) {
            entry.trailTimer = 0.03;
            this._v1.set(gm.x, gm.y, gm.z);
            this.effects.spawnExhaustSmoke(this._v1, gm.ownerTeam === "enemy" ? 1.45 : 1.15);
          }

          if (stepRes.hit || stepRes.expired || stepRes.hitGround) {
            this.scene.remove(entry.mesh);
            this.guidedMissiles.splice(i, 1);
            if (stepRes.hit || stepRes.hitGround) {
              this._v1.set(gm.x, gm.y, gm.z);
              this.effects.spawnImpact(this._v1, this._v2.set(0, 1, 0), AMMO_SPECS.he, "prop");
            }
            if (stepRes.hit) {
              const isPlayerOwner = gm.ownerTeam === "ally" && gm.sourceLabel === JET_SPECS[this.selectedJetId].code;
              if (gm.targetKind === "player_jet" || gm.targetKind === "player_heli") {
                this.damagePlayerAircraft(gm.damage, gm.x - gm.vx, gm.z - gm.vz, gm.sourceLabel);
              } else if (gm.targetKind === "jet") {
                const aj = this.aiJets.find((x) => x.state.id === gm.targetId);
                if (aj) this.damageAiJet(aj, gm.damage, gm.sourceLabel, isPlayerOwner);
              } else if (gm.targetKind === "sam") {
                const ss = this.samSites.find((x) => x.state.id === gm.targetId);
                if (ss) this.damageSamSite(ss, gm.damage, gm.sourceLabel, isPlayerOwner);
              } else if (gm.targetKind === "tank") {
                const bot = this.enemies.find((e) => e.id === gm.targetId && e.alive);
                if (bot) {
                  bot.hp = Math.max(0, bot.hp - gm.damage);
                  if (bot.hp <= 0) {
                    bot.alive = false;
                    this.kills++;
                    this.enemyTickets = Math.max(0, this.enemyTickets - (bot.isCommander ? 110 : 75));
                    this.recordTdmKill("ally");
                    if (isPlayerOwner) {
                      this.scoreSp += 170;
                      this.audio.playKillDing();
                      this.registerPlayerKill(`MISSILE KILL · ${bot.spec.code}`);
                    }
                    this.syncEnemyTransform(bot);
                    this.checkWaveAdvance();
                  }
                }
              }
            }
          }
        }
        this.missileIncomingCount = incomingCount;

        for (let f = this.flares.length - 1; f >= 0; f--) {
          const fl = this.flares[f];
          fl.age += rawDt;
          fl.vy -= 4.5 * rawDt;
          fl.x += fl.vx * rawDt;
          fl.y += fl.vy * rawDt;
          fl.z += fl.vz * rawDt;
          fl.mesh.position.set(fl.x, fl.y, fl.z);
          fl.mesh.scale.setScalar(Math.max(0.1, 1.3 - fl.age * 0.45));
          if (fl.age >= 2.2) {
            this.scene.remove(fl.mesh);
            this.flares.splice(f, 1);
          }
        }

        // Update falling aircraft bombs (heavy 32m splash vs armor, SAM sites & infantry!)
        for (let b = this.fallingBombs.length - 1; b >= 0; b--) {
          const bomb = this.fallingBombs[b];
          bomb.age += rawDt;
          bomb.vy -= 22 * rawDt;
          bomb.x += bomb.vx * rawDt;
          bomb.y += bomb.vy * rawDt;
          bomb.z += bomb.vz * rawDt;
          bomb.mesh.position.set(bomb.x, bomb.y, bomb.z);
          bomb.mesh.lookAt(bomb.x + bomb.vx, bomb.y + bomb.vy, bomb.z + bomb.vz);

          const gh = groundHeightAt(bomb.x, bomb.z);
          if (bomb.y <= gh + 0.35 || bomb.age > 9) {
            this.scene.remove(bomb.mesh);
            this.fallingBombs.splice(b, 1);

            this._v1.set(bomb.x, gh + 0.5, bomb.z);
            this._v2.set(0, 1, 0);
            this.effects.spawnImpact(this._v1, this._v2, AMMO_SPECS.he, "prop");
            this.effects.spawnAmmoRackExplosion(this._v1);
            const distP = Math.hypot(bomb.x - this.tankState.x, bomb.z - this.tankState.z);
            this.audio.playImpact("prop", "he", Math.max(18, distP * 0.6));
            this.trauma = Math.min(1, this.trauma + 0.78);

            let bombKills = 0;
            for (let si = 0; si < this.samSites.length; si++) {
              const sam = this.samSites[si];
              if (!sam.state.alive || sam.state.team !== "enemy") continue;
              if (Math.hypot(sam.state.x - bomb.x, sam.state.z - bomb.z) <= 36) {
                this.damageSamSite(sam, 220, JET_SPECS[this.selectedJetId].code, bomb.owner === "player");
              }
            }
            for (let e = 0; e < this.enemies.length; e++) {
              const bot = this.enemies[e];
              if (!bot.alive) continue;
              const d = Math.hypot(bot.state.x - bomb.x, bot.state.z - bomb.z);
              if (d <= 32) {
                const dmg = Math.round(215 * (1 - (d / 32) * 0.52));
                bot.hp = Math.max(0, bot.hp - dmg);
                if (bot.hp <= 0) {
                  bot.alive = false;
                  this.kills++;
                  const reward = bot.isCommander ? 270 : 150;
                  this.scoreSp += reward;
                  this.enemyTickets = Math.max(0, this.enemyTickets - (bot.isCommander ? 110 : 75));
                  this.recordTdmKill("ally");
                  bombKills++;
                  this.pushKillFeed(`بمب ${JET_SPECS[this.selectedJetId].code} ⟵ ${bot.spec.code} (+${reward} SP)`, "air");
                  this.audio.playKillDing();
                  this.registerPlayerKill("AIRSTRIKE KILL");
                  this.syncEnemyTransform(bot);
                }
              }
            }
            for (let infIdx = 0; infIdx < this.infantryUnits.length; infIdx++) {
              const iu = this.infantryUnits[infIdx];
              if (!iu.state.alive || iu.state.team !== "enemy") continue;
              if (Math.hypot(iu.state.x - bomb.x, iu.state.z - bomb.z) <= 32) {
                iu.state.hp = 0;
                iu.state.alive = false;
                iu.collider.height = -10;
                this.scoreSp += 35;
                iu.rig.syncPose(iu.state, this.elapsed);
              }
            }
            if (bombKills > 0) {
              this.showHitBanner("air", `اصابت بمب! ${bombKills} تانک دشمن منهدم شد`, "DIRECT AIRSTRIKE KILL", 2.8);
              this.checkWaveAdvance();
            }
          }
        }

        // Continuous audio: Jet turbine/afterburner + Helicopter blade slap + Seeker/RWR warning + Tank engine
        this.audio.updateFlightAudio(
          this.aircraftMode === "pilot" ? "jet" : this.aircraftMode === "heli_pilot" ? "heli" : "none",
          this.aircraftMode === "pilot" && this.aircraftState
            ? Math.min(1, this.aircraftState.speed / 48)
            : this.aircraftMode === "heli_pilot" && this.helicopterState
              ? Math.min(1, this.helicopterState.speed / 28)
              : 0,
          this.keysHeld.has("ShiftLeft") || this.keysHeld.has("ShiftRight"),
          this.aircraftAirbrake,
          this.aircraftMode === "pilot" ? this.lockState : "none",
          this.missileIncomingCount > 0,
          rawDt
        );
        this.audio.updateContinuous(
          Math.abs(u.state.speed),
          Math.abs(u.state.throttleInput),
          Math.abs(u.state.turnRate),
          Math.abs(u.state.turretAngVel),
          driveInput.boost,
          !u.alive || !groundTankControl,
          rawDt,
          u.spec.engineBaseFreq
        );
      } else {
        // Gentle idle showcase on Hangar / End Screens for ALL 4 playable classes & 4 Jets!
        u.state.turretYaw = u.spec.spawnYaw + Math.sin(this.elapsed * 0.24) * 0.35;
        u.state.barrelPitch = 0.06 + Math.sin(this.elapsed * 0.42) * 0.03;
        if (this.phase === "title") {
          for (const jid of JET_ORDER) this.jetRigs[jid].root.visible = false;
          this.aircraftRig = this.jetRigs[this.selectedJetId];
          this.aircraftRig.root.visible = this.selectedClass === "jet";
          this.helicopterRig.root.visible = this.selectedClass === "helicopter";
          this.commandoRig.root.visible = this.selectedClass === "infantry";
          this.fleet.m74.rig.root.visible = this.selectedClass === "tank";
          if (this.selectedClass === "helicopter") {
            const hh = driveSurfaceHeightAt(0, 312);
            this.helicopterRig.root.position.set(0, hh + 2.55 + Math.sin(this.elapsed * 1.4) * 0.14, 312);
            this.helicopterRig.root.rotation.order = "YXZ";
            this.helicopterRig.root.rotation.set(0.04, -0.58 + Math.sin(this.elapsed * 0.25) * 0.18, Math.sin(this.elapsed * 0.6) * 0.04);
            this.helicopterRig.updateRotors(rawDt, 0.85);
          } else if (this.selectedClass === "jet") {
            const jh = driveSurfaceHeightAt(0, 312);
            this.aircraftRig.root.position.set(0, jh + 3.85 + Math.sin(this.elapsed * 1.3) * 0.16, 312);
            this.aircraftRig.root.rotation.order = "YXZ";
            this.aircraftRig.root.rotation.set(0.07, -0.82 + Math.sin(this.elapsed * 0.22) * 0.16, 0.18);
            this.aircraftRig.updateProp(rawDt, false, false);
          } else if (this.selectedClass === "infantry") {
            const ih = driveSurfaceHeightAt(0, 314);
            this.commandoState.x = 0;
            this.commandoState.y = ih;
            this.commandoState.z = 314;
            this.commandoState.speed = 0;
            this.commandoState.yaw = -0.35 + Math.sin(this.elapsed * 0.35) * 0.22;
            this.commandoRig.root.position.set(0, ih, 314);
            this.commandoRig.root.rotation.y = this.commandoState.yaw;
            this.commandoRig.updateAnim(rawDt, 0, false, 0);
          }
        } else {
          this.fleet.m74.rig.root.visible = true;
        }
        this.audio.updateFlightAudio("none", 0, false, false, "none", false, rawDt);
        this.audio.updateContinuous(0, 0, 0, 0, false, true, rawDt, u.spec.engineBaseFreq);
      }

      // Sync visual meshes for all 6 tanks in the proving ground
      for (const tid of TANK_ORDER) {
        this.syncUnitTransform(this.fleet[tid], tid === this.activeTankId, rawDt);
      }

      // Curling gunsmoke wisp from active tank muzzle after firing
      u.rig.getMuzzleWorld(this._v1, this._v2);
      this.effects.updateMuzzleWisp(this._v1, simDt);

      // Step active ballistic projectiles (both player & enemy shells!)
      const projs = this.effects.activeProjectiles;
      for (let i = 0; i < projs.length; i++) {
        const p = projs[i];
        if (!p.active) continue;

        this._projCollidersBuf.length = 0;
        for (let c = 0; c < this.world.colliders.length; c++) {
          this._projCollidersBuf.push(this.world.colliders[c]);
        }
        if (p.owner === "player" || p.owner === "ally") {
          for (let j = 0; j < this.enemies.length; j++) {
            if (this.enemies[j].alive) {
              this._projCollidersBuf.push(this.enemies[j].collider);
            }
          }
          for (let infIdx = 0; infIdx < this.infantryUnits.length; infIdx++) {
            const iu = this.infantryUnits[infIdx];
            if (iu.state.alive && iu.state.team === "enemy") {
              this._projCollidersBuf.push(iu.collider);
            }
          }
          for (let si = 0; si < this.samSites.length; si++) {
            if (this.samSites[si].state.alive && this.samSites[si].state.team === "enemy") {
              this._projCollidersBuf.push(this.samSites[si].collider);
            }
          }
        } else {
          for (const tid of TANK_ORDER) {
            if (this.fleet[tid].alive) this._projCollidersBuf.push(this.fleet[tid].collider);
          }
          for (let infIdx = 0; infIdx < this.infantryUnits.length; infIdx++) {
            const iu = this.infantryUnits[infIdx];
            if (iu.state.alive && iu.state.team === "ally") {
              this._projCollidersBuf.push(iu.collider);
            }
          }
          for (let si = 0; si < this.samSites.length; si++) {
            if (this.samSites[si].state.alive && this.samSites[si].state.team === "ally") {
              this._projCollidersBuf.push(this.samSites[si].collider);
            }
          }
        }

        const stepState = {
          x: p.pos.x, y: p.pos.y, z: p.pos.z,
          vx: p.vel.x, vy: p.vel.y, vz: p.vel.z,
          age: p.age,
        };
        const hit = stepProjectileBallistics(stepState, p.spec, simDt, this._projCollidersBuf);
        p.pos.set(stepState.x, stepState.y, stepState.z);
        p.vel.set(stepState.vx, stepState.vy, stepState.vz);
        p.age = stepState.age;

        if (hit) {
          p.active = false;
          let impactKind: "ground" | "steel" | "prop" = "ground";

          // Splash damage against enemy infantry on cannon / HE / 30mm impact
          if ((p.owner === "player" || p.owner === "ally") && p.spec.blastRadius >= 2.2) {
            for (let infIdx = 0; infIdx < this.infantryUnits.length; infIdx++) {
              const iu = this.infantryUnits[infIdx];
              if (!iu.state.alive || iu.state.team !== "enemy") continue;
              if (Math.hypot(iu.state.x - hit.x, iu.state.z - hit.z) <= p.spec.blastRadius + 0.8) {
                iu.state.hp = 0;
                iu.state.alive = false;
                iu.collider.height = -10;
                iu.rig.syncPose(iu.state, this.elapsed);
                if (p.owner === "player") {
                  this.scoreSp += 35;
                  this.pushKillFeed("حذف پیاده‌نظام دشمن (+35 SP)", "ally");
                }
              }
            }
          }

          if (hit.kind === "collider" && hit.colliderId) {
            if (hit.colliderId.startsWith("sam-")) {
              const sam = this.samSites.find((s) => s.state.id === hit.colliderId && s.state.alive);
              if (sam) {
                impactKind = "steel";
                this.damageSamSite(
                  sam,
                  Math.max(20, p.spec.baseDamage),
                  p.owner === "player" ? "شما" : "یار شما",
                  p.owner === "player"
                );
              }
            } else if (hit.colliderId.startsWith("infantry-")) {
              const iu = this.infantryUnits.find((x) => x.state.id === hit.colliderId && x.state.alive);
              if (iu) {
                iu.state.hp = Math.max(0, iu.state.hp - Math.max(22, p.spec.baseDamage));
                if (iu.state.hp <= 0) {
                  iu.state.alive = false;
                  iu.collider.height = -10;
                  iu.rig.syncPose(iu.state, this.elapsed);
                  if (p.owner === "player" && iu.state.team === "enemy") {
                    this.scoreSp += 45;
                    this.pushKillFeed(
                      iu.state.role === "rpg" ? "شکار تیرانداز RPG (+45 SP)" : "حذف پیاده‌نظام دشمن (+45 SP)",
                      "ally"
                    );
                    this.registerPlayerKill("INFANTRY ELIMINATED");
                  }
                }
              }
            } else if ((p.owner === "player" || p.owner === "ally") && hit.colliderId.startsWith("enemy-")) {
              const bot = this.enemies.find((e) => e.id === hit.colliderId && e.alive);
              if (bot) {
                impactKind = "steel";
                if (p.owner === "player" && !p.isMg) this.hitsCount++;
                const armorRes = resolveArmorHit(
                  { x: p.vel.x, y: p.vel.y, z: p.vel.z },
                  { x: hit.nx, y: hit.ny, z: hit.nz },
                  p.spec,
                  TANK_SPECS[(p.attackerTankId as TankId) in TANK_SPECS ? (p.attackerTankId as TankId) : "m74"],
                  bot.spec
                );
                const distM = Math.round(Math.hypot(hit.x - u.state.x, hit.z - u.state.z));
                if (armorRes.outcome === "ricochet") {
                  if (p.owner === "player" && !p.isMg) {
                    this.showHitBanner("ricochet", "کمانه کرد!", `${bot.spec.code} · ${armorRes.impactAngleDeg}° · ${distM} M`, 1.7);
                  }
                } else {
                  const dmg = p.isMg
                    ? bot.tankId === "vanguard"
                      ? 7
                      : 2
                    : p.owner === "ally"
                      ? Math.round(armorRes.damage * 0.55)
                      : armorRes.damage;
                  bot.hp = Math.max(0, bot.hp - dmg);
                  if (p.owner === "player") {
                    this.scoreSp += p.isMg ? 3 : armorRes.outcome === "penetration" ? 45 : 25;
                  }
                  if (bot.hp <= 0) {
                    bot.alive = false;
                    this.kills++;
                    const bounty = bot.isCommander ? 270 : 150;
                    this.enemyTickets = Math.max(0, this.enemyTickets - (bot.isCommander ? 110 : 75));
                    this.recordTdmKill("ally");
                    if (p.owner === "player") {
                      this.scoreSp += bounty;
                      this.trauma = Math.min(1, this.trauma + 0.65);
                    }
                    impactKind = "prop";
                    if (armorRes.outcome === "penetration" || bot.isCommander) {
                      this._v3.set(bot.state.x, groundHeightAt(bot.state.x, bot.state.z), bot.state.z);
                      this.effects.spawnAmmoRackExplosion(this._v3);
                      if (p.owner === "player") this.hitstopTimer = 0.065;
                    }
                    const killTag = bot.isCommander ? `${bot.spec.code} ★ فرمانده` : bot.spec.code;
                    this.pushKillFeed(
                      p.owner === "ally" ? `یار شما ⟵ ${killTag}` : `شما ⟵ ${killTag} (+${bounty} SP)`,
                      "ally"
                    );
                    if (p.owner === "player") {
                      this.registerPlayerKill(`${killTag} · ${distM} M`);
                    }
                    if (this.comboCount < 2 || p.owner === "ally") {
                      this.showHitBanner(
                        "kill",
                        p.owner === "ally"
                          ? `یار شما ${killTag} را منهدم کرد!`
                          : bot.isCommander
                            ? `فرمانده دشمن ${bot.spec.code} منفجر شد! (+${bounty} SP)`
                            : `تانک دشمن ${bot.spec.code} منهدم شد! (+${bounty} SP)`,
                        `KILL #${this.kills} · ${distM} M`,
                        2.5
                      );
                    }
                    this.syncEnemyTransform(bot);
                    this.checkWaveAdvance();
                  } else if (p.owner === "player" && !p.isMg) {
                    const label =
                      armorRes.outcome === "penetration"
                        ? `نفوذ مستقیم (-${dmg}) +45 SP`
                        : `اصابت جزئی (-${dmg}) +25 SP`;
                    this.showHitBanner("steel", label, `${bot.spec.code} · ${Math.round(bot.hp)}/${bot.maxHp} HP · ${distM} M`, 1.9);
                  }
                }
              }
            } else if (p.owner === "enemy" && hit.colliderId.startsWith("tank-")) {
              const targetTid = hit.colliderId.replace("tank-", "") as TankId;
              const hitUnit = this.fleet[targetTid];
              if (hitUnit && hitUnit.alive) {
                impactKind = "steel";
                const attackerSpec = TANK_SPECS[(p.attackerTankId as TankId) in TANK_SPECS ? (p.attackerTankId as TankId) : "m74"];
                const armorRes = resolveArmorHit(
                  { x: p.vel.x, y: p.vel.y, z: p.vel.z },
                  { x: hit.nx, y: hit.ny, z: hit.nz },
                  p.spec,
                  attackerSpec,
                  hitUnit.spec
                );
                const isPlayer = targetTid === this.activeTankId;
                if (armorRes.outcome === "ricochet") {
                  if (isPlayer) {
                    this.showHitBanner("ricochet", "کمانه از زره شما!", `${attackerSpec.code} · ${armorRes.impactAngleDeg}°`, 1.6);
                  }
                } else {
                  const dmg = Math.round(armorRes.damage * (isPlayer ? 0.65 : 0.45));
                  hitUnit.hp = Math.max(0, hitUnit.hp - dmg);
                  if (isPlayer) {
                    this.damageFlash = 1.0;
                    this.trauma = Math.min(1, this.trauma + 0.55);
                    this.recordThreatFrom(p.pos.x - p.vel.x, p.pos.z - p.vel.z, `تانک ${attackerSpec.code}`);
                  }
                  if (hitUnit.hp <= 0) {
                    hitUnit.alive = false;
                    this.allyTickets = Math.max(0, this.allyTickets - 45);
                    this.recordTdmKill("enemy");
                    impactKind = "prop";
                    this.pushKillFeed(`${attackerSpec.code} ⟵ ${hitUnit.spec.code}`, "enemy");
                    const hasBackup = TANK_ORDER.some((tid) => this.fleet[tid].alive);
                    if (isPlayer) {
                      if (hasBackup) {
                        this.autoSwitchTimer = 1.15;
                        this.showHitBanner("damage", `${hitUnit.spec.code} منهدم شد · تعویض تانک...`, "CREW SWITCHING", 2.1);
                      } else {
                        this.showHitBanner("damage", "تمام تانک‌ها منهدم شدند", "DEFEAT", 2.2);
                        this.setPhase("defeat");
                      }
                    } else {
                      this.showHitBanner("damage", `تانک یار ${hitUnit.spec.code} از دست رفت`, "ALLY LOST", 1.9);
                    }
                  } else if (isPlayer) {
                    this.showHitBanner("damage", `آسیب به زره (-${dmg})`, `${hitUnit.spec.code} · ${Math.round(hitUnit.hp)}/${hitUnit.spec.maxHp} HP`, 1.7);
                  }
                }
              }
            } else {
              const targetRes = this.world.hitTarget(hit.colliderId);
              if (targetRes === "steel") {
                impactKind = "steel";
                if (p.owner === "player" && !p.isMg) {
                  this.hitsCount++;
                  this.scoreSp += 30;
                  this.showHitBanner(
                    "steel",
                    "نفوذ مستقیم · هدف منهدم شد",
                    `${p.spec.code} · ${Math.round(Math.hypot(hit.x - u.state.x, hit.z - u.state.z))} M`,
                    2.1
                  );
                }
              } else if (targetRes === "prop") {
                impactKind = "prop";
                if (p.owner === "player") {
                  if (!p.isMg) this.hitsCount++;
                  this.scoreSp += 20;
                  this.showHitBanner(
                    "prop",
                    "انفجار مهمات / مخزن سوخت",
                    `${p.spec.code} · ${Math.round(Math.hypot(hit.x - u.state.x, hit.z - u.state.z))} M`,
                    2.0
                  );
                }
              } else if (p.owner === "player" && !p.isMg) {
                impactKind = "steel";
                this.showHitBanner(
                  "ricochet",
                  "برخورد به زره / بتن",
                  `${Math.round(Math.hypot(hit.x - u.state.x, hit.z - u.state.z))} M`,
                  1.5
                );
              }
            }
          }
          this.lastImpactType = impactKind;
          this._v1.set(hit.x, hit.y, hit.z);
          this._v2.set(hit.nx, hit.ny, hit.nz);
          this.lastImpactPos.copy(this._v1);
          if (!p.isMg || impactKind === "prop") {
            this.effects.spawnImpact(this._v1, this._v2, p.spec, impactKind);
            const dist = Math.hypot(hit.x - u.state.x, hit.z - u.state.z);
            if (dist < 140) {
              this.audio.playImpact(impactKind, p.ammo, dist);
            }
          }
          if (p.owner === "player" && !p.isMg) {
            this.trauma = Math.min(1, this.trauma + (p.ammo === "he" ? 0.45 : 0.22));
            if (this.shellCamActive) {
              this.shellCamHoldAfterHit = 0.72;
            }
          }
          this.emitHud();
        } else if (p.age > p.maxAge) {
          p.active = false;
        }
      }

      // World ambient animations & VFX pool update
      this.world.update(simDt, this.elapsed);
      this.effects.update(simDt, this.elapsed, this.camera);
    }

    // Camera update
    this.updateCamera(rawDt, this.effects.getLatestProjectile());

    // Use cached viewport dimensions from ResizeObserver (zero forced layout reflow per frame!)
    const viewW = this.viewWidth;
    const viewH = this.viewHeight;
    const groundTankReticle =
      this.phase === "playing" &&
      this.selectedClass === "tank" &&
      this.aircraftMode === "none" &&
      !this.shellCamActive &&
      this.cameraMode !== "orbit" &&
      this.activeUnit.alive;
    const altReticle =
      this.phase === "playing" &&
      ((this.selectedClass === "infantry" && this.aircraftMode === "none" && this.commandoState.alive) ||
        this.aircraftMode === "heli_pilot");

    if (groundTankReticle) {
      this.tankRig.getMuzzleWorld(this._v1, this._v2);
      this._projCollidersBuf.length = 0;
      for (let c = 0; c < this.world.colliders.length; c++) {
        this._projCollidersBuf.push(this.world.colliders[c]);
      }
      for (let j = 0; j < this.enemies.length; j++) {
        if (this.enemies[j].alive) this._projCollidersBuf.push(this.enemies[j].collider);
      }
      const impact = predictBallisticImpact(
        { x: this._v1.x, y: this._v1.y, z: this._v1.z },
        { x: this._v2.x, y: this._v2.y, z: this._v2.z },
        this.getEffectiveAmmoSpec(this.ammo, this.tankSpec),
        this._projCollidersBuf
      );
      this._barrelHitPoint.set(impact.x, impact.y, impact.z);
      this._projTmp.copy(this._barrelHitPoint).project(this.camera);
      const bx = (this._projTmp.x * 0.5 + 0.5) * viewW;
      const by = (-this._projTmp.y * 0.5 + 0.5) * viewH;
      const visible = this._projTmp.z >= -1 && this._projTmp.z <= 1;

      let ax: number;
      let ay: number;
      if (this.cameraMode === "chase") {
        ax = (this.pointerNdc.x * 0.5 + 0.5) * viewW;
        ay = (-this.pointerNdc.y * 0.5 + 0.5) * viewH;
      } else {
        this._projTmp.copy(this.aimWorldPoint).project(this.camera);
        ax = (this._projTmp.x * 0.5 + 0.5) * viewW;
        ay = (-this._projTmp.y * 0.5 + 0.5) * viewH;
      }
      const aligned = visible && Math.hypot(bx - ax, by - ay) < 22;
      this.callbacks.onReticleUpdate(ax, ay, bx, by, visible, aligned);
    } else if (altReticle) {
      const ax = (this.pointerNdc.x * 0.5 + 0.5) * viewW;
      const ay = (-this.pointerNdc.y * 0.5 + 0.5) * viewH;
      this.callbacks.onReticleUpdate(ax, ay, ax, ay, true, true);
    } else {
      this.callbacks.onReticleUpdate(0, 0, 0, 0, false, false);
    }

    // Zero-GC screen-space markers (crimson enemies + emerald moving allies!)
    const refX =
      this.aircraftMode === "heli_pilot" && this.helicopterState
        ? this.helicopterState.x
        : this.aircraftMode === "pilot" && this.aircraftState
          ? this.aircraftState.x
          : this.selectedClass === "infantry"
            ? this.commandoState.x
            : this.tankState.x;
    const refZ =
      this.aircraftMode === "heli_pilot" && this.helicopterState
        ? this.helicopterState.z
        : this.aircraftMode === "pilot" && this.aircraftState
          ? this.aircraftState.z
          : this.selectedClass === "infantry"
            ? this.commandoState.z
            : this.tankState.z;

    if (this.callbacks.onEnemyMarkersUpdate) {
      let slotIdx = 0;
      if (this.phase === "playing" && this.mode === "battle") {
        for (let i = 0; i < this.enemies.length && slotIdx < MAX_ENEMY_MARKERS; i++) {
          const bot = this.enemies[i];
          if (!bot.alive) continue;
          const h = groundHeightAt(bot.state.x, bot.state.z);
          this._projTmp.set(bot.state.x, h + bot.collider.height + 2.25, bot.state.z).project(this.camera);
          const inFront = this._projTmp.z >= -1 && this._projTmp.z <= 1;
          const sx = (this._projTmp.x * 0.5 + 0.5) * viewW;
          const sy = (-this._projTmp.y * 0.5 + 0.5) * viewH;
          const onScreen = inFront && sx >= -20 && sx <= viewW + 20 && sy >= -20 && sy <= viewH + 20;
          const slot = this.enemyMarkersBuf[slotIdx++];
          slot.visible = onScreen;
          slot.x = sx;
          slot.y = sy;
          slot.distM = Math.round(Math.hypot(bot.state.x - refX, bot.state.z - refZ));
          slot.hpRatio = Math.max(0, Math.min(1, bot.hp / Math.max(1, bot.maxHp)));
          slot.code = bot.isCommander ? `${bot.spec.code} ★` : bot.spec.code;
          slot.isAlly = false;
        }
        // World markers for enemy AI jets & enemy SAM sites first (critical air-battle visibility!)
        for (let ji = 0; ji < this.aiJets.length && slotIdx < MAX_ENEMY_MARKERS; ji++) {
          const aj = this.aiJets[ji].state;
          if (!aj.alive) continue;
          this._projTmp.set(aj.x, aj.y + 3.2, aj.z).project(this.camera);
          const inFront = this._projTmp.z >= -1 && this._projTmp.z <= 1;
          const sx = (this._projTmp.x * 0.5 + 0.5) * viewW;
          const sy = (-this._projTmp.y * 0.5 + 0.5) * viewH;
          const onScreen = inFront && sx >= -20 && sx <= viewW + 20 && sy >= -20 && sy <= viewH + 20;
          const slot = this.enemyMarkersBuf[slotIdx++];
          slot.visible = onScreen;
          slot.x = sx;
          slot.y = sy;
          slot.distM = Math.round(Math.hypot(aj.x - refX, aj.z - refZ));
          slot.hpRatio = Math.max(0, Math.min(1, aj.hp / Math.max(1, aj.maxHp)));
          slot.code = `✈ ${aj.code}`;
          slot.isAlly = aj.team === "ally";
        }
        for (let si = 0; si < this.samSites.length && slotIdx < MAX_ENEMY_MARKERS; si++) {
          const ss = this.samSites[si].state;
          if (!ss.alive) continue;
          this._projTmp.set(ss.x, ss.y + 6.4, ss.z).project(this.camera);
          const inFront = this._projTmp.z >= -1 && this._projTmp.z <= 1;
          const sx = (this._projTmp.x * 0.5 + 0.5) * viewW;
          const sy = (-this._projTmp.y * 0.5 + 0.5) * viewH;
          const onScreen = inFront && sx >= -20 && sx <= viewW + 20 && sy >= -20 && sy <= viewH + 20;
          const slot = this.enemyMarkersBuf[slotIdx++];
          slot.visible = onScreen;
          slot.x = sx;
          slot.y = sy;
          slot.distM = Math.round(Math.hypot(ss.x - refX, ss.z - refZ));
          slot.hpRatio = Math.max(0, Math.min(1, ss.hp / Math.max(1, ss.maxHp)));
          slot.code = ss.code;
          slot.isAlly = ss.team === "ally";
        }
        for (let t = 0; t < TANK_ORDER.length && slotIdx < MAX_ENEMY_MARKERS; t++) {
          const tid = TANK_ORDER[t];
          if (this.selectedClass === "tank" && this.aircraftMode === "none" && tid === this.activeTankId) continue;
          const ally = this.fleet[tid];
          if (!ally.alive) continue;
          const h = groundHeightAt(ally.state.x, ally.state.z);
          this._projTmp.set(ally.state.x, h + ally.collider.height + 2.15, ally.state.z).project(this.camera);
          const inFront = this._projTmp.z >= -1 && this._projTmp.z <= 1;
          const sx = (this._projTmp.x * 0.5 + 0.5) * viewW;
          const sy = (-this._projTmp.y * 0.5 + 0.5) * viewH;
          const onScreen = inFront && sx >= -20 && sx <= viewW + 20 && sy >= -20 && sy <= viewH + 20;
          const slot = this.enemyMarkersBuf[slotIdx++];
          slot.visible = onScreen;
          slot.x = sx;
          slot.y = sy;
          slot.distM = Math.round(Math.hypot(ally.state.x - refX, ally.state.z - refZ));
          slot.hpRatio = Math.max(0, Math.min(1, ally.hp / Math.max(1, ally.spec.maxHp)));
          slot.code = ally.spec.code;
          slot.isAlly = true;
        }
      }
      for (; slotIdx < MAX_ENEMY_MARKERS; slotIdx++) {
        this.enemyMarkersBuf[slotIdx].visible = false;
      }
      this.callbacks.onEnemyMarkersUpdate(this.enemyMarkersBuf);
    }

    // Zero-GC Tactical Minimap Telemetry (throttled ~20Hz to reduce SVG DOM thrashing)
    this.minimapThrottle += rawDt;
    if (this.callbacks.onMinimapUpdate && this.phase === "playing" && this.minimapThrottle >= 0.05) {
      this.minimapThrottle = 0;
      const m = this.minimapSnap;
      const inTank = this.selectedClass === "tank" && this.aircraftMode === "none";
      if (this.aircraftMode === "heli_pilot" && this.helicopterState) {
        m.playerX = this.helicopterState.x;
        m.playerZ = this.helicopterState.z;
        m.playerYaw = this.helicopterState.yaw;
        m.playerTurretYaw = this.helicopterState.yaw;
      } else if (this.aircraftMode === "pilot" && this.aircraftState) {
        m.playerX = this.aircraftState.x;
        m.playerZ = this.aircraftState.z;
        m.playerYaw = this.aircraftState.yaw;
        m.playerTurretYaw = this.aircraftState.yaw;
      } else if (this.selectedClass === "infantry") {
        m.playerX = this.commandoState.x;
        m.playerZ = this.commandoState.z;
        m.playerYaw = this.commandoAimYaw;
        m.playerTurretYaw = this.commandoAimYaw;
      } else {
        m.playerX = this.tankState.x;
        m.playerZ = this.tankState.z;
        m.playerYaw = this.tankState.yaw;
        m.playerTurretYaw = this.tankState.turretYaw;
      }
      for (let i = 0; i < TANK_ORDER.length; i++) {
        const u = this.fleet[TANK_ORDER[i]];
        m.allies[i].x = u.state.x;
        m.allies[i].z = u.state.z;
        m.allies[i].alive = u.alive && (!inTank || TANK_ORDER[i] !== this.activeTankId);
      }
      for (let i = 0; i < this.enemies.length; i++) {
        if (!m.enemies[i]) m.enemies[i] = { x: 0, z: 0, alive: false };
        m.enemies[i].x = this.enemies[i].state.x;
        m.enemies[i].z = this.enemies[i].state.z;
        m.enemies[i].alive = this.enemies[i].alive;
      }
      for (let i = this.enemies.length; i < m.enemies.length; i++) {
        m.enemies[i].alive = false;
      }
      let infAllyIdx = 0;
      let infEnemyIdx = 0;
      for (let i = 0; i < this.infantryUnits.length; i++) {
        const inf = this.infantryUnits[i].state;
        if (!inf.alive) continue;
        if (inf.team === "ally") {
          let s = m.infantryAllies[infAllyIdx];
          if (!s) s = m.infantryAllies[infAllyIdx] = { x: 0, z: 0, alive: false };
          s.x = inf.x; s.z = inf.z; s.alive = true;
          infAllyIdx++;
        } else {
          let s = m.infantryEnemies[infEnemyIdx];
          if (!s) s = m.infantryEnemies[infEnemyIdx] = { x: 0, z: 0, alive: false };
          s.x = inf.x; s.z = inf.z; s.alive = true;
          infEnemyIdx++;
        }
      }
      for (let i = infAllyIdx; i < m.infantryAllies.length; i++) m.infantryAllies[i].alive = false;
      for (let i = infEnemyIdx; i < m.infantryEnemies.length; i++) m.infantryEnemies[i].alive = false;

      let jetAllyIdx = 0;
      let jetEnemyIdx = 0;
      for (let ji = 0; ji < this.aiJets.length; ji++) {
        const aj = this.aiJets[ji].state;
        if (!aj.alive) continue;
        if (aj.team === "ally") {
          let s = m.allyJets[jetAllyIdx];
          if (!s) s = m.allyJets[jetAllyIdx] = { x: 0, z: 0, yaw: 0, alive: false };
          s.x = aj.x; s.z = aj.z; s.yaw = aj.yaw; s.alive = true;
          jetAllyIdx++;
        } else {
          let s = m.enemyJets[jetEnemyIdx];
          if (!s) s = m.enemyJets[jetEnemyIdx] = { x: 0, z: 0, yaw: 0, alive: false };
          s.x = aj.x; s.z = aj.z; s.yaw = aj.yaw; s.alive = true;
          jetEnemyIdx++;
        }
      }
      for (let i = jetAllyIdx; i < m.allyJets.length; i++) m.allyJets[i].alive = false;
      for (let i = jetEnemyIdx; i < m.enemyJets.length; i++) m.enemyJets[i].alive = false;

      for (let si = 0; si < this.samSites.length; si++) {
        const ss = this.samSites[si].state;
        let s = m.sams[si];
        if (!s) s = m.sams[si] = { x: 0, z: 0, team: ss.team, alive: false };
        s.x = ss.x; s.z = ss.z; s.team = ss.team; s.alive = ss.alive;
      }
      for (let i = this.samSites.length; i < m.sams.length; i++) m.sams[i].alive = false;

      const airObj = this.aircraftMode === "heli_pilot" ? this.helicopterState : this.aircraftState;
      m.aircraft.active = this.aircraftMode !== "none" && airObj !== null;
      if (airObj) {
        m.aircraft.x = airObj.x;
        m.aircraft.z = airObj.z;
        m.aircraft.yaw = airObj.yaw;
      }
      m.zones = this.captureZones;
      this.callbacks.onMinimapUpdate(m);
    }

    // Adaptive pixel-ratio scaling on real GPUs to prevent sustained frame drops
    if (!this.isSoftwareGl && rawDt > 0 && rawDt < 0.25) {
      this.avgFrameMs = this.avgFrameMs * 0.92 + rawDt * 1000 * 0.08;
      this.dprCheckTimer += rawDt;
      if (this.dprCheckTimer >= 2.0) {
        this.dprCheckTimer = 0;
        const minDpr = this.isMobileDevice ? 0.75 : 1.0;
        if (this.avgFrameMs > 26 && this.currentDpr > minDpr) {
          this.currentDpr = Math.max(minDpr, Number((this.currentDpr - 0.15).toFixed(2)));
          this.renderer.setPixelRatio(this.currentDpr);
        } else if (this.avgFrameMs < 17.5 && this.currentDpr < this.targetMaxDpr) {
          this.currentDpr = Math.min(this.targetMaxDpr, Number((this.currentDpr + 0.15).toFixed(2)));
          this.renderer.setPixelRatio(this.currentDpr);
        }
      }
    }

    // Render scene
    this.renderer.render(this.scene, this.camera);

    // Throttled HUD updates (~10Hz) so React never fights 60Hz WebGL loop
    this.hudThrottle += rawDt;
    if (this.hudThrottle >= 0.095) {
      this.hudThrottle = 0;
      this.emitHud();
    }

    // Pace next frame safely on both GPU and software WebGL!
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private checkWaveAdvance(): void {
    if (this.battleSubMode === "air") return;
    const stillAlive = this.enemies.some((e) => e.alive);
    if (!stillAlive && this.mode === "battle") {
      if (this.battleSubMode === "tdm" || this.wave < MAX_WAVES) {
        this.wave++;
        for (const tid of TANK_ORDER) {
          const f = this.fleet[tid];
          if (f.alive) f.hp = Math.min(f.spec.maxHp, f.hp + 40);
        }
        this.spawnEnemyWave(Math.min(MAX_WAVES, this.wave));
        this.spawnBattleInfantry(Math.min(MAX_WAVES, this.wave));
        this.enemyArtyTimer = 18;
        this.pushKillFeed(
          this.battleSubMode === "tdm"
            ? `نیروهای تازه دشمن وارد تیم‌دث‌مچ شدند (موج ${this.wave})`
            : `موج ${this.wave} همراه با فرمانده دشمن و پیاده‌نظام آغاز شد`,
          "enemy"
        );
        this.showHitBanner(
          "kill",
          `موج ${this.wave} آغاز شد · تانک فرمانده و جوخه‌های پیاده وارد شدند`,
          this.battleSubMode === "tdm"
            ? `TDM WAVE ${this.wave} · ${this.tdmAllyKills}-${this.tdmEnemyKills}`
            : `WAVE ${this.wave} / ${MAX_WAVES} · COMMANDER ACTIVE`,
          3.2
        );
      } else {
        this.setPhase("victory");
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.unbindEvents();
    this.clearEnemies();
    this.clearInfantry();
    this.clearEnemyArtillery();
    this.clearAircraftAndBombs();
    this.clearAiJets();
    this.clearSamSites();
    this.infantryAssets.dispose();
    this.enemyArtyRingGeo.dispose();
    this.enemyArtyRingMat.dispose();
    for (const jid of JET_ORDER) this.jetRigs[jid].dispose();
    this.guidedMissileBodyGeo.dispose();
    this.guidedMissileFinGeo.dispose();
    this.allyMissileMat.dispose();
    this.enemyMissileMat.dispose();
    this.flareGeo.dispose();
    this.flareMat.dispose();
    this.helicopterRig.dispose();
    this.commandoRig.dispose();
    this.grenadeGeo.dispose();
    this.grenadeMat.dispose();
    this.bombRingGeo.dispose();
    this.bombRingMat.dispose();
    this.fallingBombGeo.dispose();
    this.fallingBombMat.dispose();
    this.enemyBeaconGeo.dispose();
    this.enemyBeaconMat.dispose();
    this.commanderBeaconMat.dispose();
    this.enemyStemGeo.dispose();
    this.enemyStemMat.dispose();
    this.allyBeaconMat.dispose();
    this.allyStemMat.dispose();
    this.audio.dispose();
    this.effects.dispose();
    for (const tid of TANK_ORDER) {
      this.fleet[tid].rig.dispose();
    }
    this.world.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
