import React from "react";
import {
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

interface CircleActionProps {
  label: string;
  keyBadge: string;
  color: string;
  progress: number; // 0..1 (1 = ready)
  active?: boolean;
  pulse?: boolean;
  disabled?: boolean;
  count?: number | string;
  onClick?: () => void;
  onHold?: (held: boolean) => void;
  children: React.ReactNode;
  testId?: string;
}

const CircleAction: React.FC<CircleActionProps> = ({
  label,
  keyBadge,
  color,
  progress,
  active = false,
  pulse = false,
  disabled = false,
  count,
  onClick,
  onHold,
  children,
  testId,
}) => {
  const r = 22;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, progress));
  const dashOffset = circ * (1 - clamped);

  return (
    <button
      type="button"
      tabIndex={-1}
      data-circle-action={testId}
      title={`${label} [${keyBadge}]`}
      disabled={disabled}
      onClick={(e) => {
        e.currentTarget.blur();
        if (!onHold && onClick) onClick();
      }}
      onPointerDown={(e) => {
        if (onHold) {
          e.stopPropagation();
          onHold(true);
        }
      }}
      onPointerUp={(e) => {
        if (onHold) {
          e.stopPropagation();
          onHold(false);
        }
      }}
      onPointerLeave={() => {
        if (onHold) onHold(false);
      }}
      className={`group relative w-12 h-12 rounded-full flex items-center justify-center transition-transform active:scale-95 select-none ${
        disabled ? "opacity-45 cursor-not-allowed" : "cursor-pointer hover:scale-105"
      } ${pulse ? "animate-pulse" : ""}`}
      style={{
        backgroundColor: active ? `${color}38` : "rgba(22, 19, 14, 0.88)",
        boxShadow: active || pulse ? `0 0 18px ${color}66` : "0 6px 16px rgba(0,0,0,0.5)",
      }}
    >
      <svg viewBox="0 0 50 50" className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" aria-hidden="true">
        <circle cx="25" cy="25" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2.6" />
        <circle
          cx="25"
          cy="25"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="2.8"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
        />
      </svg>

      <div className="relative z-10 flex flex-col items-center justify-center" style={{ color: active ? "#ffffff" : color }}>
        {children}
      </div>

      {count !== undefined && (
        <span
          dir="ltr"
          className="absolute -top-1 -right-1 z-20 min-w-[18px] h-[18px] px-1 rounded-full bg-[#120f0b] border text-[9px] font-tactical font-extrabold flex items-center justify-center text-[#fff5df]"
          style={{ borderColor: color }}
        >
          {count}
        </span>
      )}

      <span
        dir="ltr"
        className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 z-20 px-1.5 py-[1px] rounded-full bg-[#120f0b] border border-[#e3b459]/65 text-[8px] font-tactical font-extrabold text-[#f8e6bd] leading-none whitespace-nowrap"
      >
        {keyBadge}
      </span>
    </button>
  );
};

interface CircularAbilityBarProps {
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
}

