import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bomb,
  Clock,
  Cloud,
  Crosshair,
  Eye,
  Flame,
  Heart,
  Plane,
  Rocket,
  Shield,
  Target,
  Wrench,
  ZoomIn,
} from "lucide-react";
import { AIR_STRIKE_COST_SP, ARTILLERY_COST_SP, type HudSnapshot } from "../game/types";

interface AbilitySlice {
  id: string;
  label: string;
  keyBadge: string;
  color: string;
  progress: number; // 0..1
  active?: boolean;
  pulse?: boolean;
  disabled?: boolean;
  count?: number | string;
  icon: React.ReactNode;
  onClick?: () => void;
  onHold?: (held: boolean) => void;
}

export interface CircularAbilityBarProps {
  hud: HudSnapshot;
  onMgHold: (held: boolean) => void;
  onTriggerSmoke: () => void;
  onTriggerRepair: () => void;
  onCallArtillery: () => void;
  onCallAirStrike: () => void;
  onToggleZoom: () => void;
  onToggleShellCam: () => void;
  onToggleSlowMo: () => void;
  onToggleThermal: () => void;
  onFireGuidedMissile: () => void;
  onFireZ30Sam: () => void;
  onDeployFlares: () => void;
  onDropBomb: () => void;
  onFireHeliMissile: () => void;
  onFireHeliRocket: () => void;
  onSelectInfantryWeapon: (w: "rifle" | "rpg") => void;
  onThrowGrenade: () => void;
  onUseMedkit: () => void;
  onToggleAds?: () => void;
  onVirtualKey?: (code: string, pressed: boolean) => void;
  compact?: boolean;
}

