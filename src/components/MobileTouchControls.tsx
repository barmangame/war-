import React, { useEffect, useRef, useState } from "react";
import { Crosshair, Flame, Shield, Zap } from "lucide-react";
import type { HudSnapshot } from "../game/types";

interface MobileTouchControlsProps {
  hud: HudSnapshot;
  onVirtualKey: (code: string, pressed: boolean) => void;
  onVirtualFireHeld: (held: boolean) => void;
  onTriggerSmoke: () => void;
  onTriggerRepair: () => void;
  onToggleMg: (held: boolean) => void;
  onToggleZoom: () => void;
  onFireGuidedMissile: () => void;
  onDeployFlares: () => void;
  onDropBomb: () => void;
  onFireHeliMissile: () => void;
  onFireHeliRocket: () => void;
  onSelectInfantryWeapon: (w: "rifle" | "rpg") => void;
  onThrowGrenade: () => void;
  onUseMedkit: () => void;
  onToggleAds: () => void;
}

function useIsTouchViewport(): boolean {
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
    return () => window.removeEventListener("resize", check);
  }, []);

  return isTouch;
}

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({
  hud,
  onVirtualKey,
  onVirtualFireHeld,
  onTriggerSmoke,
  onTriggerRepair,
  onToggleMg,
  onToggleZoom,
  onFireGuidedMissile,
  onDeployFlares,
  onDropBomb,
  onFireHeliMissile,
  onFireHeliRocket,
  onSelectInfantryWeapon,
  onThrowGrenade,
  onUseMedkit,
  onToggleAds,
}) => {
  const isTouch = useIsTouchViewport();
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

  const chipBtn =
    "pointer-events-auto select-none touch-none active:scale-95 transition-transform px-2.5 py-2 rounded-md border border-[#e3b459]/45 bg-[#16130e]/85 text-[11px] font-bold text-[#fbf3e2] min-w-[54px] text-center shadow-[0_6px_16px_rgba(0,0,0,0.45)]";

  return (
    <div
      dir="ltr"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-3 pb-3 sm:px-5 sm:pb-5"
      style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
    >
      {/* Left Thumb: Multi-Touch Virtual Joystick */}
      <div className="flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className={`${chipBtn} flex items-center justify-center gap-1`}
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
            <Zap className="w-3.5 h-3.5 text-[#f2c15f]" />
            <span>توربو</span>
          </button>
          {mode === "jet" && (
            <button
              type="button"
              className={chipBtn}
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
              ترمز
            </button>
          )}
        </div>
        <div
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyUp}
          onPointerCancel={handleJoyUp}
          onLostPointerCapture={handleJoyUp}
          className="pointer-events-auto touch-none relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#16130e]/60 border-2 border-[#e3b459]/45 flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          <div className="w-12 h-12 rounded-full border border-[#e3b459]/25 pointer-events-none" />
          <div
            ref={knobRef}
            className="absolute w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#e3b459]/75 border-2 border-[#fff4d8] shadow-[0_4px_12px_rgba(0,0,0,0.5)] pointer-events-none"
          />
        </div>
      </div>

      {/* Right Thumb: Class-Aware Tactical Action Buttons + Big Fire Trigger */}
      <div className="flex items-end gap-2">
        <div className="grid grid-cols-2 gap-1.5">
          {mode === "jet" && (
            <>
              <button
                type="button"
                className={`${chipBtn} border-[#62f2ff]/60 text-[#dcfbff]`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onFireGuidedMissile();
                }}
              >
                موشک ({hud.aircraftMissilesLeft})
              </button>
              <button
                type="button"
                className={`${chipBtn} border-[#f2c15f]/60 text-[#fff3cf]`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onDeployFlares();
                }}
              >
                فلیر ({hud.aircraftFlaresLeft})
              </button>
              <button
                type="button"
                className={`${chipBtn} col-span-2 border-[#ff8b52]/60 text-[#ffe6d6]`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onDropBomb();
                }}
              >
                بمب ({hud.aircraftBombsLeft})
              </button>
            </>
          )}

          {mode === "heli" && (
            <>
              <button
                type="button"
                className={chipBtn}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onVirtualKey("KeyE", true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onVirtualKey("KeyE", false);
                }}
                onPointerCancel={() => onVirtualKey("KeyE", false)}
              >
                بالا ▲
              </button>
              <button
                type="button"
                className={chipBtn}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onVirtualKey("KeyQ", true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onVirtualKey("KeyQ", false);
                }}
                onPointerCancel={() => onVirtualKey("KeyQ", false)}
              >
                پایین ▼
              </button>
              <button
                type="button"
                className={`${chipBtn} border-[#62f2ff]/60 text-[#dcfbff]`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onFireHeliMissile();
                }}
              >
                موشک ({hud.heliMissilesLeft})
              </button>
              <button
                type="button"
                className={`${chipBtn} border-[#ff8b52]/60 text-[#ffe6d6]`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onFireHeliRocket();
                }}
              >
                راکت ({hud.heliRocketsLeft})
              </button>
            </>
          )}

          {mode === "infantry" && (
            <>
              <button
                type="button"
                className={chipBtn}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectInfantryWeapon(hud.infantryWeapon === "rpg" ? "rifle" : "rpg");
                }}
              >
                {hud.infantryWeapon === "rpg" ? "تفنگ" : "RPG"}
              </button>
              <button
                type="button"
                className={chipBtn}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onToggleAds();
                }}
              >
                نشانه
              </button>
              <button
                type="button"
                className={chipBtn}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onThrowGrenade();
                }}
              >
                نارنجک
              </button>
              <button
                type="button"
                className={chipBtn}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onUseMedkit();
                }}
              >
                درمان
              </button>
            </>
          )}

          {mode === "tank" && (
            <>
              <button
                type="button"
                className={chipBtn}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onToggleMg(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onToggleMg(false);
                }}
                onPointerCancel={() => onToggleMg(false)}
              >
                رگبار
              </button>
              <button
                type="button"
                className={chipBtn}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onToggleZoom();
                }}
              >
                زوم
              </button>
              <button
                type="button"
                className={`${chipBtn} flex items-center justify-center gap-1`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onTriggerSmoke();
                }}
              >
                <Shield className="w-3 h-3 text-[#62f2ff]" />
                <span>دود</span>
              </button>
              <button
                type="button"
                className={chipBtn}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onTriggerRepair();
                }}
              >
                تعمیر
              </button>
            </>
          )}
        </div>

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
          className="pointer-events-auto touch-none active:scale-95 transition-transform w-20 h-20 sm:w-22 sm:h-22 rounded-full bg-[#e36434]/90 border-2 border-[#ffd8b0] shadow-[0_8px_24px_rgba(227,100,52,0.5)] flex flex-col items-center justify-center gap-0.5 text-[#fff6e5]"
        >
          {mode === "tank" ? <Crosshair className="w-7 h-7" /> : <Flame className="w-7 h-7" />}
          <span className="text-xs font-extrabold">آتش</span>
        </button>
      </div>
    </div>
  );
};