export const CircularAbilityBar: React.FC<CircularAbilityBarProps> = ({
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
}) => {
  if (hud.phase !== "playing") return null;

  const isJet = hud.aircraftMode === "pilot";
  const isHeli = hud.aircraftMode === "heli_pilot";
  const isInfantry = hud.playerClass === "infantry" && hud.aircraftMode === "none";
  const isZ30 = !isJet && !isHeli && !isInfantry && hud.tankId === "z30";

  const smokeReady = hud.smokeMaxCooldown > 0 ? 1 - hud.smokeCooldown / hud.smokeMaxCooldown : 1;
  const repairReady =
    hud.repairProgress > 0
      ? hud.repairProgress
      : hud.repairMaxCooldown > 0
        ? 1 - hud.repairCooldown / hud.repairMaxCooldown
        : 1;
  const artyReady = hud.artilleryMaxCooldown > 0 ? 1 - hud.artilleryCooldown / hud.artilleryMaxCooldown : 1;

  return (
    <div
      data-circular-ability-bar="true"
      className="hidden lg:flex pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 z-20 items-center gap-2.5 px-3 py-2 rounded-full bg-[#120f0b]/65 border border-[#e3b459]/35 backdrop-blur-sm shadow-[0_10px_28px_rgba(0,0,0,0.45)]"
    >
      {isJet && (
        <>
          <CircleAction
            testId="jet-missile"
            label="موشک هدایت‌شونده"
            keyBadge="F"
            color="#62f2ff"
            progress={hud.aircraftMissilesLeft / Math.max(1, hud.aircraftMaxMissiles)}
            count={hud.aircraftMissilesLeft}
            pulse={hud.aircraftLockState === "locked" && hud.aircraftMissilesLeft > 0}
            disabled={hud.aircraftMissilesLeft <= 0}
            onClick={onFireGuidedMissile}
          >
            <Rocket className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="jet-flares"
            label="فلیر ضدموشک"
            keyBadge="X"
            color="#ffd269"
            progress={hud.aircraftFlareCd > 0 ? Math.max(0, 1 - hud.aircraftFlareCd / 2.4) : 1}
            count={hud.aircraftFlaresLeft}
            pulse={hud.missileIncomingWarning && hud.aircraftFlaresLeft > 0}
            disabled={hud.aircraftFlaresLeft <= 0}
            onClick={onDeployFlares}
          >
            <Shield className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="jet-bomb"
            label="بمباران"
            keyBadge="SPC"
            color="#ff8652"
            progress={hud.aircraftBombsLeft > 0 ? 1 : 0}
            count={hud.aircraftBombsLeft}
            disabled={hud.aircraftBombsLeft <= 0}
            onClick={onDropBomb}
          >
            <Bomb className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="thermal"
            label="دید حرارتی"
            keyBadge="N"
            color="#45f0a5"
            progress={1}
            active={hud.thermalEnabled}
            onClick={onToggleThermal}
          >
            <Eye className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="slowmo"
            label="حرکت آهسته"
            keyBadge="T"
            color="#ff9a73"
            progress={1}
            active={hud.slowMoEnabled}
            onClick={onToggleSlowMo}
          >
            <Clock className="w-5 h-5" />
          </CircleAction>
        </>
      )}

      {isHeli && (
        <>
          <CircleAction
            testId="heli-missile"
            label="موشک ضدزره"
            keyBadge="F"
            color="#ff8652"
            progress={hud.heliMissilesLeft / 4}
            count={hud.heliMissilesLeft}
            disabled={hud.heliMissilesLeft <= 0}
            onClick={onFireHeliMissile}
          >
            <Rocket className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="heli-rocket"
            label="راکت هیدرا"
            keyBadge="2"
            color="#ffd269"
            progress={hud.heliRocketsLeft / 16}
            count={hud.heliRocketsLeft}
            disabled={hud.heliRocketsLeft <= 0}
            onClick={onFireHeliRocket}
          >
            <Flame className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="heli-flare"
            label="فلیر"
            keyBadge="X"
            color="#62f2ff"
            progress={1}
            pulse={hud.missileIncomingWarning}
            onClick={onDeployFlares}
          >
            <Shield className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="thermal"
            label="دید حرارتی"
            keyBadge="N"
            color="#45f0a5"
            progress={1}
            active={hud.thermalEnabled}
            onClick={onToggleThermal}
          >
            <Eye className="w-5 h-5" />
          </CircleAction>
        </>
      )}

      {isInfantry && (
        <>
          <CircleAction
            testId="inf-weapon"
            label={hud.infantryWeapon === "rpg" ? "تغییر به تفنگ" : "تغییر به RPG"}
            keyBadge={hud.infantryWeapon === "rpg" ? "1" : "2"}
            color="#ffd269"
            progress={1}
            active={hud.infantryWeapon === "rpg"}
            count={hud.infantryWeapon === "rpg" ? hud.infantryRpgAmmo : undefined}
            onClick={() => onSelectInfantryWeapon(hud.infantryWeapon === "rpg" ? "rifle" : "rpg")}
          >
            <Crosshair className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="inf-grenade"
            label="نارنجک"
            keyBadge="Q"
            color="#ff8652"
            progress={hud.infantryGrenadeCd > 0 ? Math.max(0, 1 - hud.infantryGrenadeCd / 6) : 1}
            disabled={hud.infantryGrenadeCd > 0}
            onClick={onThrowGrenade}
          >
            <Bomb className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="inf-medkit"
            label="درمان"
            keyBadge="E"
            color="#65e68b"
            progress={1}
            onClick={onUseMedkit}
          >
            <Heart className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="thermal"
            label="دید حرارتی"
            keyBadge="N"
            color="#45f0a5"
            progress={1}
            active={hud.thermalEnabled}
            onClick={onToggleThermal}
          >
            <Eye className="w-5 h-5" />
          </CircleAction>
        </>
      )}

      {!isJet && !isHeli && !isInfantry && (
        <>
          {isZ30 && (
            <CircleAction
              testId="z30-sam"
              label="موشک زمین‌به‌هوا Z-30"
              keyBadge="F"
              color="#62f2ff"
              progress={
                hud.z30MissilesLeft < hud.z30MaxMissiles && hud.z30ReloadTimer > 0
                  ? Math.max(0, 1 - hud.z30ReloadTimer / 9.0)
                  : hud.z30MissilesLeft / Math.max(1, hud.z30MaxMissiles)
              }
              count={hud.z30MissilesLeft}
              active={hud.aircraftLockState === "locked"}
              pulse={hud.aircraftLockState === "locked" && hud.z30MissilesLeft > 0}
              disabled={hud.z30MissilesLeft <= 0 || hud.z30MissileCd > 0}
              onClick={onFireZ30Sam}
            >
              <Rocket className="w-5 h-5" />
            </CircleAction>
          )}
          <CircleAction
            testId="tank-mg"
            label="تیربار هم‌محور"
            keyBadge="Q"
            color="#ffd269"
            progress={1 - hud.mgHeat}
            onHold={onMgHold}
          >
            <Crosshair className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="tank-smoke"
            label="پرده دود"
            keyBadge="X"
            color="#62f2ff"
            progress={smokeReady}
            active={hud.smokeActive}
            disabled={hud.smokeCooldown > 0}
            onClick={onTriggerSmoke}
          >
            <Cloud className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="tank-repair"
            label="تعمیر میدانی"
            keyBadge="E"
            color="#65e68b"
            progress={repairReady}
            active={hud.repairProgress > 0}
            disabled={hud.repairCooldown > 0 || hud.repairProgress > 0}
            onClick={onTriggerRepair}
          >
            <Wrench className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="tank-arty"
            label="آتش توپخانه"
            keyBadge="4"
            color="#ff8652"
            progress={artyReady}
            disabled={hud.artilleryCooldown > 0 || (hud.mode === "battle" && hud.scoreSp < ARTILLERY_COST_SP)}
            onClick={onCallArtillery}
          >
            <Target className="w-5 h-5" />
          </CircleAction>
          {hud.mode === "battle" && hud.battleSubMode !== "ground" && (
            <CircleAction
              testId="tank-airstrike"
              label="حمله هوایی"
              keyBadge="G"
              color="#ffd269"
              progress={hud.scoreSp >= AIR_STRIKE_COST_SP ? 1 : hud.scoreSp / AIR_STRIKE_COST_SP}
              disabled={hud.aircraftMode !== "none" || hud.scoreSp < AIR_STRIKE_COST_SP}
              onClick={onCallAirStrike}
            >
              <Plane className="w-5 h-5" />
            </CircleAction>
          )}
          <CircleAction
            testId="tank-zoom"
            label="زوم / هدف‌گیر (راست‌کلیک)"
            keyBadge="RMB"
            color="#e3b459"
            progress={1}
            active={hud.cameraMode === "gunner"}
            onClick={onToggleZoom}
          >
            <ZoomIn className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="thermal"
            label="دید حرارتی"
            keyBadge="N"
            color="#45f0a5"
            progress={1}
            active={hud.thermalEnabled}
            onClick={onToggleThermal}
          >
            <Eye className="w-5 h-5" />
          </CircleAction>
          <CircleAction
            testId="slowmo"
            label="حرکت آهسته"
            keyBadge="T"
            color="#ff9a73"
            progress={1}
            active={hud.slowMoEnabled}
            onClick={onToggleSlowMo}
          >
            <Clock className="w-5 h-5" />
          </CircleAction>
          {!isZ30 && (
            <CircleAction
              testId="shellcam"
              label="دوربین تعقیب گلوله"
              keyBadge="F"
              color="#62f2ff"
              progress={1}
              active={hud.shellCamEnabled}
              onClick={onToggleShellCam}
            >
              <Flame className="w-5 h-5" />
            </CircleAction>
          )}
        </>
      )}
    </div>
  );
};
