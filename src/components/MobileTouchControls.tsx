import React, { useEffect, useRef, useState } from "react";
import { Crosshair, Flame, RotateCw, Zap } from "lucide-react";
import type { HudSnapshot } from "../game/types";
import { RadialAbilityWheel } from "./CircularAbilityBar";

interface MobileTouchControlsProps {
  hud: HudSnapshot;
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

function useTouchState(): { isTouch: boolean; isPortrait: boolean } {
  const [state, setState] = useState({ isTouch: false, isPortrait: false });

  useEffect(() => {
    const check = () => {
      const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
      const small = window.innerWidth <= 920;
      const hasTouch = navigator.maxTouchPoints > 0;
      const isTouch = coarse || (hasTouch && window.innerWidth <= 1280) || small;
      const isPortrait = window.innerHeight > window.innerWidth;
      setState({ isTouch, isPortrait });
    };
    check();
    window.addEventListener("resize", check);
    window.addEventListener("orientationchange", check);
    return () => {
      window.removeEventListener("resize", check);
      window.removeEventListener("orientationchange", check);
    };
  }, []);

  return state;
}

async function requestLandscapeRotation(): Promise<void> {
  try {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!document.fullscreenElement) {
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
    }
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orient?.lock) {
      await orient.lock("landscape");
    }
  } catch {
    // Browser blocked auto-rotation lock; user can freely rotate phone physically
  }
}

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({
  hud,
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
  const { isTouch, isPortrait } = useTouchState();
  const knobRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const joyCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const activeDirs = useRef({ w: false, s: false, a: false, d: false });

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
    const dead = 14;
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
    if (knobRef.current) {
      knobRef.current.style.transform = "translate3d(0px, 0px, 0)";
    }
    updateDirections(0, 0);
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyPointerId.current !== null) return;
    joyPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    joyCenter.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const maxR = r.width * 0.36;
    const dx = Math.max(-maxR, Math.min(maxR, e.clientX - joyCenter.current.x));
    const dy = Math.max(-maxR, Math.min(maxR, e.clientY - joyCenter.current.y));
    if (knobRef.current) knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    updateDirections(dx, dy);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const maxR = r.width * 0.36;
    const rawX = e.clientX - joyCenter.current.x;
    const rawY = e.clientY - joyCenter.current.y;
    const dist = Math.hypot(rawX, rawY) || 1;
    const clamped = Math.min(maxR, dist);
    const dx = (rawX / dist) * clamped;
    const dy = (rawY / dist) * clamped;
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
    "pointer-events-auto relative select-none touch-none active:scale-90 transition-transform w-11 h-11 rounded-full border bg-[#16130e]/85 flex flex-col items-center justify-center gap-0.5 text-[9px] font-bold text-[#fbf3e2] shadow-[0_6px_16px_rgba(0,0,0,0.48)]";

  return (
    <>
      {/* Optional non-blocking rotate-to-landscape button on portrait phones */}
      {isPortrait && (
        <button
          type="button"
          data-rotate-landscape="true"
          onClick={(e) => {
            e.stopPropagation();
            void requestLandscapeRotation();
          }}
          className="pointer-events-auto fixed top-[48px] left-2.5 z-30 flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#16130e]/85 border border-[#e3b459]/60 text-[10px] font-bold text-[#f8e6bd] shadow-lg active:scale-95"
        >
          <RotateCw className="w-3 h-3 text-[#e3b459]" />
          <span>چرخش افقی</span>
        </button>
      )}

      <div
        dir="ltr"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-2.5 pb-2.5 sm:px-5 sm:pb-4"
        style={{ paddingBottom: "max(10px, env(safe-area-inset-bottom))" }}
      >
        {/* Left Thumb: Multi-Touch Virtual Joystick + Boost/Brake */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={`${roundChip} border-[#f2c15f]/65`}
              onPointerDown={(e) => {
                e.stopPropagation();
                onVirtualKey("ShiftLeft", true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onVirtualKey("ShiftLeft", false);
              }}
              onPointerCancel={() => onVirtualKey("ShiftLeft", false)}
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
                  onVirtualKey("ControlLeft", true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onVirtualKey("ControlLeft", false);
                }}
                onPointerCancel={() => onVirtualKey("ControlLeft", false)}
              >
                <span className="text-[10px] leading-none">ترمز</span>
              </button>
            )}
          </div>
          <div
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            onLostPointerCapture={handleJoyUp}
            className="pointer-events-auto touch-none relative w-26 h-26 sm:w-30 sm:h-30 rounded-full bg-[#16130e]/60 border-2 border-[#e3b459]/45 flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
          >
            <div className="w-11 h-11 rounded-full border border-[#e3b459]/25 pointer-events-none" />
            <div
              ref={knobRef}
              className="absolute w-11 h-11 sm:w-13 sm:h-13 rounded-full bg-[#e3b459]/75 border-2 border-[#fff4d8] shadow-[0_4px_12px_rgba(0,0,0,0.5)] pointer-events-none"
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
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              onVirtualFireHeld(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onVirtualFireHeld(false);
            }}
            onPointerCancel={() => onVirtualFireHeld(false)}
            onLostPointerCapture={() => onVirtualFireHeld(false)}
            className="pointer-events-auto touch-none active:scale-95 transition-transform w-18 h-18 sm:w-22 sm:h-22 rounded-full bg-[#e36434]/90 border-2 border-[#ffd8b0] shadow-[0_8px_24px_rgba(227,100,52,0.5)] flex flex-col items-center justify-center gap-0.5 text-[#fff6e5]"
          >
            {mode === "tank" ? <Crosshair className="w-6 h-6 sm:w-7 sm:h-7" /> : <Flame className="w-6 h-6 sm:w-7 sm:h-7" />}
            <span className="text-[11px] font-extrabold">آتش</span>
          </button>
        </div>
      </div>
    </>
  );
};