function buildSectorPath(cx: number, cy: number, innerR: number, outerR: number, startAngle: number, endAngle: number): string {
  const x1 = cx + outerR * Math.cos(startAngle);
  const y1 = cy + outerR * Math.sin(startAngle);
  const x2 = cx + outerR * Math.cos(endAngle);
  const y2 = cy + outerR * Math.sin(endAngle);
  const x3 = cx + innerR * Math.cos(endAngle);
  const y3 = cy + innerR * Math.sin(endAngle);
  const x4 = cx + innerR * Math.cos(startAngle);
  const y4 = cy + innerR * Math.sin(startAngle);
  const large = endAngle - startAngle > Math.PI ? 1 : 0;
  return [
    `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L ${x3.toFixed(2)} ${y3.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${large} 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
    "Z",
  ].join(" ");
}

export const RadialAbilityWheel: React.FC<CircularAbilityBarProps> = ({
  hud,
  onMgHold,
  onTriggerSmoke,
  onTriggerRepair,
  onCallArtillery,
  onCallAirStrike,
  onToggleZoom,
  onToggleShellCam,
  onToggleSlowMo,
  onToggleThermal,
  onFireGuidedMissile,
  onFireZ30Sam,
  onDeployFlares,
  onDropBomb,
  onFireHeliMissile,
  onFireHeliRocket,
  onSelectInfantryWeapon,
  onThrowGrenade,
  onUseMedkit,
  onToggleAds,
  onVirtualKey,
  compact = false,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const isJet = hud.aircraftMode === "pilot";
  const isHeli = hud.aircraftMode === "heli_pilot";
  const isInfantry = hud.playerClass === "infantry" && hud.aircraftMode === "none";
  const isZ30 = !isJet && !isHeli && !isInfantry && hud.tankId === "z30";

  const iconCls = compact ? "w-3.5 h-3.5" : "w-4 h-4";
  const smokeReady = hud.smokeMaxCooldown > 0 ? 1 - hud.smokeCooldown / hud.smokeMaxCooldown : 1;
  const repairReady =
    hud.repairProgress > 0
      ? hud.repairProgress
      : hud.repairMaxCooldown > 0
        ? 1 - hud.repairCooldown / hud.repairMaxCooldown
        : 1;
  const artyReady = hud.artilleryMaxCooldown > 0 ? 1 - hud.artilleryCooldown / hud.artilleryMaxCooldown : 1;

  const slices: AbilitySlice[] = [];

  if (isJet) {
    slices.push(
      {
        id: "jet-missile",
        label: "موشک هدایت‌شونده",
        keyBadge: "F",
        color: "#62f2ff",
        progress: hud.aircraftMissilesLeft / Math.max(1, hud.aircraftMaxMissiles),
        count: hud.aircraftMissilesLeft,
        active: hud.aircraftLockState === "locked",
        pulse: hud.aircraftLockState === "locked" && hud.aircraftMissilesLeft > 0,
        disabled: hud.aircraftMissilesLeft <= 0,
        icon: <Rocket className={iconCls} />,
        onClick: onFireGuidedMissile,
      },
      {
        id: "jet-flares",
        label: "فلیر ضدموشک",
        keyBadge: "X",
        color: "#ffd269",
        progress: hud.aircraftFlareCd > 0 ? Math.max(0, 1 - hud.aircraftFlareCd / 2.4) : 1,
        count: hud.aircraftFlaresLeft,
        pulse: hud.missileIncomingWarning && hud.aircraftFlaresLeft > 0,
        disabled: hud.aircraftFlaresLeft <= 0,
        icon: <Shield className={iconCls} />,
        onClick: onDeployFlares,
      },
      {
        id: "jet-bomb",
        label: "بمباران",
        keyBadge: "SPC",
        color: "#ff8652",
        progress: hud.aircraftBombsLeft > 0 ? 1 : 0,
        count: hud.aircraftBombsLeft,
        disabled: hud.aircraftBombsLeft <= 0,
        icon: <Bomb className={iconCls} />,
        onClick: onDropBomb,
      },
      {
        id: "thermal",
        label: "دید حرارتی",
        keyBadge: "N",
        color: "#45f0a5",
        progress: 1,
        active: hud.thermalEnabled,
        icon: <Eye className={iconCls} />,
        onClick: onToggleThermal,
      },
      {
        id: "slowmo",
        label: "حرکت آهسته",
        keyBadge: "T",
        color: "#ff9a73",
        progress: 1,
        active: hud.slowMoEnabled,
        icon: <Clock className={iconCls} />,
        onClick: onToggleSlowMo,
      }
    );
  } else if (isHeli) {
    slices.push(
      {
        id: "heli-missile",
        label: "موشک ضدزره",
        keyBadge: "F",
        color: "#ff8652",
        progress: hud.heliMissilesLeft / 4,
        count: hud.heliMissilesLeft,
        disabled: hud.heliMissilesLeft <= 0,
        icon: <Rocket className={iconCls} />,
        onClick: onFireHeliMissile,
      },
      {
        id: "heli-rocket",
        label: "راکت هیدرا",
        keyBadge: "2",
        color: "#ffd269",
        progress: hud.heliRocketsLeft / 16,
        count: hud.heliRocketsLeft,
        disabled: hud.heliRocketsLeft <= 0,
        icon: <Flame className={iconCls} />,
        onClick: onFireHeliRocket,
      },
      ...(compact && onVirtualKey
        ? [
            {
              id: "heli-up",
              label: "صعود",
              keyBadge: "E",
              color: "#e3b459",
              progress: 1,
              icon: <ArrowUp className={iconCls} />,
              onHold: (held: boolean) => onVirtualKey("KeyE", held),
            },
            {
              id: "heli-down",
              label: "فرود",
              keyBadge: "Q",
              color: "#e3b459",
              progress: 1,
              icon: <ArrowDown className={iconCls} />,
              onHold: (held: boolean) => onVirtualKey("KeyQ", held),
            },
          ]
        : []),
      {
        id: "heli-flare",
        label: "فلیر",
        keyBadge: "X",
        color: "#62f2ff",
        progress: 1,
        pulse: hud.missileIncomingWarning,
        icon: <Shield className={iconCls} />,
        onClick: onDeployFlares,
      },
      {
        id: "thermal",
        label: "دید حرارتی",
        keyBadge: "N",
        color: "#45f0a5",
        progress: 1,
        active: hud.thermalEnabled,
        icon: <Eye className={iconCls} />,
        onClick: onToggleThermal,
      }
    );
  } else if (isInfantry) {
    slices.push(
      {
        id: "inf-weapon",
        label: hud.infantryWeapon === "rpg" ? "تفنگ" : "RPG-84",
        keyBadge: hud.infantryWeapon === "rpg" ? "1" : "2",
        color: "#ffd269",
        progress: 1,
        active: hud.infantryWeapon === "rpg",
        count: hud.infantryWeapon === "rpg" ? hud.infantryRpgAmmo : undefined,
        icon: <Crosshair className={iconCls} />,
        onClick: () => onSelectInfantryWeapon(hud.infantryWeapon === "rpg" ? "rifle" : "rpg"),
      },
      {
        id: "inf-grenade",
        label: "نارنجک",
        keyBadge: "Q",
        color: "#ff8652",
        progress: hud.infantryGrenadeCd > 0 ? Math.max(0, 1 - hud.infantryGrenadeCd / 6) : 1,
        disabled: hud.infantryGrenadeCd > 0,
        icon: <Bomb className={iconCls} />,
        onClick: onThrowGrenade,
      },
      {
        id: "inf-medkit",
        label: "درمان",
        keyBadge: "E",
        color: "#65e68b",
        progress: 1,
        icon: <Heart className={iconCls} />,
        onClick: onUseMedkit,
      },
      {
        id: "inf-zoom",
        label: "نشانه",
        keyBadge: "RMB",
        color: "#62f2ff",
        progress: 1,
        icon: <ZoomIn className={iconCls} />,
        onClick: onToggleAds || onToggleZoom,
      },
      {
        id: "thermal",
        label: "دید حرارتی",
        keyBadge: "N",
        color: "#45f0a5",
        progress: 1,
        active: hud.thermalEnabled,
        icon: <Eye className={iconCls} />,
        onClick: onToggleThermal,
      }
    );
  } else {
    if (isZ30) {
      slices.push({
        id: "z30-sam",
        label: "موشک زمین‌به‌هوا Z-30",
        keyBadge: "F",
        color: "#62f2ff",
        progress:
          hud.z30MissilesLeft < hud.z30MaxMissiles && hud.z30ReloadTimer > 0
            ? Math.max(0, 1 - hud.z30ReloadTimer / 9.0)
            : hud.z30MissilesLeft / Math.max(1, hud.z30MaxMissiles),
        count: hud.z30MissilesLeft,
        active: hud.aircraftLockState === "locked",
        pulse: hud.aircraftLockState === "locked" && hud.z30MissilesLeft > 0,
        disabled: hud.z30MissilesLeft <= 0 || hud.z30MissileCd > 0,
        icon: <Rocket className={iconCls} />,
        onClick: onFireZ30Sam,
      });
    }
    slices.push(
      {
        id: "tank-mg",
        label: "تیربار هم‌محور",
        keyBadge: "Q",
        color: "#ffd269",
        progress: 1 - hud.mgHeat,
        icon: <Crosshair className={iconCls} />,
        onHold: onMgHold,
      },
      {
        id: "tank-smoke",
        label: "پرده دود",
        keyBadge: "X",
        color: "#62f2ff",
        progress: smokeReady,
        active: hud.smokeActive,
        disabled: hud.smokeCooldown > 0,
        icon: <Cloud className={iconCls} />,
        onClick: onTriggerSmoke,
      },
      {
        id: "tank-repair",
        label: "تعمیر میدانی",
        keyBadge: "E",
        color: "#65e68b",
        progress: repairReady,
        active: hud.repairProgress > 0,
        disabled: hud.repairCooldown > 0 || hud.repairProgress > 0,
        icon: <Wrench className={iconCls} />,
        onClick: onTriggerRepair,
      },
      {
        id: "tank-arty",
        label: "آتش توپخانه",
        keyBadge: "4",
        color: "#ff8652",
        progress: artyReady,
        disabled: hud.artilleryCooldown > 0 || (hud.mode === "battle" && hud.scoreSp < ARTILLERY_COST_SP),
        icon: <Target className={iconCls} />,
        onClick: onCallArtillery,
      }
    );
    if (!compact && hud.mode === "battle" && hud.battleSubMode !== "ground") {
      slices.push({
        id: "tank-airstrike",
        label: "حمله هوایی",
        keyBadge: "G",
        color: "#ffd269",
        progress: hud.scoreSp >= AIR_STRIKE_COST_SP ? 1 : hud.scoreSp / AIR_STRIKE_COST_SP,
        disabled: hud.aircraftMode !== "none" || hud.scoreSp < AIR_STRIKE_COST_SP,
        icon: <Plane className={iconCls} />,
        onClick: onCallAirStrike,
      });
    }
    slices.push({
      id: "tank-zoom",
      label: "زوم / هدف‌گیر",
      keyBadge: "RMB",
      color: "#e3b459",
      progress: 1,
      active: hud.cameraMode === "gunner",
      icon: <ZoomIn className={iconCls} />,
      onClick: onToggleZoom,
    });
    if (!compact) {
      slices.push(
        {
          id: "thermal",
          label: "دید حرارتی",
          keyBadge: "N",
          color: "#45f0a5",
          progress: 1,
          active: hud.thermalEnabled,
          icon: <Eye className={iconCls} />,
          onClick: onToggleThermal,
        },
        {
          id: "slowmo",
          label: "حرکت آهسته",
          keyBadge: "T",
          color: "#ff9a73",
          progress: 1,
          active: hud.slowMoEnabled,
          icon: <Clock className={iconCls} />,
          onClick: onToggleSlowMo,
        }
      );
      if (!isZ30) {
        slices.push({
          id: "shellcam",
          label: "دوربین گلوله",
          keyBadge: "F",
          color: "#62f2ff",
          progress: 1,
          active: hud.shellCamEnabled,
          icon: <Flame className={iconCls} />,
          onClick: onToggleShellCam,
        });
      }
    }
  }

  const size = compact ? 146 : 176;
  const center = size / 2;
  const outerR = compact ? 68 : 83;
  const innerR = compact ? 23 : 28;
  const midR = (innerR + outerR) / 2;
  const gap = 0.045;
  const count = slices.length;
  const step = (Math.PI * 2) / Math.max(1, count);

  const hoveredSlice = hoveredId ? slices.find((s) => s.id === hoveredId) ?? null : null;
  const hubCode = isJet ? "JET" : isHeli ? "H-52" : isInfantry ? "SOF" : isZ30 ? "Z-30" : hud.tankId.toUpperCase();
  const isLocked = (isJet || isZ30) && hud.aircraftLockState === "locked";

  return (
    <div
      data-unified-ability-circle={compact ? "mobile" : "desktop"}
      className="relative flex flex-col items-center select-none touch-none pointer-events-auto"
      style={{ width: size, height: size }}
    >
      {/* Floating Hover Tooltip */}
      {!compact && hoveredSlice && (
        <div
          dir="rtl"
          className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-0.5 rounded-full bg-[#120f0b]/95 border border-[#e3b459]/75 text-[11px] font-bold text-[#fff4d8] shadow-lg"
        >
          <span>{hoveredSlice.label}</span>{" "}
          <span className="font-tactical text-[#e3b459]" dir="ltr">
            [{hoveredSlice.keyBadge}]
          </span>
        </div>
      )}

      {/* Single Outer Circular Chassis */}
      <div
        className="relative rounded-full border-2 border-[#e3b459]/70 bg-[#120f0b]/85 shadow-[0_10px_28px_rgba(0,0,0,0.65),inset_0_0_24px_rgba(227,180,89,0.12)]"
        style={{ width: size, height: size }}
      >
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full overflow-visible">
          {slices.map((s, idx) => {
            const start = -Math.PI / 2 + idx * step + gap / 2;
            const end = -Math.PI / 2 + (idx + 1) * step - gap / 2;
            const d = buildSectorPath(center, center, innerR + 2, outerR - 2, start, end);
            const progOuter = innerR + 2 + (outerR - innerR - 4) * Math.max(0, Math.min(1, s.progress));
            const progD = buildSectorPath(center, center, innerR + 2, progOuter, start, end);
            const isHovered = hoveredId === s.id;
            return (
              <g
                key={s.id}
                data-circle-action={s.id}
                className={s.disabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}
                onMouseEnter={() => setHoveredId(s.id)}
                onMouseLeave={() => {
                  setHoveredId(null);
                  if (s.onHold) s.onHold(false);
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (s.disabled) return;
                  if (compact) {
                    try { navigator.vibrate?.(12); } catch { /* ignore */ }
                  }
                  if (s.onHold) s.onHold(true);
                  else if (compact && s.onClick) s.onClick();
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  if (s.onHold) s.onHold(false);
                }}
                onPointerCancel={() => {
                  if (s.onHold) s.onHold(false);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (compact || s.disabled || s.onHold || !s.onClick) return;
                  s.onClick();
                }}
              >
                <path
                  d={d}
                  fill={s.active || isHovered ? `${s.color}36` : "rgba(32, 26, 19, 0.92)"}
                  stroke={s.active || s.pulse || isHovered ? s.color : "rgba(227, 180, 89, 0.28)"}
                  strokeWidth={s.active || s.pulse || isHovered ? 1.8 : 1}
                />
                {s.progress < 0.99 && (
                  <path d={progD} fill={`${s.color}28`} pointerEvents="none" />
                )}
                {s.pulse && (
                  <path d={d} fill="none" stroke={s.color} strokeWidth="2.4" className="animate-pulse" pointerEvents="none" />
                )}
              </g>
            );
          })}
          {/* Crisp Outer Compass Ring & Inner Hub Rim */}
          <circle
            cx={center}
            cy={center}
            r={outerR - 1}
            fill="none"
            stroke="rgba(227,180,89,0.5)"
            strokeWidth="1"
            pointerEvents="none"
          />
          <circle
            cx={center}
            cy={center}
            r={innerR}
            fill="#14110c"
            stroke={isLocked ? "#ff4d3b" : "#e3b459"}
            strokeWidth="1.8"
            pointerEvents="none"
          />
        </svg>

        {/* Positioned Icons + Keycap Badges INSIDE Each Sector */}
        {slices.map((s, idx) => {
          const angle = -Math.PI / 2 + (idx + 0.5) * step;
          const x = center + Math.cos(angle) * midR;
          const y = center + Math.sin(angle) * midR;
          return (
            <div
              key={`lbl-${s.id}`}
              className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center leading-none ${
                s.disabled ? "opacity-45" : ""
              }`}
              style={{ left: x, top: y, color: s.active || s.pulse ? "#fff" : s.color }}
            >
              {s.icon}
              {!compact && (
                <span
                  dir="ltr"
                  className="mt-0.5 text-[7px] font-tactical font-extrabold text-[#f5e7c9] opacity-95"
                >
                  {s.keyBadge}
                </span>
              )}
              {s.count !== undefined && (
                <span
                  dir="ltr"
                  className="absolute -top-2 -right-2.5 px-1 rounded-full bg-[#120f0b] border text-[8px] font-tactical font-extrabold text-[#fff4d8]"
                  style={{ borderColor: s.color }}
                >
                  {s.count}
                </span>
              )}
            </div>
          );
        })}

        {/* Center Hub Emblem / Live Lock Indicator */}
        <div
          className={`pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center rounded-full ${
            isLocked ? "animate-pulse" : ""
          }`}
          style={{ width: innerR * 1.9, height: innerR * 1.9 }}
        >
          <span
            dir="ltr"
            className={`font-tactical font-extrabold leading-none ${
              compact ? "text-[9px]" : "text-[11px]"
            } ${isLocked ? "text-[#ff624d]" : "text-[#f8e6bd]"}`}
          >
            {isLocked ? "LOCK" : hubCode}
          </span>
          {!compact && (
            <span className="text-[7px] font-bold text-[#c7b38a] mt-0.5">
              {isLocked ? "[F]" : "قابلیت"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export const CircularAbilityBar: React.FC<CircularAbilityBarProps> = (props) => {
  if (props.hud.phase !== "playing") return null;

  return (
    <div
      data-circular-ability-bar="true"
      className="hidden lg:flex pointer-events-none fixed bottom-2.5 left-1/2 -translate-x-1/2 z-20 items-center justify-center"
    >
      <RadialAbilityWheel {...props} compact={false} />
    </div>
  );
};
