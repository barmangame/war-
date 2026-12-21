import { useEffect, useRef } from "react";
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Cloud,
  Crosshair,
  Eye,
  Flame,
  Heart,
  Navigation,
  Pause,
  Plane,
  Play,
  Rocket,
  RotateCcw,
  Shield,
  Swords,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
} from "lucide-react";
import { JET_ORDER, JET_SPECS } from "../game/airCombat";
import { CAPTURE_ZONES, PLAYABLE_RADIUS, wadiCenterZAt } from "../game/terrainMath";
import {
  AIR_STRIKE_COST_SP,
  AMMO_ORDER,
  AMMO_SPECS,
  ARTILLERY_COST_SP,
  PILOT_HELI_COST_SP,
  PILOT_PLANE_COST_SP,
  TANK_ORDER,
  TANK_SPECS,
  type AmmoType,
  type BattleSubMode,
  type CameraMode,
  type HudSnapshot,
  type InfantryWeapon,
  type JetId,
  type PlayableClass,
  type TankId,
} from "../game/types";

export const MAX_ENEMY_MARKERS = 18;

export interface MinimapDomRefs {
  playerGroup: SVGGElement | null;
  playerTurret: SVGGElement | null;
  allies: Array<SVGCircleElement | null>;
  enemies: Array<SVGCircleElement | null>;
  infantryAllies: Array<SVGCircleElement | null>;
  infantryEnemies: Array<SVGCircleElement | null>;
  allyJets: Array<SVGGElement | null>;
  enemyJets: Array<SVGGElement | null>;
  sams: Array<SVGGElement | null>;
  aircraft: SVGGElement | null;
}

const MAP_HALF = PLAYABLE_RADIUS + 40;
function mapCoord(wx: number, wz: number): [number, number] {
  return [80 + (wx / MAP_HALF) * 76, 80 + (wz / MAP_HALF) * 76];
}

// Precompute static wadi SVG path once (zero work per render)
const WADI_SVG_PATH = (() => {
  const pts: string[] = [];
  for (let x = -520; x <= 520; x += 40) {
    const [mx, my] = mapCoord(x, wadiCenterZAt(x));
    pts.push(`${pts.length === 0 ? "M" : "L"}${mx.toFixed(1)},${my.toFixed(1)}`);
  }
  return pts.join(" ");
})();

interface GameHudProps {
  hud: HudSnapshot;
  forceLandscape?: boolean;
  aimRef: React.RefObject<HTMLDivElement | null>;
  barrelRef: React.RefObject<HTMLDivElement | null>;
  enemyMarkerRefs: React.RefObject<Array<HTMLDivElement | null>>;
  minimapRefs: React.RefObject<MinimapDomRefs>;
  onStartBattle: () => void;
  onStartRange: () => void;
  onRestartBattle: () => void;
  onTogglePause: () => void;
  onReset: () => void;
  onReturnTitle: () => void;
  onSelectTank: (id: TankId) => void;
  onSelectJet: (id: JetId) => void;
  onSelectBattleSubMode: (sub: BattleSubMode) => void;
  onSelectAmmo: (ammo: AmmoType) => void;
  onCycleAmmo?: () => void;
  onSelectCamera: (mode: CameraMode) => void;
  onToggleZoom: () => void;
  onToggleShellCam: () => void;
  onToggleSlowMo: () => void;
  onToggleMute: () => void;
  onToggleDock: () => void;
  onToggleClassSwitcher: () => void;
  onSwitchClassMidMatch: (cls: PlayableClass, jetId?: JetId) => void;
  onCallAirStrike: () => void;
  onLaunchHeli: () => void;
  onLaunchPilotPlane: () => void;
  onFireGuidedMissile: () => void;
  onDeployFlares: () => void;
  onSelectClass: (cls: PlayableClass) => void;
  onSelectInfantryWeapon: (w: InfantryWeapon) => void;
  onThrowGrenade: () => void;
  onUseMedkit: () => void;
  onFireHeliRocket: () => void;
  onFireHeliMissile: () => void;
  onMgHold: (firing: boolean) => void;
  onTriggerSmoke: () => void;
  onTriggerRepair: () => void;
  onCallArtillery: () => void;
  onToggleThermal: () => void;
}

const CAMERA_LABELS: Array<{ id: CameraMode; label: string }> = [
  { id: "chase", label: "تعقیب" },
  { id: "barrel", label: "لوله" },
  { id: "gunner", label: "هدف‌گیر" },
  { id: "orbit", label: "آزاد" },
];

