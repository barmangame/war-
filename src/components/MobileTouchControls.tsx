import React, { useEffect, useRef, useState } from "react";
import { Crosshair, Flame, Zap } from "lucide-react";
import type { HudSnapshot } from "../game/types";
import { RadialAbilityWheel } from "./CircularAbilityBar";

interface MobileTouchControlsProps {
  hud: HudSnapshot;
  forceLandscape?: boolean;
  onVirtualKey: (code: string, pressed: boolean) => void;
  onVirtualFireHeld: (held: boolean) => void;
  onTriggerSmoke: () => void;
  onTriggerRepair: () => void;
  onToggleMg: (held: boolean) => void;
  onToggleZoom: () => void;
  onCallArtillery: () => void;
  onCallAirStrike: () => void;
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
  onToggleAds: () => void;
}

function useTouchState(): boolean {
  const [isTouch, setIsTouch] = useState(false);

  useEffect(() => {
    const check = () => {
      const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
      const small = window.innerWidth <= 920;
      const hasTouch = navigator.maxTouchPoints > 0;
      setIsTouch(coarse || (hasTouch && window.innerWidth <= 1280) || small);
    };
    check();
    window.addEventListener("resize", check);
    window.addEventListener("orientationchange", check);
    return () => {
      window.removeEventListener("resize", check);
      window.removeEventListener("orientationchange", check);
    };
  }, []);

  return isTouch;
}

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({
  hud,
  forceLandscape = false,
  onVirtualKey,
  onVirtualFireHeld,
  onTriggerSmoke,
  onTriggerRepair,
  onToggleMg,
  onToggleZoom,
  onCallArtillery,
  onCallAirStrike,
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
}) => {
  const isTouch = useTouchState();
  const knobRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const joyCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const activeDirs = useRef({ w: false, s: false, a: false, d: false });
  const [joyActive, setJoyActive] = useState(false);
  const [fireHeld, setFireHeld] = useState(false);
  const [boostHeld, setBoostHeld] = useState(false);

  const haptic = (ms = 10) => {
    try {
      navigator.vibrate?.(ms);
    } catch {
      // Ignore blocked vibration in restricted browsers
    }
  };

  useEffect(() => {
    return () => {
      onVirtualKey("KeyW", false);
      onVirtualKey("KeyS", false);
      onVirtualKey("KeyA", false);
      onVirtualKey("KeyD", false);
      onVirtualKey("ShiftLeft", false);
      onVirtualKey("ControlLeft", false);
      onVirtualKey("KeyE", false);
      onVirtualKey("KeyQ", false);
      onVirtualFireHeld(false);
      onToggleMg(false);
    };
  }, []);

  if (!isTouch || hud.phase !== "playing" || hud.classSwitcherOpen) {
    return null;
  }

  const updateDirections = (dx: number, dy: number) => {
    const dead = 12;
    const w = dy < -dead;
    const s = dy > dead;
    const a = dx < -dead;
    const d = dx > dead;
    const prev = activeDirs.current;
    if (prev.w !== w) { prev.w = w; onVirtualKey("KeyW", w); }
    if (prev.s !== s) { prev.s = s; onVirtualKey("KeyS", s); }
    if (prev.a !== a) { prev.a = a; onVirtualKey("KeyA", a); }
    if (prev.d !== d) { prev.d = d; onVirtualKey("KeyD", d); }
  };

  const resetJoystick = () => {
    joyPointerId.current = null;
    setJoyActive(false);
    if (knobRef.current) {
      knobRef.current.style.transform = "translate3d(0px, 0px, 0)";
    }
    updateDirections(0, 0);
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyPointerId.current !== null) return;
    joyPointerId.current = e.pointerId;
    setJoyActive(true);
    haptic(6);
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    joyCenter.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const maxR = Math.min(r.width, r.height) * 0.36;
    const rawX = e.clientX - joyCenter.current.x;
    const rawY = e.clientY - joyCenter.current.y;
    const gameX = forceLandscape ? rawY : rawX;
    const gameY = forceLandscape ? -rawX : rawY;
    const dx = Math.max(-maxR, Math.min(maxR, gameX));
    const dy = Math.max(-maxR, Math.min(maxR, gameY));
    if (knobRef.current) knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    updateDirections(dx, dy);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const maxR = Math.min(r.width, r.height) * 0.36;
    const rawX = e.clientX - joyCenter.current.x;
    const rawY = e.clientY - joyCenter.current.y;
    const gameX = forceLandscape ? rawY : rawX;
    const gameY = forceLandscape ? -rawX : rawY;
    const dist = Math.hypot(gameX, gameY) || 1;
    const clamped = Math.min(maxR, dist);
    const dx = (gameX / dist) * clamped;
    const dy = (gameY / dist) * clamped;
    if (knobRef.current) knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    updateDirections(dx, dy);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    resetJoystick();
  };

  const mode =
    hud.aircraftMode === "pilot"
      ? "jet"
      : hud.aircraftMode === "heli_pilot"
        ? "heli"
        : hud.playerClass === "infantry"
          ? "infantry"
          : "tank";

  const roundChip =
    "pointer-events-auto relative select-none touch-none active:scale-90 transition-all w-11 h-11 rounded-full border bg-[#16130e]/88 flex flex-col items-center justify-center gap-0.5 text-[9px] font-bold text-[#fbf3e2] shadow-[0_6px_16px_rgba(0,0,0,0.48)]";

  return (
    <>
      <div
        dir="ltr"
        className="pointer-events-none touch-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between"
        style={{
          paddingBottom: "max(10px, env(safe-area-inset-bottom))",
          paddingLeft: "max(10px, env(safe-area-inset-left))",
          paddingRight: "max(10px, env(safe-area-inset-right))",
        }}
      >
        {/* Left Thumb: Multi-Touch Virtual Joystick + Boost/Brake */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={`${roundChip} ${
                boostHeld
                  ? "border-[#ffe28a] bg-[#e3b459]/30 scale-95 shadow-[0_0_16px_rgba(242,193,95,0.55)]"
                  : "border-[#f2c15f]/65"
              }`}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setBoostHeld(true);
                haptic(10);
                onVirtualKey("ShiftLeft", true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                setBoostHeld(false);
                onVirtualKey("ShiftLeft", false);
              }}
              onPointerCancel={() => {
                setBoostHeld(false);
                onVirtualKey("ShiftLeft", false);
              }}
              onLostPointerCapture={() => {
                setBoostHeld(false);
                onVirtualKey("ShiftLeft", false);
              }}
            >
              <Zap className="w-4 h-4 text-[#f2c15f]" />
              <span className="leading-none">توربو</span>
            </button>
            {mode === "jet" && (
              <button
                type="button"
                className={`${roundChip} border-[#62f2ff]/60`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  haptic(10);
                  onVirtualKey("ControlLeft", true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onVirtualKey("ControlLeft", false);
                }}
                onPointerCancel={() => onVirtualKey("ControlLeft", false)}
                onLostPointerCapture={() => onVirtualKey("ControlLeft", false)}
              >
                <span className="text-[10px] leading-none">ترمز</span>
              </button>
            )}
          </div>
          <div
            data-virtual-joystick="true"
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            onLostPointerCapture={handleJoyUp}
            className={`pointer-events-auto touch-none relative w-28 h-28 sm:w-32 sm:h-32 rounded-full border-2 flex items-center justify-center transition-colors ${
              joyActive
                ? "bg-[#1a150e]/75 border-[#f2c15f]/85 shadow-[0_0_24px_rgba(227,180,89,0.32)]"
                : "bg-[#16130e]/58 border-[#e3b459]/45 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
            }`}
          >
            {/* Subtle compass chevrons */}
            <span className="pointer-events-none absolute top-1.5 text-[8px] text-[#e3b459]/65 leading-none">▲</span>
            <span className="pointer-events-none absolute bottom-1.5 text-[8px] text-[#e3b459]/65 leading-none">▼</span>
            <span className="pointer-events-none absolute left-1.5 text-[8px] text-[#e3b459]/65 leading-none">◄</span>
            <span className="pointer-events-none absolute right-1.5 text-[8px] text-[#e3b459]/65 leading-none">►</span>
            <div className="w-11 h-11 rounded-full border border-[#e3b459]/28 pointer-events-none" />
            <div
              ref={knobRef}
              className={`absolute w-12 h-12 sm:w-13 sm:h-13 rounded-full border-2 border-[#fff4d8] shadow-[0_4px_14px_rgba(0,0,0,0.55)] pointer-events-none transition-colors ${
                joyActive ? "bg-[#f2c15f]/90" : "bg-[#e3b459]/75"
              }`}
            />
          </div>
        </div>

        {/* Right Thumb: Single Unified Ability Circle + Big Round Fire Trigger */}
        <div className="flex items-end gap-2">
          <RadialAbilityWheel
            hud={hud}
            compact={true}
            onMgHold={onToggleMg}
            onTriggerSmoke={onTriggerSmoke}
            onTriggerRepair={onTriggerRepair}
            onCallArtillery={onCallArtillery}
            onCallAirStrike={onCallAirStrike}
            onToggleZoom={onToggleZoom}
            onToggleShellCam={onToggleShellCam}
            onToggleSlowMo={onToggleSlowMo}
            onToggleThermal={onToggleThermal}
            onFireGuidedMissile={onFireGuidedMissile}
            onFireZ30Sam={onFireZ30Sam}
            onDeployFlares={onDeployFlares}
            onDropBomb={onDropBomb}
            onFireHeliMissile={onFireHeliMissile}
            onFireHeliRocket={onFireHeliRocket}
            onSelectInfantryWeapon={onSelectInfantryWeapon}
            onThrowGrenade={onThrowGrenade}
            onUseMedkit={onUseMedkit}
            onToggleAds={onToggleAds}
            onVirtualKey={onVirtualKey}
          />

          <button
            type="button"
            data-touch-fire="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              setFireHeld(true);
              haptic(16);
              onVirtualFireHeld(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setFireHeld(false);
              onVirtualFireHeld(false);
            }}
            onPointerCancel={() => {
              setFireHeld(false);
              onVirtualFireHeld(false);
            }}
            onLostPointerCapture={() => {
              setFireHeld(false);
              onVirtualFireHeld(false);
            }}
            className={`pointer-events-auto touch-none transition-all w-20 h-20 sm:w-22 sm:h-22 rounded-full border-2 flex flex-col items-center justify-center gap-0.5 text-[#fff6e5] ${
              fireHeld
                ? "scale-92 bg-[#ff5a26] border-[#fff0c4] shadow-[0_0_28px_rgba(255,100,45,0.8)]"
                : "bg-[#e36434]/92 border-[#ffd8b0] shadow-[0_8px_24px_rgba(227,100,52,0.5)]"
            }`}
          >
            {mode === "tank" ? <Crosshair className="w-6 h-6 sm:w-7 sm:h-7" /> : <Flame className="w-6 h-6 sm:w-7 sm:h-7" />}
            <span className="text-[11px] font-extrabold leading-none">آتش</span>
          </button>
        </div>
      </div>
    </>
  );
};