export function GameHud({
  hud,
  forceLandscape = false,
  aimRef,
  barrelRef,
  enemyMarkerRefs,
  minimapRefs,
  onStartBattle,
  onStartRange,
  onRestartBattle,
  onTogglePause,
  onReset,
  onReturnTitle,
  onSelectTank,
  onSelectJet,
  onSelectBattleSubMode,
  onSelectAmmo,
  onCycleAmmo,
  onSelectCamera,
  onToggleZoom,
  onToggleShellCam,
  onToggleSlowMo,
  onToggleMute,
  onToggleDock,
  onToggleClassSwitcher,
  onSwitchClassMidMatch,
  onCallAirStrike,
  onLaunchHeli,
  onLaunchPilotPlane,
  onFireGuidedMissile,
  onDeployFlares,
  onSelectClass,
  onSelectInfantryWeapon,
  onThrowGrenade,
  onUseMedkit,
  onFireHeliRocket,
  onFireHeliMissile,
  onMgHold,
  onTriggerSmoke,
  onTriggerRepair,
  onCallArtillery,
  onToggleThermal,
}: GameHudProps) {
  const startBattleRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (hud.phase === "title") {
      startBattleRef.current?.focus();
    }
  }, [hud.phase]);

  const activeTank = TANK_SPECS[hud.tankId];

  // --- WAR THUNDER LIVE 3D HANGAR HOME SCREEN ---
  if (hud.phase === "title") {
    const traverseDegPerSec = Math.round((activeTank.turretTraverseSpeed * 180) / Math.PI);
    const yawLimitDeg =
      activeTank.turretYawLimit !== null ? Math.round((activeTank.turretYawLimit * 180) / Math.PI) : null;

    const classSpecs =
      hud.playerClass === "infantry"
        ? {
            classFa: "نیروی ویژه زمینی",
            labelFa: "کماندو ضدزره",
            caliber: "5.56 + RPG",
            fire: 84,
            armor: 45,
            mob: 94,
            stats: [
              ["جان", "160 HP"],
              ["سلاح ضدتانک", "AT-84 RPG"],
              ["حداکثر سرعت", "26 km/h"],
              ["تجهیزات", "نارنجک · زوم"],
            ],
          }
        : hud.playerClass === "helicopter"
          ? {
              classFa: "بالگرد تهاجمی سنگین",
              labelFa: "هلیکوپتر H-52 تندر",
              caliber: "30mm + ATGM",
              fire: 96,
              armor: 64,
              mob: 92,
              stats: [
                ["راکت هیدرا", "16× Hydra"],
                ["موشک ضدزره", "4× Hellfire"],
                ["حداکثر سرعت", "126 km/h"],
                ["حالت پرواز", "Hover [Ctrl]"],
              ],
            }
          : hud.playerClass === "jet"
            ? (() => {
                const jSpec = JET_SPECS[hud.jetId];
                return {
                  classFa: jSpec.classFa,
                  labelFa: jSpec.labelFa,
                  caliber: jSpec.code,
                  fire: jSpec.firepowerRating,
                  armor: jSpec.armorRating,
                  mob: jSpec.mobilityRating,
                  stats: [
                    ["مقاومت", `${jSpec.maxHp} HP`],
                    ["موشک", `${jSpec.maxMissiles}× IR/BVR`],
                    ["سرعت", `${Math.round(jSpec.boostSpeed * 3.6)} km/h`],
                    ["فلیر", `${jSpec.maxFlares}× Flare`],
                  ],
                };
              })()
            : {
                classFa: activeTank.classFa,
                labelFa: activeTank.labelFa,
                caliber: activeTank.caliberLabel,
                fire: activeTank.firepowerRating,
                armor: activeTank.armorRating,
                mob: activeTank.mobilityRating,
                stats: [
                  ["مقاومت", `${activeTank.maxHp} HP`],
                  ["وزن", `${activeTank.massTons} t`],
                  ["حداکثر سرعت", `${Math.round(activeTank.maxBoostFwd * 3.6)} km/h`],
                  ["چرخش برجک", yawLimitDeg !== null ? `ARC ±${yawLimitDeg}°` : `${traverseDegPerSec}°/s`],
                ],
              };

    const classTabs: Array<{ id: PlayableClass; label: string; sub: string; icon: "tank" | "infantry" | "heli" | "jet" }> = [
      { id: "tank", label: "تانک‌ها (۶)", sub: "ARMOR", icon: "tank" },
      { id: "infantry", label: "پیاده‌نظام", sub: "COMMANDO", icon: "infantry" },
      { id: "helicopter", label: "بالگرد H-52", sub: "GUNSHIP", icon: "heli" },
      { id: "jet", label: "جت‌ها (۴)", sub: "FIGHTERS", icon: "jet" },
    ];

    const battleModeOptions: Array<{ id: BattleSubMode; label: string; desc: string }> = [
      { id: "combined", label: "ترکیبی", desc: "زمینی + هوایی" },
      { id: "ground", label: "تمام‌زمینی", desc: "بدون هواپیما" },
      { id: "air", label: "تمام‌هوایی", desc: "جنگ جت‌ها" },
      { id: "tdm", label: "تیم‌دث‌مچ", desc: "۲۵ امتیاز" },
    ];

    return (
      <div
        className={`pointer-events-none fixed inset-0 flex flex-col justify-between ${
          forceLandscape ? "p-2.5" : "p-3 sm:p-4 md:p-6"
        }`}
      >
        {/* Top Row: Brand + Class Switcher + CTAs (RTL Right) & Stat Card (RTL Left) */}
        <div className={`flex items-start justify-between ${forceLandscape ? "gap-3" : "gap-2 sm:gap-4"}`}>
          <div className={`flex flex-col items-start w-full ${forceLandscape ? "gap-1.5 max-w-[440px]" : "gap-2 sm:gap-3 max-w-md"}`}>
            <div className={`flex items-center ${forceLandscape ? "gap-2" : "gap-2.5 sm:gap-3.5"}`}>
              <svg
                viewBox="0 0 84 84"
                className={forceLandscape ? "w-9 h-9 shrink-0" : "w-10 h-10 sm:w-13 sm:h-13 md:w-15 md:h-15 shrink-0"}
                aria-hidden="true"
              >
                <polygon
                  points="42,4 78,24 78,60 42,80 6,60 6,24"
                  fill="rgba(22,19,14,0.88)"
                  stroke="#e3b459"
                  strokeWidth="2.8"
                />
                <polygon
                  points="42,12 70,28 70,56 42,72 14,56 14,28"
                  fill="none"
                  stroke="rgba(227,180,89,0.38)"
                  strokeWidth="1.2"
                />
                <path d="M21 50 L25 43 L56 43 L62 50 Z" fill="#e3b459" />
                <rect x="20" y="51" width="44" height="6" rx="3" fill="#c79540" />
                <path d="M32 42 L36 33 L52 33 L56 42 Z" fill="#f4e6c8" />
                <rect x="52" y="35.5" width="20" height="3.2" fill="#f4e6c8" />
              </svg>
              <div className="flex flex-col">
                <h1 className={`${forceLandscape ? "text-xl" : "text-2xl sm:text-3xl md:text-4xl"} font-extrabold tracking-tight text-[#fbf3e2] hud-text-shadow leading-none`}>
                  آهنین
                </h1>
                <span className={`font-tactical ${forceLandscape ? "text-[9px] mt-0.5" : "text-[10px] sm:text-xs md:text-sm mt-0.5 sm:mt-1"} tracking-[0.2em] text-[#e3b459] hud-text-shadow`} dir="ltr">
                  IRONCLAD · COMBINED ARMS
                </span>
              </div>
            </div>

            {/* 4-Class Hangar Selector (Tanks / Commando Infantry / Attack Helicopter / Fighter Jet) */}
            <div data-class-selector="true" className={`pointer-events-auto grid ${forceLandscape ? "grid-cols-4 gap-1" : "grid-cols-2 sm:grid-cols-4 gap-1.5"} w-full`}>
              {classTabs.map((ct) => {
                const active = hud.playerClass === ct.id;
                return (
                  <button
                    key={ct.id}
                    type="button"
                    data-class-btn={ct.id}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectClass(ct.id);
                    }}
                    className={`cursor-pointer px-2.5 py-2 border flex flex-col items-start gap-0.5 transition-colors ${
                      active
                        ? "hud-plate-strong border-[#e3b459] text-[#fff6df] shadow-[0_0_16px_rgba(227,180,89,0.28)]"
                        : "bg-[#1a1610]/85 border-[#5c4f37]/70 hover:border-[#b59454] text-[#cbb992]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      {ct.icon === "tank" && <Shield className="w-3.5 h-3.5 text-[#e3b459]" />}
                      {ct.icon === "infantry" && <Users className="w-3.5 h-3.5 text-[#65e68b]" />}
                      {ct.icon === "heli" && <Navigation className="w-3.5 h-3.5 text-[#62f2ff]" />}
                      {ct.icon === "jet" && <Plane className="w-3.5 h-3.5 text-[#ffd269]" />}
                      <span>{ct.label}</span>
                    </div>
                    <span className="font-tactical text-[9px] tracking-widest opacity-80" dir="ltr">
                      {ct.sub}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 4 Battle Mode Selector: Combined / Ground-Only / Air-Only / TDM */}
            <div data-battle-mode-selector="true" className={`pointer-events-auto grid ${forceLandscape ? "grid-cols-4 gap-1" : "grid-cols-2 sm:grid-cols-4 gap-1.5"} w-full`}>
              {battleModeOptions.map((bm) => {
                const active = hud.battleSubMode === bm.id;
                return (
                  <button
                    key={bm.id}
                    type="button"
                    data-battle-mode-btn={bm.id}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectBattleSubMode(bm.id);
                    }}
                    className={`cursor-pointer ${forceLandscape ? "px-1.5 py-1" : "px-2 py-1.5"} border flex flex-col items-center gap-0.5 transition-colors ${
                      active
                        ? "bg-[#e36434]/30 border-[#ff9f5a] text-[#fff6e5]"
                        : "bg-[#1a1610]/85 border-[#5c4f37]/70 hover:border-[#e3b459] text-[#cbb992]"
                    }`}
                  >
                    <span className={`${forceLandscape ? "text-[11px]" : "text-xs"} font-extrabold`}>{bm.label}</span>
                    <span className="text-[9px] opacity-85">{bm.desc}</span>
                  </button>
                );
              })}
            </div>

            <div className={`flex ${forceLandscape ? "flex-row items-center gap-2 w-auto" : "flex-col gap-2 w-full sm:w-[270px]"}`}>
              <button
                ref={startBattleRef}
                type="button"
                data-start-battle="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onStartBattle();
                }}
                className={`pointer-events-auto cursor-pointer flex items-center justify-center gap-2 ${forceLandscape ? "px-5 py-2 text-sm" : "px-7 py-3 text-base"} font-extrabold tracking-wide text-[#19120c] bg-[#e36434] hover:bg-[#f27846] active:scale-[0.98] transition-transform rounded-sm shadow-[0_8px_24px_rgba(0,0,0,0.5)] border border-[#ffb085] whitespace-nowrap`}
              >
                <Swords className="w-5 h-5" />
                <span>
                  {hud.battleSubMode === "air"
                    ? "ورود به جنگ هوایی"
                    : hud.battleSubMode === "ground"
                      ? "ورود به جنگ زمینی"
                      : hud.battleSubMode === "tdm"
                        ? "ورود به تیم‌دث‌مچ"
                        : "ورود به نبرد ترکیبی"}
                </span>
              </button>

              <button
                type="button"
                data-start="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onStartRange();
                }}
                className="pointer-events-auto cursor-pointer flex items-center justify-center gap-2 px-7 py-2 text-sm font-bold text-[#f7ebd1] bg-[#1a1610]/85 hover:bg-[#2a2319] border border-[#e3b459]/75 hover:border-[#f0c774] active:scale-[0.98] transition-colors rounded-sm"
              >
                <Play className="w-4 h-4 fill-current text-[#e3b459]" />
                <span>میدان تیر تمرینی</span>
              </button>
            </div>
          </div>

          {/* Top-Left (RTL End): Dynamic Selected Unit Stat Card */}
          <div className="hidden sm:flex hud-plate-strong p-4 w-[268px] md:w-[300px] flex-col gap-3 pointer-events-auto border border-[#e3b459]/45">
            <div className="flex items-start justify-between border-b border-[#5c4f37]/50 pb-2">
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold text-[#e3b459]">{classSpecs.classFa}</span>
                <span className="text-lg font-extrabold text-[#fbf3e2] leading-tight mt-0.5">
                  {classSpecs.labelFa}
                </span>
              </div>
              <span
                className="font-tactical text-xs font-bold px-2 py-0.5 bg-[#e3b459]/20 border border-[#e3b459]/60 text-[#ffe8b3]"
                dir="ltr"
              >
                {classSpecs.caliber}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px] text-[#e5d5b3]">
                  <span className="flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-[#ff8652]" />
                    قدرت آتش
                  </span>
                  <span className="font-tactical tabular-nums" dir="ltr">
                    {classSpecs.fire}
                  </span>
                </div>
                <div className="h-1.5 bg-[#2a2319] overflow-hidden">
                  <div className="h-full bg-[#e36434] transition-all duration-300" style={{ width: `${classSpecs.fire}%` }} />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px] text-[#e5d5b3]">
                  <span className="flex items-center gap-1">
                    <Shield className="w-3.5 h-3.5 text-[#6cc6e0]" />
                    زره و دوام
                  </span>
                  <span className="font-tactical tabular-nums" dir="ltr">
                    {classSpecs.armor}
                  </span>
                </div>
                <div className="h-1.5 bg-[#2a2319] overflow-hidden">
                  <div className="h-full bg-[#59b6d4] transition-all duration-300" style={{ width: `${classSpecs.armor}%` }} />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px] text-[#e5d5b3]">
                  <span className="flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-[#e3b459]" />
                    تحرک و سرعت
                  </span>
                  <span className="font-tactical tabular-nums" dir="ltr">
                    {classSpecs.mob}
                  </span>
                </div>
                <div className="h-1.5 bg-[#2a2319] overflow-hidden">
                  <div className="h-full bg-[#e3b459] transition-all duration-300" style={{ width: `${classSpecs.mob}%` }} />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-2 pt-2.5 border-t border-[#5c4f37]/45 text-[11px]">
              {classSpecs.stats.map(([label, val]) => (
                <div key={label} className="flex items-center justify-between gap-2 whitespace-nowrap text-[#cbb992]">
                  <span>{label}</span>
                  <span className="font-tactical font-bold text-[#fbf3e2]" dir="ltr">
                    {val}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom-Center: 6-Tank Crew Lineup OR Selected Unit Arsenal Overview */}
        <div className="w-full flex flex-col items-center gap-1.5 sm:gap-2">
          {hud.playerClass === "tank" ? (
            <div className={`pointer-events-auto grid ${forceLandscape ? "grid-cols-6 gap-1.5" : "grid-cols-3 md:grid-cols-6 gap-1.5 sm:gap-2"} w-full max-w-[1040px]`}>
              {TANK_ORDER.map((tid, idx) => {
                const t = TANK_SPECS[tid];
                const selected = hud.tankId === tid;
                return (
                  <button
                    key={tid}
                    type="button"
                    data-hangar-tank={tid}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectTank(tid);
                    }}
                    className={`cursor-pointer p-1.5 sm:p-2.5 border text-right transition-colors ${
                      selected
                        ? "hud-plate-strong border-[#e3b459] shadow-[0_0_20px_rgba(227,180,89,0.28)]"
                        : "bg-[#1a1610]/82 border-[#5c4f37]/70 hover:border-[#b59454] text-[#d5c5a2]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1" dir="ltr">
                      <span className="font-tactical text-[9px] sm:text-[10px] text-[#e3b459] whitespace-nowrap">[F{idx + 1}]</span>
                      <span className="font-tactical text-[9px] sm:text-[10px] px-1 sm:px-1.5 py-0.5 bg-[#0f0c08]/75 text-[#d4b882] whitespace-nowrap">
                        {t.caliberLabel}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between mt-1 sm:mt-1.5 gap-1">
                      <span className="font-tactical text-xs sm:text-sm font-extrabold text-[#fbf3e2] whitespace-nowrap" dir="ltr">
                        {t.code}
                      </span>
                      <span className="text-[9px] sm:text-[10px] font-semibold text-[#e3c992] truncate">{t.classFa}</span>
                    </div>
                    <div className="mt-1.5 sm:mt-2 h-1 bg-[#2e261c] flex overflow-hidden">
                      <div className="h-full bg-[#e3b459]" style={{ width: `${t.firepowerRating}%` }} />
                    </div>
                  </button>
                );
              })}
            </div>
          ) : hud.playerClass === "jet" ? (
            <div data-hangar-jet-lineup="true" className="pointer-events-auto grid grid-cols-2 md:grid-cols-4 gap-2.5 w-full max-w-[920px]">
              {JET_ORDER.map((jid) => {
                const j = JET_SPECS[jid];
                const selected = hud.jetId === jid;
                return (
                  <button
                    key={jid}
                    type="button"
                    data-hangar-jet={jid}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectJet(jid);
                    }}
                    className={`cursor-pointer p-3 border text-right transition-colors ${
                      selected
                        ? "hud-plate-strong border-[#62f2ff] shadow-[0_0_20px_rgba(98,242,255,0.28)]"
                        : "bg-[#1a1610]/85 border-[#5c4f37]/70 hover:border-[#62f2ff]/70 text-[#d5c5a2]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5" dir="ltr">
                      <span className="font-tactical text-xs font-extrabold text-[#62f2ff]">{j.code}</span>
                      <span className="font-tactical text-[10px] px-1.5 py-0.5 bg-[#0f0c08]/75 text-[#ffd269]">
                        {j.maxMissiles}× AAM
                      </span>
                    </div>
                    <div className="text-sm font-extrabold text-[#fbf3e2] mt-1">{j.classFa}</div>
                    <div className="text-[10px] text-[#cbb992] mt-0.5" dir="ltr">{j.armLabel}</div>
                    <div className="mt-2 h-1 bg-[#2e261c] flex overflow-hidden">
                      <div className="h-full bg-[#62f2ff]" style={{ width: `${j.mobilityRating}%` }} />
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="pointer-events-auto grid grid-cols-3 gap-2.5 w-full max-w-[780px]">
              {(hud.playerClass === "infantry"
                ? [
                    { code: "[1] M4-5.56", title: "تفنگ تهاجمی خودکار", desc: "دقت بالا در نبرد شهری و زوم V" },
                    { code: "[2] AT-84 RPG", title: "راکت ضدزره سنگین", desc: "نفوذ مستقیم به تانک و پدافند SAM" },
                    { code: "[Q/E] GEAR", title: "نارنجک و بسته پزشکی", desc: "انفجار ترکش‌دار + بازیابی +75 HP" },
                  ]
                : [
                    { code: "LMB · 30MM", title: "توپ سه‌لول دماغه", desc: "رگبار سریع ضد تانک، پدافند و پیاده" },
                    { code: "[Space/2] 16×", title: "غلاف راکت هیدرا ۷۰", desc: "شلیک رگباری راکت‌های انفجاری" },
                    { code: "[F/3] 4× ATGM", title: "موشک ضدزره + [X] فلیر", desc: "قفل هوشمند + انحراف موشک دشمن" },
                  ]
              ).map((item) => (
                <div key={item.code} className="hud-plate-strong p-3 border border-[#e3b459]/55 text-right">
                  <span className="font-tactical text-[10px] text-[#62f2ff]" dir="ltr">
                    {item.code}
                  </span>
                  <div className="text-sm font-extrabold text-[#fbf3e2] mt-0.5">{item.title}</div>
                  <div className="text-[11px] text-[#cbb992] mt-1">{item.desc}</div>
                </div>
              ))}
            </div>
          )}

          <p className="hidden md:block text-[11px] font-medium text-[#fff4dd]/85 hud-text-shadow tracking-wide" dir="ltr">
            {hud.playerClass === "helicopter"
              ? "W/S Thrust · A/D Yaw · E/Q Alt · Ctrl Hover · LMB 30mm · Space Hydra · F Hellfire · X Flares · H Switch"
              : hud.playerClass === "jet"
                ? "W/S Dive-Climb · A/D Bank · Shift Boost · Ctrl Airbrake · LMB Cannon · F Guided Missile · X Flares · Space Bomb · H Switch"
                : hud.playerClass === "infantry"
                  ? "WASD Move · Shift Sprint · Right-Drag Look · V ADS · 1 Rifle · 2 AT-84 RPG · Q Grenade · E Medkit · H Switch"
                  : "WASD Move · Mouse Aim · Space Fire · Q MG · X Smoke · E Repair · 4 Artillery · N Thermal · F1-F6 Tanks · H Switch"}
          </p>
        </div>
      </div>
    );
  }

  const activeAmmo = AMMO_SPECS[hud.ammo];
  const inGunnerScope = hud.cameraMode === "gunner" && !hud.inShellCam && hud.phase === "playing";
  const hpRatio = Math.max(0, Math.min(1, hud.activeHp / Math.max(1, hud.activeMaxHp)));
  const hpColor = hpRatio > 0.55 ? "#65e68b" : hpRatio > 0.28 ? "#e3b459" : "#ff523d";
  const accuracy = hud.shotsFired > 0 ? Math.round((hud.hitsCount / hud.shotsFired) * 100) : 0;

  // --- PLAYING / PAUSED / VICTORY / DEFEAT HUD ---
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden">
      {/* Subtle FLIR Thermal Optic Frame */}
      {hud.thermalEnabled && hud.phase === "playing" && (
        <div
          data-thermal-overlay="true"
          className="pointer-events-none fixed inset-0 border-[3px] border-[#45f0a5]/45"
          style={{
            background:
              "radial-gradient(circle at center, rgba(16,42,30,0) 56%, rgba(8,28,20,0.42) 100%)",
          }}
        >
          <div
            className="absolute top-[74px] right-4 px-2 py-0.5 bg-[#0a1d14]/85 border border-[#45f0a5]/70 font-tactical text-[10px] font-bold tracking-widest text-[#7dffc2]"
            dir="ltr"
          >
            FLIR · WHITE-HOT
          </div>
        </div>
      )}

      {/* Subtle Incoming Armor Hit Red Vignette */}
      {hud.damageFlash > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background: `radial-gradient(circle at center, rgba(255,40,20,0) 46%, rgba(220,38,20,${(
              hud.damageFlash * 0.55
            ).toFixed(3)}) 100%)`,
          }}
        />
      )}

      {/* Zero-GC Pooled Screen-Space Markers (Crimson Enemies & Emerald Moving Allies) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {Array.from({ length: MAX_ENEMY_MARKERS }).map((_, idx) => (
          <div
            key={idx}
            ref={(el) => {
              if (enemyMarkerRefs.current) enemyMarkerRefs.current[idx] = el;
            }}
            data-enemy-marker={idx}
            data-ally="false"
            className="group pointer-events-none fixed top-0 left-0 opacity-0 will-change-transform flex flex-col items-center gap-0.5"
          >
            <div
              className="flex items-center gap-1.5 px-1.5 py-0.5 bg-[#1a0d0b]/85 border border-[#ff4d3b]/85 group-data-[ally=true]:bg-[#0b1f14]/85 group-data-[ally=true]:border-[#45e68b]/85 leading-none"
              dir="ltr"
            >
              <span
                className="font-tactical text-[10px] font-bold text-[#ff7362] group-data-[ally=true]:text-[#65f0a2]"
                data-marker-code
              >
                M-74
              </span>
              <span className="font-tactical text-[9px] text-[#ffe0d6] group-data-[ally=true]:text-[#dfffec]" data-marker-dist>
                0M
              </span>
            </div>
            <div className="w-10 h-1 bg-[#2b100c] group-data-[ally=true]:bg-[#0f2b1c] overflow-hidden border border-[#ff4d3b]/50 group-data-[ally=true]:border-[#45e68b]/50">
              <div
                className="h-full bg-[#ff4532] group-data-[ally=true]:bg-[#45e68b]"
                data-marker-hp
                style={{ width: "100%" }}
              />
            </div>
            <div className="w-2.5 h-2.5 rotate-45 bg-[#ff3b2f] group-data-[ally=true]:bg-[#45e68b] border border-[#ffe5dc] -mt-0.5" />
          </div>
        ))}
      </div>

      {/* War Thunder Stadiametric Gunner Optic Overlay (zero backdrop-filter!) */}
      {inGunnerScope && (
        <div
          className="pointer-events-none fixed inset-0 flex items-center justify-center"
          style={{
            background:
              "radial-gradient(circle at center, rgba(0,0,0,0) 42%, rgba(8,10,7,0.45) 68%, rgba(4,5,3,0.92) 96%)",
          }}
        >
          <svg
            viewBox="0 0 800 500"
            className="w-[min(92vw,960px)] h-[min(78vh,600px)] opacity-90"
            aria-hidden="true"
          >
            <line
              x1="120"
              y1="250"
              x2="365"
              y2="250"
              stroke={hud.thermalEnabled ? "rgba(10,36,24,0.65)" : "rgba(255,248,230,0.45)"}
              strokeWidth="3.0"
            />
            <line
              x1="435"
              y1="250"
              x2="680"
              y2="250"
              stroke={hud.thermalEnabled ? "rgba(10,36,24,0.65)" : "rgba(255,248,230,0.45)"}
              strokeWidth="3.0"
            />
            <line
              x1="120"
              y1="250"
              x2="365"
              y2="250"
              stroke={hud.thermalEnabled ? "#7dffc2" : "#151610"}
              strokeWidth="1.6"
            />
            <line
              x1="435"
              y1="250"
              x2="680"
              y2="250"
              stroke={hud.thermalEnabled ? "#7dffc2" : "#151610"}
              strokeWidth="1.6"
            />
            {[-200, -160, -120, -80, -40, 40, 80, 120, 160, 200].map((dx) => {
              const x = 400 + dx;
              const major = Math.abs(dx) % 80 === 0;
              return (
                <g key={dx}>
                  <line
                    x1={x}
                    y1={major ? 241 : 244}
                    x2={x}
                    y2={major ? 259 : 256}
                    stroke={hud.thermalEnabled ? "#7dffc2" : "#151610"}
                    strokeWidth="1.5"
                  />
                  {major && (
                    <text
                      x={x}
                      y="235"
                      textAnchor="middle"
                      fill={hud.thermalEnabled ? "#7dffc2" : "#151610"}
                      stroke={hud.thermalEnabled ? "rgba(6,20,14,0.8)" : "rgba(255,248,230,0.55)"}
                      strokeWidth="0.6"
                      paintOrder="stroke"
                      fontSize="11"
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      {Math.abs(dx) / 10}
                    </text>
                  )}
                </g>
              );
            })}
            <line x1="400" y1="264" x2="400" y2="410" stroke={hud.thermalEnabled ? "#7dffc2" : "#1b1c15"} strokeWidth="1.2" />
            {[
              { y: 282, label: "2" },
              { y: 312, label: "4" },
              { y: 344, label: "6" },
              { y: 378, label: "8" },
            ].map((tick) => (
              <g key={tick.label}>
                <line x1="388" y1={tick.y} x2="412" y2={tick.y} stroke={hud.thermalEnabled ? "#7dffc2" : "#1b1c15"} strokeWidth="1.5" />
                <text
                  x="420"
                  y={tick.y + 4}
                  fill={hud.thermalEnabled ? "#7dffc2" : "#1b1c15"}
                  fontSize="11"
                  fontFamily="monospace"
                  fontWeight="bold"
                >
                  {tick.label}
                </text>
              </g>
            ))}
            <path d="M391 258 L400 250 L409 258" fill="none" stroke={hud.thermalEnabled ? "#7dffc2" : "#1b1c15"} strokeWidth="1.8" />
            <text
              x="132"
              y="218"
              fill="rgba(251,243,226,0.9)"
              fontSize="13"
              fontFamily="monospace"
              fontWeight="bold"
              stroke="rgba(0,0,0,0.6)"
              strokeWidth="0.4"
            >
              {activeTank.caliberLabel} · {hud.gunnerZoom === 2 ? "2.0x" : "1.0x"}
            </text>
            <text
              x="668"
              y="218"
              textAnchor="end"
              fill="rgba(251,243,226,0.9)"
              fontSize="13"
              fontFamily="monospace"
              fontWeight="bold"
              stroke="rgba(0,0,0,0.6)"
              strokeWidth="0.4"
            >
              {hud.rangeMeters}M · {hud.barrelPitchDeg >= 0 ? "+" : ""}
              {hud.barrelPitchDeg}°
            </text>
          </svg>
        </div>
      )}

      {/* War Thunder Top-Center Tickets, A/B/C Capture Zones, Wave & SP Scoreboard */}
      {hud.mode === "battle" && (
        <div
          data-battle-scoreboard="true"
          className={`pointer-events-none fixed ${
            forceLandscape ? "top-2.5" : "top-[78px] sm:top-2.5 lg:top-3"
          } inset-x-0 flex flex-col items-center gap-1 lg:gap-1.5`}
        >
          <div className="hud-plate-strong px-2 py-1 lg:px-3.5 lg:py-1.5 flex items-center gap-2 lg:gap-3 border border-[#e3b459]/45">
            {hud.battleSubMode === "tdm" ? (
              <>
                <div className="flex flex-col items-start gap-0.5 min-w-[74px] lg:min-w-[92px]">
                  <div className="flex items-center justify-between w-full text-[9px] lg:text-[10px] whitespace-nowrap gap-2">
                    <span className="font-bold text-[#65e68b]">خودی</span>
                    <span className="font-tactical text-xs lg:text-sm font-extrabold text-[#e5ffec] tabular-nums" dir="ltr">
                      {hud.tdmAllyKills}/{hud.tdmTargetKills}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[#192b1f] overflow-hidden">
                    <div
                      className="h-full bg-[#45e68b] transition-all duration-300"
                      style={{ width: `${Math.min(100, (hud.tdmAllyKills / Math.max(1, hud.tdmTargetKills)) * 100)}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-col items-center px-2 lg:px-3 border-x border-[#5c4f37]/50" dir="ltr">
                  <span className="font-tactical text-[10px] lg:text-xs font-extrabold text-[#ffd269]">TDM</span>
                  <span className="text-[8px] font-bold text-[#cbb992]">VS</span>
                </div>

                <div className="flex flex-col items-end gap-0.5 min-w-[74px] lg:min-w-[92px]">
                  <div className="flex items-center justify-between w-full text-[9px] lg:text-[10px] whitespace-nowrap gap-2">
                    <span className="font-tactical text-xs lg:text-sm font-extrabold text-[#ffe2de] tabular-nums" dir="ltr">
                      {hud.tdmEnemyKills}/{hud.tdmTargetKills}
                    </span>
                    <span className="font-bold text-[#ff5c48]">دشمن</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#2e120e] overflow-hidden flex justify-end">
                    <div
                      className="h-full bg-[#ff4b38] transition-all duration-300"
                      style={{ width: `${Math.min(100, (hud.tdmEnemyKills / Math.max(1, hud.tdmTargetKills)) * 100)}%` }}
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Allied Tickets Bar */}
                <div className="flex flex-col items-start gap-0.5 min-w-[66px] lg:min-w-[78px]">
                  <div className="flex items-center justify-between w-full text-[9px] lg:text-[10px] whitespace-nowrap">
                    <span className="font-bold text-[#65e68b]">خودی ({hud.alliesAlive})</span>
                    <span className="font-tactical font-bold text-[#e5ffec] tabular-nums" dir="ltr">
                      {hud.allyTickets}
                    </span>
                  </div>
                  <div className="w-full h-1 lg:h-1.5 bg-[#192b1f] overflow-hidden">
                    <div
                      className="h-full bg-[#45e68b] transition-all duration-300"
                      style={{ width: `${Math.min(100, (hud.allyTickets / 1000) * 100)}%` }}
                    />
                  </div>
                </div>

                {/* Capture Zones A / B / C (LTR to match minimap West->East layout) */}
                <div className="flex items-center gap-1 lg:gap-1.5 px-1.5 lg:px-2.5 border-x border-[#5c4f37]/50" dir="ltr">
                  {hud.captureZones.map((zone) => {
                    const borderColor =
                      zone.owner === "ally"
                        ? "border-[#45e68b] bg-[#0f2b1c] text-[#65f0a2]"
                        : zone.owner === "enemy"
                          ? "border-[#ff4b38] bg-[#2e120e] text-[#ff7c6b]"
                          : "border-[#e3b459]/70 bg-[#1f1a12] text-[#f5e7c9]";
                    return (
                      <div
                        key={zone.id}
                        data-zone-badge={zone.id}
                        className={`relative w-5 h-5 lg:w-7 lg:h-7 flex items-center justify-center border font-tactical text-[10px] lg:text-xs font-extrabold ${borderColor} ${
                          zone.contested ? "animate-pulse" : ""
                        }`}
                      >
                        <span>{zone.id}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Enemy Tickets Bar */}
                <div className="flex flex-col items-end gap-0.5 min-w-[66px] lg:min-w-[78px]">
                  <div className="flex items-center justify-between w-full text-[9px] lg:text-[10px] whitespace-nowrap">
                    <span className="font-tactical font-bold text-[#ffe2de] tabular-nums" dir="ltr">
                      {hud.enemyTickets}
                    </span>
                    <span className="font-bold text-[#ff5c48]">دشمن ({hud.enemiesAlive})</span>
                  </div>
                  <div className="w-full h-1 lg:h-1.5 bg-[#2e120e] overflow-hidden flex justify-end">
                    <div
                      className="h-full bg-[#ff4b38] transition-all duration-300"
                      style={{ width: `${Math.min(100, (hud.enemyTickets / 1000) * 100)}%` }}
                    />
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 lg:gap-2 text-[9px] lg:text-[10px] font-bold flex-wrap justify-center">
            <span className="hud-plate px-1.5 lg:px-2.5 py-0.5 text-[#e3b459]">
              موج {hud.wave}/{hud.maxWaves}
            </span>
            <span className="hidden lg:inline hud-plate px-2 py-0.5 text-[#b5f2c9]">
              پیاده: {hud.infantryAlliesAlive} vs {hud.infantryEnemiesAlive}
            </span>
            <span className="hud-plate px-1.5 lg:px-2.5 py-0.5 font-tactical text-[#ffe8b3]" dir="ltr">
              K:{hud.kills}
            </span>
            <span
              data-sp-counter="true"
              className="hud-plate px-1.5 lg:px-2.5 py-0.5 font-tactical text-[#62f2ff] border-[#62f2ff]/60"
              dir="ltr"
            >
              SP:{hud.scoreSp}
            </span>
            {hud.comboCount >= 2 && (
              <span
                data-combo-badge="true"
                className="hud-plate-strong px-2 lg:px-2.5 py-0.5 font-tactical text-[#ffd269] border-[#ffd269] animate-pulse"
                dir="ltr"
              >
                ×{hud.comboCount}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Live Battle Kill Feed (Top-Left below utility buttons, desktop only to avoid mobile/tablet overlap) */}
      {hud.mode === "battle" && hud.killFeed.length > 0 && (
        <div
          data-kill-feed="true"
          className="hidden lg:flex pointer-events-none fixed top-16 left-4 flex-col gap-1 items-start max-w-[260px]"
        >
          {hud.killFeed.map((entry) => (
            <div
              key={entry.id}
              className={`hud-plate px-2.5 py-1 flex items-center gap-1.5 text-[10px] font-bold border ${
                entry.team === "ally"
                  ? "border-[#65e68b]/55 text-[#e5ffec]"
                  : entry.team === "air"
                    ? "border-[#62f2ff]/60 text-[#d6fbff]"
                    : entry.team === "combo"
                      ? "border-[#ffd269]/75 text-[#fff2c4]"
                      : "border-[#ff5c48]/60 text-[#ffe2de]"
              }`}
            >
              <span dir="auto">{entry.text}</span>
            </div>
          ))}
        </div>
      )}

      {/* Directional Threat Indicator Arc + Exact Attacker Attribution (Works in Jet, Heli, Tank & Commando!) */}
      {hud.phase === "playing" && hud.threatAngleDeg !== null && hud.lastAttackerLabel && (
        <div
          data-threat-indicator="true"
          className="pointer-events-none fixed inset-0 flex items-center justify-center"
        >
          <div
            className="relative w-52 h-52"
            style={{ transform: `rotate(${hud.threatAngleDeg}deg)` }}
          >
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-16 h-2 bg-[#ff3b2f] shadow-[0_0_16px_rgba(255,59,47,0.9)]" />
          </div>
          <div className="absolute bottom-[36%] px-3 py-1 bg-[#290b08]/90 border border-[#ff4d3b] text-xs font-extrabold text-[#ffe4dc]">
            حمله از: {hud.lastAttackerLabel}
          </div>
        </div>
      )}

      {/* RWR Urgent Incoming Missile Warning */}
      {hud.phase === "playing" && hud.missileIncomingWarning && (
        <div
          data-missile-warning="true"
          className={`pointer-events-none fixed ${
            forceLandscape ? "top-[116px]" : "top-[188px] sm:top-[116px] lg:top-32"
          } inset-x-0 flex justify-center px-2`}
        >
          <div className="px-3 lg:px-4 py-1 lg:py-1.5 bg-[#380b08]/92 border-2 border-[#ff3b2f] animate-pulse flex items-center gap-2 text-[#ffe5dc] font-extrabold text-[10px] lg:text-xs">
            <Zap className="w-3.5 h-3.5 lg:w-4 lg:h-4 text-[#ffd269]" />
            <span>هشدار موشک ({hud.missileIncomingCount}) — فلیر بزنید</span>
          </div>
        </div>
      )}

      {/* Piloted Fighter Jet Flight Telemetry Strip, Own HP, Guided Missile Lock Reticle & RWR */}
      {hud.aircraftMode === "pilot" && (() => {
        const jSpec = JET_SPECS[hud.jetId];
        const jHpPct = Math.max(0, Math.min(100, (hud.aircraftHp / Math.max(1, hud.aircraftMaxHp)) * 100));
        const jHpColor = jHpPct > 55 ? "#65e68b" : jHpPct > 28 ? "#e3b459" : "#ff4d3b";
        return (
          <>
            <div
              data-aircraft-hud="true"
              className={`pointer-events-none fixed ${
                forceLandscape ? "top-[78px]" : "top-[144px] sm:top-[78px] lg:top-20"
              } inset-x-0 flex justify-center px-2`}
            >
              <div className="hud-plate-strong px-2 lg:px-4 py-1 lg:py-1.5 flex flex-wrap items-center justify-center gap-2 lg:gap-4 border border-[#62f2ff]">
                <div className="flex items-center gap-1 text-[#62f2ff] font-bold text-[11px] sm:text-xs">
                  <Plane className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  <span dir="ltr">{jSpec.code}</span>
                </div>
                <div className="flex items-center gap-1.5" dir="ltr">
                  <div className="w-12 sm:w-16 h-1.5 sm:h-2 bg-[#231d16] border border-[#5c4f37]/70 overflow-hidden">
                    <div className="h-full" style={{ width: `${jHpPct}%`, backgroundColor: jHpColor }} />
                  </div>
                  <span className="font-tactical text-[10px] sm:text-xs font-bold text-[#fbf3e2]">
                    {hud.aircraftHp}/{hud.aircraftMaxHp}
                  </span>
                </div>
                <div className="flex items-baseline gap-0.5 font-tactical text-xs sm:text-sm text-[#fbf3e2]" dir="ltr">
                  <span className="font-bold">{hud.aircraftSpeedKmh}</span>
                  <span className="text-[9px] sm:text-[10px] text-[#cbb992]">KM/H</span>
                </div>
                <div className="hidden sm:flex items-baseline gap-1 font-tactical text-sm text-[#fbf3e2]" dir="ltr">
                  <span className="font-bold">{hud.aircraftAltM}</span>
                  <span className="text-[10px] text-[#cbb992]">M</span>
                </div>
                <div className="flex items-baseline gap-0.5 font-tactical text-xs sm:text-sm text-[#ffd269]" dir="ltr">
                  <span className="font-bold">{hud.aircraftMissilesLeft}</span>
                  <span className="text-[9px] sm:text-[10px] text-[#cbb992]">AAM</span>
                </div>
                <div className="flex items-baseline gap-0.5 font-tactical text-xs sm:text-sm text-[#65e68b]" dir="ltr">
                  <span className="font-bold">{hud.aircraftFlaresLeft}</span>
                  <span className="text-[9px] sm:text-[10px] text-[#cbb992]">FLR</span>
                </div>
                <div className="hidden sm:flex items-baseline gap-1 font-tactical text-sm text-[#ff9f5a]" dir="ltr">
                  <span className="font-bold">{hud.aircraftBombsLeft}</span>
                  <span className="text-[10px] text-[#cbb992]">BOMB</span>
                </div>
                <span className="hidden md:inline font-tactical text-[10px] text-[#ff7362]" dir="ltr">
                  JETS:{hud.enemyJetsAlive} SAM:{hud.enemySamsAlive}
                </span>
                {hud.aircraftAirbrake && (
                  <span className="font-tactical text-[10px] font-bold px-1.5 py-0.5 bg-[#62f2ff]/20 border border-[#62f2ff] text-[#62f2ff]" dir="ltr">
                    AIRBRAKE
                  </span>
                )}
              </div>
            </div>

            {/* Center IR / Radar Seeker Lock-On Reticle */}
            <div className="pointer-events-none fixed inset-0 flex flex-col items-center justify-center gap-2">
              <svg viewBox="0 0 96 96" className="w-24 h-24 opacity-90" aria-hidden="true">
                <circle
                  cx="48"
                  cy="48"
                  r="34"
                  fill="none"
                  stroke={
                    hud.aircraftLockState === "locked"
                      ? "#ff3b2f"
                      : hud.aircraftLockState === "locking"
                        ? "#ffd269"
                        : "#62f2ff"
                  }
                  strokeWidth={hud.aircraftLockState === "locked" ? "2.4" : "1.2"}
                  strokeDasharray={hud.aircraftLockState === "locked" ? undefined : "6 5"}
                />
                {hud.aircraftLockState !== "none" && (
                  <circle
                    cx="48"
                    cy="48"
                    r="24"
                    fill="none"
                    stroke={hud.aircraftLockState === "locked" ? "#ff3b2f" : "#ffd269"}
                    strokeWidth="2.6"
                    strokeDasharray={`${Math.round(hud.aircraftLockProgress * 151)} 160`}
                    transform="rotate(-90 48 48)"
                  />
                )}
                <path d="M26 48 H38 M58 48 H70 M48 26 V38 M48 58 V70" stroke="#ffd269" strokeWidth="1.8" />
                <circle cx="48" cy="48" r="2.2" fill="#62f2ff" />
              </svg>
              {hud.aircraftLockState !== "none" && hud.aircraftLockTargetLabel && (
                <div
                  data-lock-badge="true"
                  className={`px-2.5 py-0.5 border font-tactical text-[11px] font-extrabold ${
                    hud.aircraftLockState === "locked"
                      ? "bg-[#380b08]/92 border-[#ff3b2f] text-[#ff8675]"
                      : "bg-[#241c0d]/90 border-[#ffd269] text-[#ffd269]"
                  }`}
                  dir="ltr"
                >
                  {hud.aircraftLockState === "locked" ? "LOCKED" : "LOCKING"} · {hud.aircraftLockTargetLabel} · {hud.aircraftLockTargetDistM}M
                </div>
              )}
            </div>
          </>
        );
      })()}

      {/* Z-30 Anti-Air SAM Seeker Lock-On Badge */}
      {hud.phase === "playing" &&
        hud.playerClass === "tank" &&
        hud.tankId === "z30" &&
        hud.aircraftMode === "none" &&
        hud.aircraftLockState !== "none" &&
        hud.aircraftLockTargetLabel && (
          <div className="pointer-events-none fixed inset-0 flex flex-col items-center justify-center gap-2">
            <svg viewBox="0 0 96 96" className="w-24 h-24 opacity-95" aria-hidden="true">
              <circle
                cx="48"
                cy="48"
                r="34"
                fill="none"
                stroke={hud.aircraftLockState === "locked" ? "#ff3b2f" : "#62f2ff"}
                strokeWidth={hud.aircraftLockState === "locked" ? "2.6" : "1.4"}
                strokeDasharray={hud.aircraftLockState === "locked" ? undefined : "6 5"}
              />
              <circle
                cx="48"
                cy="48"
                r="24"
                fill="none"
                stroke={hud.aircraftLockState === "locked" ? "#ff3b2f" : "#ffd269"}
                strokeWidth="2.6"
                strokeDasharray={`${Math.round(hud.aircraftLockProgress * 151)} 160`}
                transform="rotate(-90 48 48)"
              />
            </svg>
            <div
              data-z30-lock-badge="true"
              className={`px-2.5 py-0.5 border font-tactical text-[11px] font-extrabold ${
                hud.aircraftLockState === "locked"
                  ? "bg-[#380b08]/92 border-[#ff3b2f] text-[#ff8675]"
                  : "bg-[#10242c]/90 border-[#62f2ff] text-[#62f2ff]"
              }`}
              dir="ltr"
            >
              SAM {hud.aircraftLockState === "locked" ? "LOCKED" : "LOCKING"} · {hud.aircraftLockTargetLabel} · {hud.aircraftLockTargetDistM}M [F]
            </div>
          </div>
        )}

      {/* Piloted H-52 Attack Helicopter Telemetry Strip */}
      {hud.aircraftMode === "heli_pilot" && (
        <div
          data-heli-hud="true"
          className={`pointer-events-none fixed ${
            forceLandscape ? "top-[78px]" : "top-[144px] sm:top-[78px] lg:top-20"
          } inset-x-0 flex justify-center px-2`}
        >
          <div className="hud-plate-strong px-2.5 lg:px-4 py-1 lg:py-1.5 flex flex-wrap items-center justify-center gap-2 lg:gap-4 border border-[#62f2ff]">
            <div className="flex items-center gap-1.5 text-[#62f2ff] font-bold text-xs">
              <Navigation className="w-4 h-4" />
              <span>H-52 تندر</span>
            </div>
            <div className="flex items-baseline gap-1 font-tactical text-sm text-[#65e68b]" dir="ltr">
              <span className="font-bold">{hud.aircraftHp}/{hud.aircraftMaxHp}</span>
              <span className="text-[10px] text-[#cbb992]">HP</span>
            </div>
            <div className="flex items-baseline gap-1 font-tactical text-sm text-[#fbf3e2]" dir="ltr">
              <span className="font-bold">{hud.heliSpeedKmh}</span>
              <span className="text-[10px] text-[#cbb992]">KM/H</span>
            </div>
            <div className="flex items-baseline gap-1 font-tactical text-sm text-[#fbf3e2]" dir="ltr">
              <span className="font-bold">{hud.heliAltM}</span>
              <span className="text-[10px] text-[#cbb992]">M ALT</span>
            </div>
            <div className="flex items-baseline gap-1 font-tactical text-sm text-[#ffd269]" dir="ltr">
              <span className="font-bold">{hud.heliRocketsLeft}</span>
              <span className="text-[10px] text-[#cbb992]">HYDRA</span>
            </div>
            <div className="flex items-baseline gap-1 font-tactical text-sm text-[#ff8652]" dir="ltr">
              <span className="font-bold">{hud.heliMissilesLeft}</span>
              <span className="text-[10px] text-[#cbb992]">ATGM</span>
            </div>
            {hud.heliHover && (
              <span className="font-tactical text-[10px] font-bold px-1.5 py-0.5 bg-[#62f2ff]/20 border border-[#62f2ff] text-[#62f2ff]" dir="ltr">
                HOVER
              </span>
            )}
          </div>
        </div>
      )}

      {/* War Thunder Transient Hit / Penetration / Kill / Combo / Air / Capture Ribbon */}
      {hud.hitBanner && (
        <div
          key={hud.hitBanner.id}
          className={`pointer-events-none fixed ${
            hud.aircraftMode === "pilot" || hud.aircraftMode === "heli_pilot"
              ? forceLandscape ? "top-[116px]" : "top-[188px] sm:top-[116px] lg:top-32"
              : hud.mode === "battle"
                ? forceLandscape ? "top-[78px]" : "top-[146px] sm:top-[78px] lg:top-24"
                : forceLandscape ? "top-[68px]" : "top-[78px] sm:top-[68px] lg:top-16"
          } inset-x-0 flex justify-center px-2`}
        >
          <div
            data-hit-banner={hud.hitBanner.kind}
            className={`hud-plate-strong px-5 py-2 flex items-center gap-3 border-2 ${
              hud.hitBanner.kind === "combo"
                ? "border-[#ffd269] bg-[#30200b]/95 shadow-[0_0_24px_rgba(255,210,105,0.35)]"
                : hud.hitBanner.kind === "kill"
                  ? "border-[#ff523d] bg-[#2a120e]/94"
                  : hud.hitBanner.kind === "damage"
                    ? "border-[#ff3b2f] bg-[#2b0f0c]/92"
                    : hud.hitBanner.kind === "capture"
                      ? "border-[#45e68b] bg-[#0e2618]/94"
                      : hud.hitBanner.kind === "air"
                        ? "border-[#ffd269] bg-[#29210e]/94"
                        : hud.hitBanner.kind === "tactical"
                          ? "border-[#62f2ff] bg-[#0e2226]/94"
                          : hud.hitBanner.kind === "steel"
                            ? "border-[#e3b459]"
                            : hud.hitBanner.kind === "prop"
                              ? "border-[#ff7e47]"
                              : "border-[#99a1a6]"
            }`}
          >
            {hud.hitBanner.kind === "air" ? (
              <Plane className="w-4 h-4 text-[#ffd269]" />
            ) : hud.hitBanner.kind === "combo" ? (
              <Flame className="w-4 h-4 text-[#ffd269]" />
            ) : (
              <Crosshair
                className={`w-4 h-4 ${
                  hud.hitBanner.kind === "kill" || hud.hitBanner.kind === "damage"
                    ? "text-[#ff624d]"
                    : hud.hitBanner.kind === "capture"
                      ? "text-[#65f0a2]"
                      : hud.hitBanner.kind === "tactical"
                        ? "text-[#62f2ff]"
                        : hud.hitBanner.kind === "steel"
                          ? "text-[#f2c15f]"
                          : hud.hitBanner.kind === "prop"
                            ? "text-[#ff7e47]"
                            : "text-[#cbd2d6]"
                }`}
              />
            )}
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-bold text-[#fbf3e2]">{hud.hitBanner.labelFa}</span>
              <span className="font-tactical text-[10px] tracking-widest text-[#d4b882]" dir="ltr">
                {hud.hitBanner.subLabel}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Projected Dual Reticles (Zero-GC DOM refs mutated directly at 60Hz) */}
      <div
        ref={aimRef}
        className="pointer-events-none fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 opacity-0 will-change-transform"
      >
        <svg viewBox="0 0 48 48" className="w-10 h-10" aria-hidden="true">
          <circle cx="24" cy="24" r="16" fill="none" stroke="rgba(255,243,214,0.45)" strokeWidth="1.2" strokeDasharray="6 6" />
          <circle cx="24" cy="24" r="1.8" fill="rgba(255,243,214,0.9)" />
        </svg>
      </div>

      <div
        ref={barrelRef}
        data-aligned="false"
        className="group pointer-events-none fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 opacity-0 will-change-transform"
      >
        <svg viewBox="0 0 64 64" className="w-14 h-14" aria-hidden="true">
          <path
            d="M10 32 H24 M40 32 H54 M32 10 V24 M32 40 V54"
            className={
              hud.reloadProgress >= 1
                ? "stroke-[#f2c15f] group-data-[aligned=true]:stroke-[#65e68b]"
                : "stroke-[#ff6b4a]"
            }
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="32" cy="32" r="20" fill="none" stroke="rgba(16,13,9,0.55)" strokeWidth="3.2" />
          <circle
            cx="32"
            cy="32"
            r="20"
            fill="none"
            className={
              hud.reloadProgress >= 1
                ? "stroke-[#f2c15f] group-data-[aligned=true]:stroke-[#65e68b]"
                : "stroke-[#ff7e47]"
            }
            strokeWidth="2.2"
            strokeDasharray={125.66}
            strokeDashoffset={125.66 * (1 - hud.reloadProgress)}
            transform="rotate(-90 32 32)"
          />
          <circle
            cx="32"
            cy="32"
            r="2.2"
            className={
              hud.reloadProgress >= 1
                ? "fill-[#f2c15f] group-data-[aligned=true]:fill-[#65e68b]"
                : "fill-[#ff6b4a]"
            }
          />
        </svg>
      </div>

      {/* Top-Right (RTL Start): Minimal Tactical Readouts + Mobile/Tablet HP */}
      <div className="fixed top-2.5 right-2.5 lg:top-4 lg:right-4 flex flex-col items-end gap-1 lg:gap-1.5">
        <div className="flex items-stretch gap-1 lg:gap-2">
          <div className="hud-plate px-2 py-1 lg:px-3 lg:py-2 flex flex-col justify-between min-w-[68px] lg:min-w-[82px]">
            <span className="text-[8px] lg:text-[10px] tracking-widest text-[#e3b459] font-semibold truncate max-w-[96px] lg:max-w-none">
              {hud.aircraftMode === "heli_pilot"
                ? "بالگرد تهاجمی"
                : hud.aircraftMode === "pilot"
                  ? JET_SPECS[hud.jetId].classFa
                  : hud.playerClass === "infantry"
                    ? "کماندو ضدزره"
                    : activeTank.classFa}
            </span>
            <div className="flex items-baseline gap-1" dir="ltr">
              <span className="font-tactical text-sm lg:text-lg font-bold leading-none text-[#fbf3e2]">
                {hud.aircraftMode === "heli_pilot"
                  ? "H-52"
                  : hud.aircraftMode === "pilot"
                    ? JET_SPECS[hud.jetId].code
                    : hud.playerClass === "infantry"
                      ? "SOF"
                      : activeTank.code}
              </span>
              <span className="font-tactical text-[8px] lg:text-[10px] text-[#c7b38a]">
                {hud.aircraftMode === "heli_pilot"
                  ? "30mm+ATGM"
                  : hud.aircraftMode === "pilot"
                    ? JET_SPECS[hud.jetId].armLabel.split(" · ")[0]
                    : hud.playerClass === "infantry"
                      ? hud.infantryWeapon === "rpg"
                        ? "RPG-84"
                        : "5.56mm"
                      : activeTank.caliberLabel}
              </span>
            </div>
          </div>

          <div className="hud-plate px-2 py-1 lg:px-3 lg:py-2 flex flex-col justify-between min-w-[48px] lg:min-w-[70px]">
            <span className="text-[8px] lg:text-[10px] tracking-widest text-[#d4b882] font-semibold">سرعت</span>
            <div className="flex items-baseline gap-1" dir="ltr">
              <span className="font-tactical text-base lg:text-2xl font-bold leading-none text-[#fbf3e2] tabular-nums">
                {hud.speedKmh}
              </span>
              <span className="hidden lg:inline font-tactical text-[10px] text-[#c7b38a]">KM/H</span>
            </div>
          </div>

          <div className="hidden lg:flex hud-plate px-3 py-2 flex-col justify-between min-w-[68px]">
            <span className="text-[10px] tracking-widest text-[#d4b882] font-semibold">برد</span>
            <div className="flex items-baseline gap-1" dir="ltr">
              <span className="font-tactical text-2xl font-bold leading-none text-[#fbf3e2] tabular-nums">
                {hud.rangeMeters}
              </span>
              <span className="font-tactical text-[10px] text-[#c7b38a]">M</span>
            </div>
          </div>

          <div className="hidden lg:flex hud-plate px-3 py-2 flex-col justify-between min-w-[70px]">
            <span className="text-[10px] tracking-widest text-[#d4b882] font-semibold">شلیک / هدف</span>
            <div className="flex items-baseline gap-1 font-tactical text-2xl font-bold leading-none tabular-nums" dir="ltr">
              <span className="text-[#fbf3e2]">{hud.shotsFired}</span>
              <span className="text-sm text-[#e3b459]">/ {hud.hitsCount}</span>
            </div>
          </div>

          {hud.inShellCam && (
            <div className="hud-plate px-2.5 py-1.5 flex items-center gap-1.5 border-[#e3b459]">
              <Crosshair className="w-3.5 h-3.5 text-[#f2c15f]" />
              <span className="text-[11px] font-bold text-[#f2c15f]">دوربین گلوله</span>
            </div>
          )}
        </div>

        {/* Compact Mobile/Tablet HP Bar + Tap-to-Cycle Tank Ammo */}
        <div className="flex lg:hidden items-center gap-1">
          {hud.playerClass === "tank" && hud.aircraftMode === "none" && onCycleAmmo && (
            <button
              type="button"
              data-mobile-cycle-ammo="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleAmmo();
              }}
              className="pointer-events-auto cursor-pointer hud-plate px-2 py-0.5 flex items-center gap-1 active:scale-95 transition-transform border border-[#e3b459]/60"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: `#${activeAmmo.tracerColor.toString(16).padStart(6, "0")}` }}
              />
              <span className="font-tactical text-[10px] font-extrabold text-[#fff4d8]" dir="ltr">
                {activeAmmo.code}
              </span>
            </button>
          )}
          <div className="hud-plate px-2 py-0.5 flex items-center gap-1.5 min-w-[116px]">
            <span className="text-[9px] text-[#d4b882] font-bold">زره</span>
            <div className="h-1.5 flex-1 bg-[#241f18] overflow-hidden border border-[#5c4f37]/50">
              <div
                className="h-full transition-all duration-150"
                style={{ width: `${hpRatio * 100}%`, backgroundColor: hpColor }}
              />
            </div>
            <span className="font-tactical text-[10px] font-bold tabular-nums text-[#fbf3e2]" dir="ltr">
              {hud.activeHp}
            </span>
          </div>
        </div>
      </div>

      {/* Top-Left (RTL End): Compact Utility Icon Buttons + Instant Mid-Match Class Switcher */}
      <div className="fixed top-2.5 left-2.5 lg:top-4 lg:left-4 flex items-center gap-1 lg:gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          data-open-class-switcher="true"
          aria-label="تغییر کلاس و جنگنده"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleClassSwitcher();
          }}
          className="hud-plate px-2 lg:px-3 h-9 lg:h-10 flex items-center gap-1 text-[11px] lg:text-xs font-bold text-[#e3b459] hover:border-[#e3b459] cursor-pointer whitespace-nowrap"
        >
          <Shield className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
          <span className="hidden lg:inline">تغییر نیرو [H]</span>
          <span className="lg:hidden">نیرو</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label={hud.muted ? "فعال کردن صدا" : "بی‌صدا کردن"}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="hud-plate w-9 h-9 lg:w-10 lg:h-10 flex items-center justify-center text-[#f4ead6] hover:border-[#e3b459] cursor-pointer"
        >
          {hud.muted ? <VolumeX className="w-4 h-4 text-[#e07b5a]" /> : <Volume2 className="w-4 h-4 text-[#e3b459]" />}
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="بازنشانی تانک"
          onClick={(e) => {
            e.currentTarget.blur();
            onReset();
          }}
          className="hud-plate w-9 h-9 lg:w-10 lg:h-10 flex items-center justify-center text-[#f4ead6] hover:border-[#e3b459] cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="توقف"
          onClick={(e) => {
            e.currentTarget.blur();
            onTogglePause();
          }}
          className="hud-plate w-9 h-9 lg:w-10 lg:h-10 flex items-center justify-center text-[#f4ead6] hover:border-[#e3b459] cursor-pointer"
        >
          <Pause className="w-4 h-4" />
        </button>
      </div>

      {/* Mid-Match Instant Class / Tank / Jet Switcher Drawer */}
      {hud.classSwitcherOpen && hud.phase === "playing" && (
        <div
          data-class-switcher-drawer="true"
          className="pointer-events-auto fixed top-14 left-3 z-50 bg-[#14110c]/96 border border-[#e3b459] shadow-[0_12px_32px_rgba(0,0,0,0.65)] p-3 w-[300px] max-w-[calc(100%-24px)] max-h-[calc(100%-68px)] overflow-y-auto flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between border-b border-[#5c4f37]/60 pb-2">
            <span className="text-sm font-extrabold text-[#fbf3e2]">تغییر سریع نیرو و جنگنده</span>
            <button
              type="button"
              onClick={onToggleClassSwitcher}
              className="cursor-pointer text-xs text-[#e3b459] font-bold px-2 py-0.5 border border-[#5c4f37]"
            >
              بستن
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-switch-class="infantry"
              onClick={() => onSwitchClassMidMatch("infantry")}
              className="cursor-pointer p-2 border border-[#65e68b]/70 bg-[#14261a] hover:bg-[#1e3d28] text-xs font-bold text-[#e8ffef] flex items-center justify-center gap-1.5"
            >
              <Users className="w-3.5 h-3.5" />
              <span>کماندو</span>
            </button>
            <button
              type="button"
              data-switch-class="helicopter"
              onClick={() => onSwitchClassMidMatch("helicopter")}
              className="cursor-pointer p-2 border border-[#62f2ff]/70 bg-[#10242c] hover:bg-[#193b47] text-xs font-bold text-[#dcfbff] flex items-center justify-center gap-1.5"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>هلیکوپتر H-52</span>
            </button>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[#62f2ff]">جت‌های جنگنده</span>
            <div className="grid grid-cols-2 gap-1.5">
              {JET_ORDER.map((jid) => (
                <button
                  key={jid}
                  type="button"
                  data-switch-jet={jid}
                  onClick={() => onSwitchClassMidMatch("jet", jid)}
                  className={`cursor-pointer px-2 py-1.5 border text-xs font-bold flex items-center justify-between ${
                    hud.playerClass === "jet" && hud.jetId === jid
                      ? "bg-[#62f2ff]/25 border-[#62f2ff] text-[#fff]"
                      : "bg-[#191610] border-[#5c4f37] text-[#e5d5b3] hover:border-[#62f2ff]"
                  }`}
                >
                  <span dir="ltr">{JET_SPECS[jid].code}</span>
                  <span className="text-[10px] opacity-80">{JET_SPECS[jid].maxMissiles}×</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[#e3b459]">تانک‌ها</span>
            <div className="grid grid-cols-3 gap-1.5">
              {TANK_ORDER.map((tid) => (
                <button
                  key={tid}
                  type="button"
                  data-switch-tank={tid}
                  onClick={() => {
                    onSwitchClassMidMatch("tank");
                    onSelectTank(tid);
                  }}
                  className={`cursor-pointer px-2 py-1.5 border text-[11px] font-tactical font-bold ${
                    hud.playerClass === "tank" && hud.tankId === tid
                      ? "bg-[#e3b459]/25 border-[#e3b459] text-[#fff]"
                      : "bg-[#191610] border-[#5c4f37] text-[#e5d5b3] hover:border-[#e3b459]"
                  }`}
                  dir="ltr"
                >
                  {TANK_SPECS[tid].code}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* War Thunder Bottom-Left Hull & Turret Orientation Compass + Active Tank HP Bar (desktop only, joystick owns this corner on mobile/tablet) */}
      <div className="hidden lg:flex fixed bottom-3 left-3 flex-col gap-1.5 items-stretch">
        <div
          data-active-hp="true"
          className="hud-plate px-2.5 py-1.5 flex flex-col gap-1 min-w-[104px]"
        >
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-[#d4b882] font-semibold">زره</span>
            <span className="font-tactical font-bold tabular-nums text-[#fbf3e2]" dir="ltr">
              {hud.activeHp}/{hud.activeMaxHp}
            </span>
          </div>
          <div className="h-2 w-full bg-[#241f18] overflow-hidden border border-[#5c4f37]/50">
            <div
              className="h-full transition-all duration-150"
              style={{ width: `${hpRatio * 100}%`, backgroundColor: hpColor }}
            />
          </div>
          {(hud.smokeActive || hud.repairProgress > 0) && (
            <div className="flex items-center justify-between text-[9px] font-bold pt-0.5">
              {hud.smokeActive && <span className="text-[#d6fbff]">استتار دود</span>}
              {hud.repairProgress > 0 && (
                <span className="text-[#65e68b]" dir="ltr">
                  REPAIR {Math.round(hud.repairProgress * 100)}%
                </span>
              )}
            </div>
          )}
        </div>

        <div className="hud-plate p-2 flex flex-col items-center gap-1">
          <svg viewBox="0 0 88 88" className="w-16 h-16" aria-hidden="true">
            <circle cx="44" cy="44" r="38" fill="none" stroke="rgba(227,180,89,0.28)" strokeWidth="1" />
            {hud.turretYawLimitDeg !== null && (
              <path
                d="M44 44 L31 9 A37 37 0 0 1 57 9 Z"
                fill="rgba(255,158,94,0.16)"
                stroke="rgba(255,158,94,0.55)"
                strokeWidth="1"
                transform={`rotate(${-hud.headingDeg} 44 44)`}
              />
            )}
            <g transform={`rotate(${-hud.headingDeg} 44 44)`}>
              <rect x="33" y="24" width="22" height="40" rx="3" fill="#4f4a3c" stroke="#c7b38a" strokeWidth="1.2" />
              <rect x="29" y="22" width="5" height="44" rx="1.5" fill="#22201b" />
              <rect x="54" y="22" width="5" height="44" rx="1.5" fill="#22201b" />
              <polygon points="44,19 39,25 49,25" fill="#e3b459" />
            </g>
            <g transform={`rotate(${-hud.headingDeg - hud.turretRelDeg} 44 44)`}>
              <line x1="44" y1="44" x2="44" y2="11" stroke="#65e68b" strokeWidth="2.4" strokeLinecap="round" />
              <circle cx="44" cy="44" r="8" fill="#6b644e" stroke="#65e68b" strokeWidth="1.4" />
            </g>
          </svg>
          <div className="font-tactical text-[10px] text-[#d4b882] tabular-nums" dir="ltr">
            {hud.turretYawLimitDeg !== null
              ? `ARC ±${hud.turretYawLimitDeg}°`
              : `${hud.barrelPitchDeg >= 0 ? "+" : ""}${hud.barrelPitchDeg}°`}
          </div>
        </div>
      </div>

      {/* War Thunder Bottom-Right Tactical SVG Minimap (Zero-GC DOM refs!) */}
      <div
        data-tactical-minimap="true"
        className="hidden lg:flex fixed bottom-3 right-3 hud-plate-strong p-1.5 flex-col gap-1 border border-[#e3b459]/45"
      >
        <svg viewBox="0 0 160 160" className="w-[146px] h-[146px] bg-[#262018]" aria-label="نقشه تاکتیکی">
          {/* Playable canyon basin */}
          <circle cx="80" cy="80" r="71" fill="#3a2f22" stroke="#806b49" strokeWidth="1.2" />
          {/* Meandering dry oasis wadi riverbed */}
          <path d={WADI_SVG_PATH} fill="none" stroke="#2c3e32" strokeWidth="5.5" opacity="0.85" />
          {/* Main 3 N-S bridge highways & E-W A-B-C boulevard */}
          <line x1={mapCoord(-210, -470)[0]} y1={mapCoord(-210, -470)[1]} x2={mapCoord(-210, 470)[0]} y2={mapCoord(-210, 470)[1]} stroke="#7d694b" strokeWidth="2.4" opacity="0.78" />
          <line x1={mapCoord(0, -485)[0]} y1={mapCoord(0, -485)[1]} x2={mapCoord(0, 485)[0]} y2={mapCoord(0, 485)[1]} stroke="#8c7552" strokeWidth="3.0" opacity="0.88" />
          <line x1={mapCoord(210, -470)[0]} y1={mapCoord(210, -470)[1]} x2={mapCoord(210, 470)[0]} y2={mapCoord(210, 470)[1]} stroke="#7d694b" strokeWidth="2.4" opacity="0.78" />
          <path
            d={`M${mapCoord(-250, -18).join(",")} L${mapCoord(0, -48).join(",")} L${mapCoord(250, 14).join(",")}`}
            fill="none"
            stroke="#7d694b"
            strokeWidth="2.3"
            opacity="0.75"
          />
          {/* Tactical grid overlay */}
          {[40, 80, 120].map((v) => (
            <g key={v} opacity="0.16">
              <line x1={v} y1="6" x2={v} y2="154" stroke="#e3b459" strokeWidth="0.6" />
              <line x1="6" y1={v} x2="154" y2={v} stroke="#e3b459" strokeWidth="0.6" />
            </g>
          ))}
          {/* Capture Zones A / B / C */}
          {CAPTURE_ZONES.map((def) => {
            const [cx, cy] = mapCoord(def.x, def.z);
            const live = hud.captureZones.find((z) => z.id === def.id);
            const color =
              live?.owner === "ally" ? "#45e68b" : live?.owner === "enemy" ? "#ff4b38" : "#f4e6c8";
            return (
              <g key={def.id}>
                <circle cx={cx} cy={cy} r="9" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="1.3" />
                <text
                  x={cx}
                  y={cy + 3.2}
                  textAnchor="middle"
                  fill={color}
                  fontSize="8.5"
                  fontFamily="monospace"
                  fontWeight="bold"
                >
                  {def.id}
                </text>
              </g>
            );
          })}
          {/* Live Allied & Enemy Infantry Dots */}
          {Array.from({ length: 14 }).map((_, i) => (
            <circle
              key={`ia${i}`}
              ref={(el) => {
                if (minimapRefs.current) minimapRefs.current.infantryAllies[i] = el;
              }}
              cx="80"
              cy="80"
              r="1.7"
              fill="#65f0a2"
              style={{ opacity: 0 }}
            />
          ))}
          {Array.from({ length: 16 }).map((_, i) => (
            <circle
              key={`ie${i}`}
              ref={(el) => {
                if (minimapRefs.current) minimapRefs.current.infantryEnemies[i] = el;
              }}
              cx="80"
              cy="80"
              r="1.7"
              fill="#ff7362"
              style={{ opacity: 0 }}
            />
          ))}
          {/* Live Allied Squad Dots (emerald, 6 tanks) */}
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle
              key={`a${i}`}
              ref={(el) => {
                if (minimapRefs.current) minimapRefs.current.allies[i] = el;
              }}
              cx="80"
              cy="80"
              r="3.0"
              fill="#45e68b"
              stroke="#0c2617"
              strokeWidth="0.9"
              style={{ opacity: 0 }}
            />
          ))}
          {/* Live Enemy Bot Dots (crimson) */}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <circle
              key={`e${i}`}
              ref={(el) => {
                if (minimapRefs.current) minimapRefs.current.enemies[i] = el;
              }}
              cx="80"
              cy="80"
              r="3.1"
              fill="#ff4b38"
              stroke="#2e0a06"
              strokeWidth="0.9"
              style={{ opacity: 0 }}
            />
          ))}
          {/* Player turret vision ray */}
          <g
            ref={(el) => {
              if (minimapRefs.current) minimapRefs.current.playerTurret = el;
            }}
          >
            <line x1="0" y1="0" x2="0" y2="-13" stroke="#fff4d6" strokeWidth="1.3" opacity="0.85" />
          </g>
          {/* Player directional chevron */}
          <g
            ref={(el) => {
              if (minimapRefs.current) minimapRefs.current.playerGroup = el;
            }}
          >
            <polygon points="0,-5 4,4 0,2 -4,4" fill="#ffd269" stroke="#1a140c" strokeWidth="0.8" />
          </g>
          {/* Live SAM Radar Sites */}
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <g
              key={`sam${i}`}
              ref={(el) => {
                if (minimapRefs.current) minimapRefs.current.sams[i] = el;
              }}
              stroke="#ff5438"
              strokeWidth="1.2"
              fill="none"
              style={{ opacity: 0 }}
            >
              <rect x="-3" y="-3" width="6" height="6" transform="rotate(45)" />
              <circle r="1.1" fill="#ffd269" stroke="none" />
            </g>
          ))}
          {/* Live Ally & Enemy Fighter Jets */}
          {[0, 1, 2, 3].map((i) => (
            <g
              key={`aj${i}`}
              ref={(el) => {
                if (minimapRefs.current) minimapRefs.current.allyJets[i] = el;
              }}
              style={{ opacity: 0 }}
            >
              <polygon points="0,-5 4.5,3 0,1.2 -4.5,3" fill="#45e68b" stroke="#081a10" strokeWidth="0.6" />
            </g>
          ))}
          {[0, 1, 2, 3].map((i) => (
            <g
              key={`ej${i}`}
              ref={(el) => {
                if (minimapRefs.current) minimapRefs.current.enemyJets[i] = el;
              }}
              style={{ opacity: 0 }}
            >
              <polygon points="0,-5 4.5,3 0,1.2 -4.5,3" fill="#ff4532" stroke="#260805" strokeWidth="0.6" />
            </g>
          ))}
          {/* Flying Player Aircraft Icon */}
          <g
            ref={(el) => {
              if (minimapRefs.current) minimapRefs.current.aircraft = el;
            }}
            style={{ opacity: 0 }}
          >
            <path d="M0,-6 L5.5,2 L1.5,1.5 L1.5,5 L-1.5,5 L-1.5,1.5 L-5.5,2 Z" fill="#62f2ff" stroke="#0c1c20" strokeWidth="0.7" />
          </g>
        </svg>
        <div className="flex items-center justify-between px-1 text-[9px] font-tactical text-[#c7b38a]" dir="ltr">
          <span>N ↑</span>
          <span>1.4KM × 1.4KM</span>
        </div>
      </div>

      {/* Collapsible Unified Bottom Control Dock (Desktop only, seated cleanly above the single radial ability circle) */}
      <div className="hidden lg:flex fixed bottom-[190px] inset-x-0 flex-col items-center pointer-events-none dock-panel px-3">
        <div className="flex items-end gap-2">
          {/* War Thunder CAS Aircraft & Helicopter Streak Bar (Battle Mode) */}
          {hud.mode === "battle" && hud.dockOpen && (
            <div data-cas-bar="true" className="pointer-events-auto flex items-center gap-1.5 flex-wrap justify-center">
              {hud.playerClass === "tank" && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-airstrike-btn="true"
                  disabled={hud.aircraftMode !== "none" || hud.scoreSp < AIR_STRIKE_COST_SP}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCallAirStrike();
                  }}
                  className={`px-2.5 py-1 border border-b-0 text-xs font-bold flex items-center gap-1.5 transition-colors ${
                    hud.aircraftMode === "none" && hud.scoreSp >= AIR_STRIKE_COST_SP
                      ? "cursor-pointer bg-[#e36434] border-[#ffb085] text-[#19120c] hover:bg-[#f27846]"
                      : "cursor-not-allowed bg-[#1b1711]/90 border-[#5c4f37]/60 text-[#9c8b6d]"
                  }`}
                >
                  <Plane className="w-3.5 h-3.5" />
                  <span>حمله هوایی [G]</span>
                  <span className="font-tactical text-[10px] opacity-85" dir="ltr">
                    {AIR_STRIKE_COST_SP} SP
                  </span>
                </button>
              )}

              {(hud.playerClass === "tank" || hud.aircraftMode === "heli_pilot") && hud.playerClass !== "helicopter" && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-launch-heli-btn="true"
                  disabled={
                    hud.aircraftMode === "ai_strike" ||
                    hud.aircraftMode === "pilot" ||
                    (hud.aircraftMode === "none" && hud.scoreSp < PILOT_HELI_COST_SP)
                  }
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onLaunchHeli();
                  }}
                  className={`px-2.5 py-1 border border-b-0 text-xs font-bold flex items-center gap-1.5 transition-colors ${
                    hud.aircraftMode === "heli_pilot"
                      ? "cursor-pointer bg-[#62f2ff]/25 border-[#62f2ff] text-[#d6fbff]"
                      : hud.aircraftMode === "none" && hud.scoreSp >= PILOT_HELI_COST_SP
                        ? "cursor-pointer bg-[#39b7c9] border-[#96f4ff] text-[#09181b] hover:bg-[#53cde0]"
                        : "cursor-not-allowed bg-[#1b1711]/90 border-[#5c4f37]/60 text-[#9c8b6d]"
                  }`}
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>{hud.aircraftMode === "heli_pilot" ? "بازگشت به تانک [U]" : "هلیکوپتر [U]"}</span>
                  {hud.aircraftMode !== "heli_pilot" && (
                    <span className="font-tactical text-[10px] opacity-85" dir="ltr">
                      {PILOT_HELI_COST_SP} SP
                    </span>
                  )}
                </button>
              )}

              {(hud.playerClass === "tank" || hud.aircraftMode === "pilot") && hud.playerClass !== "jet" && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-pilot-plane-btn="true"
                  disabled={
                    hud.aircraftMode === "ai_strike" ||
                    hud.aircraftMode === "heli_pilot" ||
                    (hud.aircraftMode === "none" && hud.scoreSp < PILOT_PLANE_COST_SP)
                  }
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onLaunchPilotPlane();
                  }}
                  className={`px-2.5 py-1 border border-b-0 text-xs font-bold flex items-center gap-1.5 transition-colors ${
                    hud.aircraftMode === "pilot"
                      ? "cursor-pointer bg-[#62f2ff]/25 border-[#62f2ff] text-[#d6fbff]"
                      : hud.aircraftMode === "none" && hud.scoreSp >= PILOT_PLANE_COST_SP
                        ? "cursor-pointer bg-[#e3b459] border-[#ffe3a3] text-[#19120c] hover:bg-[#f2c66d]"
                        : "cursor-not-allowed bg-[#1b1711]/90 border-[#5c4f37]/60 text-[#9c8b6d]"
                  }`}
                >
                  <Plane className="w-3.5 h-3.5" />
                  <span>{hud.aircraftMode === "pilot" ? "بازگشت به تانک [B]" : "جنگنده [B]"}</span>
                  {hud.aircraftMode !== "pilot" && (
                    <span className="font-tactical text-[10px] opacity-85" dir="ltr">
                      {PILOT_PLANE_COST_SP} SP
                    </span>
                  )}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            tabIndex={-1}
            aria-expanded={hud.dockOpen}
            aria-label={hud.dockOpen ? "مخفی کردن کنترل‌ها" : "نمایش کنترل‌ها"}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleDock();
            }}
            className="pointer-events-auto cursor-pointer hud-plate border-b-0 px-3.5 py-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#e3c992] hover:text-[#fff3d6]"
          >
            {hud.dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            <span>{hud.dockOpen ? "مخفی کردن" : "ناوگان و مهمات"}</span>
          </button>
        </div>

        {/* Dedicated Dock Panel per Active Class */}
        {!hud.dockOpen ? null : hud.aircraftMode === "heli_pilot" ? (
          <div className="pointer-events-auto hud-plate-strong w-full max-w-[780px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 border border-[#62f2ff]/60">
            <div className="flex items-center gap-2">
              <button
                type="button"
                tabIndex={-1}
                disabled={hud.heliRocketsLeft <= 0}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onFireHeliRocket();
                }}
                className="cursor-pointer disabled:opacity-45 px-3 py-1.5 border bg-[#e3b459]/22 border-[#e3b459] text-[#fff6df] text-xs font-bold flex items-center gap-1.5"
              >
                <Rocket className="w-3.5 h-3.5 text-[#ffd269]" />
                <span>راکت هیدرا ({hud.heliRocketsLeft})</span>
                <span className="font-tactical text-[10px]" dir="ltr">[Space/2]</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                disabled={hud.heliMissilesLeft <= 0}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onFireHeliMissile();
                }}
                className="cursor-pointer disabled:opacity-45 px-3 py-1.5 border bg-[#e36434]/25 border-[#ff8652] text-[#fff2e8] text-xs font-bold flex items-center gap-1.5"
              >
                <Target className="w-3.5 h-3.5 text-[#ff8652]" />
                <span>موشک هلفایر ({hud.heliMissilesLeft})</span>
                <span className="font-tactical text-[10px]" dir="ltr">[F/3]</span>
              </button>
            </div>
            <span className="text-[11px] text-[#cbb992]" dir="ltr">
              LMB 30mm · W/S/A/D Flight · E/Q Alt · Ctrl Hover
            </span>
          </div>
        ) : hud.aircraftMode === "pilot" ? (
          <div className="pointer-events-auto hud-plate-strong w-full max-w-[820px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 border border-[#62f2ff]/65">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                tabIndex={-1}
                data-fire-guided-missile="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onFireGuidedMissile();
                }}
                className={`cursor-pointer px-3 py-1.5 border text-xs font-extrabold flex items-center gap-1.5 ${
                  hud.aircraftLockState === "locked"
                    ? "bg-[#e33d2e]/40 border-[#ff5438] text-[#fff] animate-pulse"
                    : "bg-[#1a1711]/85 border-[#5c4f37] text-[#cbb992]"
                }`}
              >
                <Rocket className="w-3.5 h-3.5" />
                <span>موشک هدایت‌شونده [F] ({hud.aircraftMissilesLeft})</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-deploy-flares="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onDeployFlares();
                }}
                className="cursor-pointer px-3 py-1.5 border border-[#ffd269]/75 bg-[#29200e]/85 text-[#ffd269] text-xs font-extrabold flex items-center gap-1.5"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>فلیر [X] ({hud.aircraftFlaresLeft})</span>
              </button>
            </div>
            <span className="text-[11px] text-[#cbb992]" dir="ltr">
              LMB Cannon · F Missile · X Flares · Space Bomb ({hud.aircraftBombsLeft}) · Ctrl Airbrake · H Switch
            </span>
          </div>
        ) : hud.playerClass === "infantry" ? (
          <div className="pointer-events-auto hud-plate-strong w-full max-w-[780px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 border border-[#65e68b]/55">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                tabIndex={-1}
                data-infantry-weapon="rifle"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectInfantryWeapon("rifle");
                }}
                className={`cursor-pointer px-3 py-1.5 border text-xs font-bold flex items-center gap-1.5 ${
                  hud.infantryWeapon === "rifle"
                    ? "bg-[#65e68b]/22 border-[#65e68b] text-[#e8ffef]"
                    : "bg-[#1a1711]/80 border-[#5c4f37]/60 text-[#cbb992]"
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>تفنگ ۵.۵۶</span>
                <span className="font-tactical text-[10px]" dir="ltr">[1]</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-infantry-weapon="rpg"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectInfantryWeapon("rpg");
                }}
                className={`cursor-pointer px-3 py-1.5 border text-xs font-bold flex items-center gap-1.5 ${
                  hud.infantryWeapon === "rpg"
                    ? "bg-[#e36434]/28 border-[#ff8652] text-[#fff2e8]"
                    : "bg-[#1a1711]/80 border-[#5c4f37]/60 text-[#cbb992]"
                }`}
              >
                <Rocket className="w-3.5 h-3.5" />
                <span>آرپی‌جی ({hud.infantryRpgAmmo}/6)</span>
                <span className="font-tactical text-[10px]" dir="ltr">[2]</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                disabled={hud.infantryGrenadeCd > 0}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onThrowGrenade();
                }}
                className="cursor-pointer disabled:opacity-45 px-2.5 py-1.5 border bg-[#1a1711]/80 border-[#e3b459]/60 text-[#ffe8b3] text-xs font-bold flex items-center gap-1"
              >
                <Flame className="w-3.5 h-3.5 text-[#ff8652]" />
                <span>{hud.infantryGrenadeCd > 0 ? `${Math.ceil(hud.infantryGrenadeCd)}s` : "نارنجک"}</span>
                <span className="font-tactical text-[10px]" dir="ltr">[Q]</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onUseMedkit();
                }}
                className="cursor-pointer px-2.5 py-1.5 border bg-[#1a1711]/80 border-[#45e68b]/60 text-[#dfffec] text-xs font-bold flex items-center gap-1"
              >
                <Heart className="w-3.5 h-3.5 text-[#65e68b]" />
                <span>پزشکی</span>
                <span className="font-tactical text-[10px]" dir="ltr">[E]</span>
              </button>
            </div>
            <span className="text-[11px] text-[#cbb992]" dir="ltr">
              WASD · Shift Sprint · V/RMB Zoom · LMB Fire
            </span>
          </div>
        ) : (
          <div className="pointer-events-auto hud-plate-strong w-full max-w-[960px] px-3 py-2 flex flex-col gap-2">
            {/* Row 1: 6-Tank Fleet Switcher + War Thunder Tactical Abilities */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5c4f37]/40 pb-1.5">
              <div className="flex items-center gap-1 flex-wrap">
                {TANK_ORDER.map((tid, idx) => {
                  const t = TANK_SPECS[tid];
                  const active = hud.tankId === tid;
                  const hp = hud.fleetHp[tid] ?? t.maxHp;
                  const dead = hud.mode === "battle" && hp <= 0;
                  const pct = Math.max(0, Math.min(100, Math.round((hp / t.maxHp) * 100)));
                  return (
                    <button
                      key={tid}
                      type="button"
                      tabIndex={-1}
                      disabled={dead}
                      data-tank-btn={tid}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectTank(tid);
                      }}
                      className={`px-2 py-1 border flex flex-col gap-0.5 transition-colors ${
                        dead
                          ? "opacity-45 bg-[#1a100e]/75 border-[#5c2c26] text-[#9e7772] cursor-not-allowed line-through"
                          : active
                            ? "cursor-pointer bg-[#e3b459]/24 border-[#e3b459] text-[#fff6df]"
                            : "cursor-pointer bg-[#1a1711]/75 border-[#5c4f37]/50 text-[#cbb992] hover:border-[#b59454]"
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        <span className="font-tactical text-[10px] text-[#e3b459]" dir="ltr">
                          [F{idx + 1}]
                        </span>
                        <span className="font-tactical text-xs font-bold" dir="ltr">
                          {t.code}
                        </span>
                      </div>
                      <div className="h-1 w-full bg-[#241f18] overflow-hidden">
                        <div
                          className="h-full"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: dead ? "#7a2a23" : pct > 50 ? "#65e68b" : "#e3b459",
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              <div data-tactical-bar="true" className="hidden items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  tabIndex={-1}
                  data-mg-btn="true"
                  title="تیربار هم‌محور ۱۲.۷ میلی‌متری (نگه‌داشتن Q)"
                  onPointerDown={() => onMgHold(true)}
                  onPointerUp={() => onMgHold(false)}
                  onPointerLeave={() => onMgHold(false)}
                  onClick={(e) => e.currentTarget.blur()}
                  className="cursor-pointer px-2 py-1 border bg-[#1a1711]/85 border-[#5c4f37]/70 hover:border-[#ffd269] text-[#f5e7c9] flex flex-col gap-0.5"
                >
                  <div className="flex items-center gap-1 text-[10px] font-bold">
                    <Crosshair className="w-3 h-3 text-[#ffd269]" />
                    <span>تیربار</span>
                    <span className="font-tactical text-[9px] text-[#e3b459]" dir="ltr">[Q]</span>
                  </div>
                  <div className="h-1 w-full bg-[#241f18] overflow-hidden">
                    <div
                      className="h-full transition-all duration-75"
                      style={{
                        width: `${Math.round(hud.mgHeat * 100)}%`,
                        backgroundColor: hud.mgHeat > 0.75 ? "#ff4b38" : "#ffd269",
                      }}
                    />
                  </div>
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-smoke-btn="true"
                  disabled={hud.smokeCooldown > 0}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTriggerSmoke();
                  }}
                  className={`px-2 py-1 border flex flex-col gap-0.5 transition-colors ${
                    hud.smokeActive
                      ? "cursor-not-allowed bg-[#62f2ff]/20 border-[#62f2ff] text-[#d6fbff]"
                      : hud.smokeCooldown > 0
                        ? "cursor-not-allowed bg-[#1b1711]/85 border-[#5c4f37]/50 text-[#8d7d60]"
                        : "cursor-pointer bg-[#1a1711]/85 border-[#62f2ff]/55 hover:border-[#62f2ff] text-[#e8fbff]"
                  }`}
                >
                  <div className="flex items-center gap-1 text-[10px] font-bold">
                    <Cloud className="w-3 h-3 text-[#62f2ff]" />
                    <span>{hud.smokeCooldown > 0 ? `${Math.ceil(hud.smokeCooldown)}s` : "پرده دود"}</span>
                    <span className="font-tactical text-[9px] text-[#e3b459]" dir="ltr">[X]</span>
                  </div>
                  <div className="h-1 w-full bg-[#241f18] overflow-hidden">
                    <div
                      className="h-full bg-[#62f2ff]"
                      style={{
                        width: `${Math.round((1 - hud.smokeCooldown / Math.max(1, hud.smokeMaxCooldown)) * 100)}%`,
                      }}
                    />
                  </div>
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-repair-btn="true"
                  disabled={hud.repairCooldown > 0 || hud.repairProgress > 0}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTriggerRepair();
                  }}
                  className={`px-2 py-1 border flex flex-col gap-0.5 transition-colors ${
                    hud.repairProgress > 0
                      ? "cursor-wait bg-[#45e68b]/22 border-[#45e68b] text-[#dfffec]"
                      : hud.repairCooldown > 0
                        ? "cursor-not-allowed bg-[#1b1711]/85 border-[#5c4f37]/50 text-[#8d7d60]"
                        : "cursor-pointer bg-[#1a1711]/85 border-[#45e68b]/55 hover:border-[#45e68b] text-[#e5ffec]"
                  }`}
                >
                  <div className="flex items-center gap-1 text-[10px] font-bold">
                    <Wrench className="w-3 h-3 text-[#65e68b]" />
                    <span>
                      {hud.repairProgress > 0
                        ? `${Math.round(hud.repairProgress * 100)}%`
                        : hud.repairCooldown > 0
                          ? `${Math.ceil(hud.repairCooldown)}s`
                          : "تعمیر"}
                    </span>
                    <span className="font-tactical text-[9px] text-[#e3b459]" dir="ltr">[E]</span>
                  </div>
                  <div className="h-1 w-full bg-[#241f18] overflow-hidden">
                    <div
                      className="h-full bg-[#45e68b]"
                      style={{
                        width: `${
                          hud.repairProgress > 0
                            ? Math.round(hud.repairProgress * 100)
                            : Math.round((1 - hud.repairCooldown / Math.max(1, hud.repairMaxCooldown)) * 100)
                        }%`,
                      }}
                    />
                  </div>
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-artillery-btn="true"
                  disabled={
                    hud.artilleryCooldown > 0 || (hud.mode === "battle" && hud.scoreSp < ARTILLERY_COST_SP)
                  }
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCallArtillery();
                  }}
                  className={`px-2 py-1 border flex flex-col gap-0.5 transition-colors ${
                    hud.artilleryCooldown <= 0 && (hud.mode !== "battle" || hud.scoreSp >= ARTILLERY_COST_SP)
                      ? "cursor-pointer bg-[#e36434]/22 border-[#ff8652] hover:bg-[#e36434]/35 text-[#fff2e8]"
                      : "cursor-not-allowed bg-[#1b1711]/85 border-[#5c4f37]/50 text-[#8d7d60]"
                  }`}
                >
                  <div className="flex items-center gap-1 text-[10px] font-bold">
                    <Target className="w-3 h-3 text-[#ff8652]" />
                    <span>{hud.artilleryCooldown > 0 ? `${Math.ceil(hud.artilleryCooldown)}s` : "توپخانه"}</span>
                    <span className="font-tactical text-[9px] text-[#e3b459]" dir="ltr">[4]</span>
                  </div>
                  <div className="h-1 w-full bg-[#241f18] overflow-hidden">
                    <div
                      className="h-full bg-[#ff8652]"
                      style={{
                        width: `${Math.round((1 - hud.artilleryCooldown / Math.max(1, hud.artilleryMaxCooldown)) * 100)}%`,
                      }}
                    />
                  </div>
                </button>
              </div>
            </div>

            {/* Row 2: Ammo · Reload · Camera · Zoom · Shell Cam · Slow-Mo · Thermal */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5">
                {AMMO_ORDER.map((id) => {
                  const spec = AMMO_SPECS[id];
                  const active = hud.ammo === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      tabIndex={-1}
                      title={`${spec.labelFa} · ${spec.roleFa}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectAmmo(id);
                      }}
                      className={`cursor-pointer px-2.5 py-1 border text-right flex flex-col transition-colors ${
                        active
                          ? "bg-[#e3b459]/22 border-[#e3b459] text-[#fff6df]"
                          : "bg-[#1a1711]/80 border-[#5c4f37]/60 text-[#cbb992] hover:border-[#b59454]"
                      }`}
                    >
                      <div className="flex items-center gap-1.5" dir="ltr">
                        <span className="text-[10px] font-tactical text-[#e3b459]">[{spec.key}]</span>
                        <span className="font-tactical text-xs font-bold">{spec.code}</span>
                      </div>
                      <span className="text-[10px] leading-tight opacity-85">{spec.labelFa}</span>
                    </button>
                  );
                })}
              </div>

              <div className="hidden sm:flex flex-col gap-1 min-w-[92px]">
                <div className="flex items-center justify-between text-[10px] text-[#d4b882]">
                  <span>بارگذاری</span>
                  <span className="font-tactical tabular-nums" dir="ltr">
                    {Math.round(hud.reloadProgress * 100)}%
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[#332c20] overflow-hidden">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${hud.reloadProgress * 100}%`,
                      backgroundColor: hud.reloadProgress >= 1 ? "#e3b459" : "#d96c38",
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[9px] text-[#b9a37b]">
                  <span>{activeAmmo.roleFa}</span>
                </div>
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                <Camera className="w-3.5 h-3.5 text-[#c7b38a] ml-0.5" />
                {CAMERA_LABELS.map((cam) => {
                  const active = hud.cameraMode === cam.id;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectCamera(cam.id);
                      }}
                      className={`cursor-pointer px-2 py-1 text-[11px] font-semibold border ${
                        active
                          ? "bg-[#e3b459]/22 border-[#e3b459] text-[#fff6df]"
                          : "bg-[#1a1711]/75 border-[#5c4f37]/50 text-[#cbb992] hover:border-[#b59454]"
                      }`}
                    >
                      {cam.label}
                    </button>
                  );
                })}

                {hud.cameraMode === "gunner" && (
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="بزرگ‌نمایی هدف‌گیر"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleZoom();
                    }}
                    className="cursor-pointer px-2 py-1 text-[11px] font-tactical font-bold border bg-[#65e68b]/20 border-[#65e68b] text-[#e6ffec]"
                    dir="ltr"
                  >
                    {hud.gunnerZoom === 2 ? "2×" : "1×"} [Z]
                  </button>
                )}

                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="دوربین تعقیب گلوله"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleShellCam();
                  }}
                  className={`cursor-pointer px-2 py-1 text-[11px] font-semibold border ${
                    hud.shellCamEnabled
                      ? "bg-[#55b8c9]/25 border-[#62f2ff] text-[#d6fbff]"
                      : "bg-[#1a1711]/75 border-[#5c4f37]/50 text-[#cbb992]"
                  }`}
                >
                  گلوله [F]
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="اسلوموشن"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleSlowMo();
                  }}
                  className={`cursor-pointer px-2 py-1 text-[11px] font-semibold border ${
                    hud.slowMoEnabled
                      ? "bg-[#e07b5a]/28 border-[#ff9a73] text-[#ffe9df]"
                      : "bg-[#1a1711]/75 border-[#5c4f37]/50 text-[#cbb992]"
                  }`}
                >
                  آهسته [T]
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-thermal-btn="true"
                  aria-label="دید حرارتی"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleThermal();
                  }}
                  className={`cursor-pointer px-2 py-1 text-[11px] font-semibold border flex items-center gap-1 ${
                    hud.thermalEnabled
                      ? "bg-[#45f0a5]/25 border-[#45f0a5] text-[#d6ffec]"
                      : "bg-[#1a1711]/75 border-[#5c4f37]/50 text-[#cbb992]"
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  <span>حرارتی [N]</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Focused Pause Modal */}
      {hud.phase === "paused" && (
        <div className="pointer-events-auto fixed inset-0 bg-[#120f0b]/68 flex items-center justify-center p-4">
          <div className="hud-plate-strong w-full max-w-sm p-6 flex flex-col gap-5 text-center">
            <div>
              <h2 className="text-2xl font-bold text-[#fbf3e2]">توقف بازی</h2>
              <p className="text-xs text-[#ccb78c] mt-1 font-tactical tracking-widest" dir="ltr">
                {hud.mode === "battle" ? `BOT BATTLE · WAVE ${hud.wave}/${hud.maxWaves}` : `${activeTank.code} · PROVING GROUND`}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 border-y border-[#5c4f37]/50 py-4">
              <div className="flex flex-col">
                <span className="text-[11px] text-[#c7b38a]">شلیک‌های انجام‌شده</span>
                <span className="font-tactical text-2xl font-bold text-[#fbf3e2] tabular-nums">
                  {hud.shotsFired}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] text-[#c7b38a]">
                  {hud.mode === "battle" ? "تانک‌های منهدم‌شده" : "اصابت به هدف"}
                </span>
                <span className="font-tactical text-2xl font-bold text-[#e3b459] tabular-nums">
                  {hud.mode === "battle" ? hud.kills : hud.hitsCount}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onTogglePause}
                className="cursor-pointer w-full py-2.5 bg-[#e3b459] hover:bg-[#f0c774] text-[#19150f] font-bold text-sm"
              >
                ادامه
              </button>
              <button
                type="button"
                onClick={onReset}
                className="cursor-pointer w-full py-2.5 bg-[#2a241a] hover:bg-[#383022] border border-[#7c6946] text-[#f4ead6] font-semibold text-sm"
              >
                {hud.mode === "battle" ? "شروع دوباره نبرد" : "بازنشانی موقعیت تانک"}
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="cursor-pointer w-full py-2 text-xs text-[#cbb992] hover:text-[#fff3d6]"
              >
                بازگشت به آشیانه (خانه)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory / Defeat Debrief Overlay */}
      {(hud.phase === "victory" || hud.phase === "defeat") && (
        <div className="pointer-events-auto fixed inset-0 bg-[#120d09]/76 flex items-center justify-center p-4">
          <div className="hud-plate-strong w-full max-w-md p-6 flex flex-col gap-5 text-center border-2 border-[#e3b459]/75">
            <div className="flex flex-col items-center gap-2">
              {hud.phase === "victory" ? (
                <Trophy className="w-10 h-10 text-[#f2c15f]" />
              ) : (
                <Swords className="w-10 h-10 text-[#ff5c48]" />
              )}
              <h2
                className={`text-3xl font-extrabold ${
                  hud.phase === "victory" ? "text-[#f7d279]" : "text-[#ff6b57]"
                }`}
              >
                {hud.phase === "victory" ? "پیروزی در میدان نبرد!" : "شکست در نبرد"}
              </h2>
              <p className="text-xs text-[#d4b882] font-tactical tracking-widest" dir="ltr">
                {hud.phase === "victory"
                  ? `ALL ${hud.maxWaves} WAVES CLEARED`
                  : `DEFEATED ON WAVE ${hud.wave} / ${hud.maxWaves}`}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 border-y border-[#5c4f37]/50 py-4">
              <div className="flex flex-col">
                <span className="text-[11px] text-[#c7b38a]">انهدام دشمن</span>
                <span className="font-tactical text-2xl font-bold text-[#ff7362] tabular-nums">
                  {hud.kills}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] text-[#c7b38a]">شلیک / اصابت</span>
                <span className="font-tactical text-2xl font-bold text-[#fbf3e2] tabular-nums" dir="ltr">
                  {hud.shotsFired}/{hud.hitsCount}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] text-[#c7b38a]">دقت تیر</span>
                <span className="font-tactical text-2xl font-bold text-[#e3b459] tabular-nums" dir="ltr">
                  {accuracy}%
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onRestartBattle}
                className="cursor-pointer w-full py-3 bg-[#e36434] hover:bg-[#f27846] text-[#19120c] font-extrabold text-sm border border-[#ffb085]"
              >
                نبرد دوباره
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="cursor-pointer w-full py-2.5 bg-[#2a241a] hover:bg-[#383022] border border-[#7c6946] text-[#f4ead6] font-semibold text-sm"
              >
                بازگشت به آشیانه (خانه)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
