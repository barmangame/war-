import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bomb,
  Crosshair,
  Eye,
  Flame,
  Heart,
  Rocket,
  RotateCw,
  Shield,
  Wrench,
  Zap,
  ZoomIn,
} from "lucide-react";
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
  const isZ30 = mode === "tank" && hud.tankId === "z30";

  const roundBtn =
    "pointer-events-auto relative select-none touch-none active:scale-90 transition-transform w-12 h-12 sm:w-13 sm:h-13 rounded-full border bg-[#16130e]/85 flex flex-col items-center justify-center gap-0.5 text-[9px] font-bold text-[#fbf3e2] shadow-[0_6px_16px_rgba(0,0,0,0.48)]";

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
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-3 pb-3 sm:px-5 sm:pb-4"
        style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
      >
        {/* Left Thumb: Multi-Touch Virtual Joystick + Circular Boost/Brake */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={`${roundBtn} border-[#f2c15f]/65 w-11 h-11`}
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
                className={`${roundBtn} border-[#62f2ff]/60 w-11 h-11`}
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
            className="pointer-events-auto touch-none relative w-28 h-28 sm:w-30 sm:h-30 rounded-full bg-[#16130e]/60 border-2 border-[#e3b459]/45 flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
          >
            <div className="w-12 h-12 rounded-full border border-[#e3b459]/25 pointer-events-none" />
            <div
              ref={knobRef}
              className="absolute w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-[#e3b459]/75 border-2 border-[#fff4d8] shadow-[0_4px_12px_rgba(0,0,0,0.5)] pointer-events-none"
            />
          </div>
        </div>

        {/* Right Thumb: Circular Class-Aware Tactical Buttons + Big Round Fire Trigger */}
        <div className="flex items-end gap-2">
          <div className="grid grid-cols-2 gap-1.5">
            {mode === "jet" && (
              <>
                <button
                  type="button"
                  className={`${roundBtn} border-[#62f2ff]/70 text-[#dcfbff] ${
                    hud.aircraftLockState === "locked" ? "animate-pulse shadow-[0_0_16px_rgba(98,242,255,0.65)]" : ""
                  }`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onFireGuidedMissile();
                  }}
                >
                  <Rocket className="w-4 h-4 text-[#62f2ff]" />
                  <span>{hud.aircraftMissilesLeft}</span>
                </button>
                <button
                  type="button"
                  className={`${roundBtn} border-[#f2c15f]/70 text-[#fff3cf] ${
                    hud.missileIncomingWarning ? "animate-pulse" : ""
                  }`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onDeployFlares();
                  }}
                >
                  <Shield className="w-4 h-4 text-[#f2c15f]" />
                  <span>{hud.aircraftFlaresLeft}</span>
                </button>
                <button
                  type="button"
                  className={`${roundBtn} border-[#ff8b52]/70 text-[#ffe6d6] col-span-2 justify-self-end`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onDropBomb();
                  }}
                >
                  <Bomb className="w-4 h-4 text-[#ff8b52]" />
                  <span>{hud.aircraftBombsLeft}</span>
                </button>
              </>
            )}

            {mode === "heli" && (
              <>
                <button
                  type="button"
                  className={`${roundBtn} border-[#e3b459]/55`}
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
                  <ArrowUp className="w-4 h-4 text-[#e3b459]" />
                  <span>بالا</span>
                </button>
                <button
                  type="button"
                  className={`${roundBtn} border-[#e3b459]/55`}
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
                  <ArrowDown className="w-4 h-4 text-[#e3b459]" />
                  <span>پایین</span>
                </button>
                <button
                  type="button"
                  className={`${roundBtn} border-[#62f2ff]/70 text-[#dcfbff]`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onFireHeliMissile();
                  }}
                >
                  <Rocket className="w-4 h-4 text-[#62f2ff]" />
                  <span>{hud.heliMissilesLeft}</span>
                </button>
                <button
                  type="button"
                  className={`${roundBtn} border-[#ff8b52]/70 text-[#ffe6d6]`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onFireHeliRocket();
                  }}
                >
                  <Flame className="w-4 h-4 text-[#ff8b52]" />
                  <span>{hud.heliRocketsLeft}</span>
                </button>
              </>
            )}

            {mode === "infantry" && (
              <>
                <button
                  type="button"
                  className={`${roundBtn} border-[#ffd269]/65`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectInfantryWeapon(hud.infantryWeapon === "rpg" ? "rifle" : "rpg");
                  }}
                >
                  <Crosshair className="w-4 h-4 text-[#ffd269]" />
                  <span>{hud.infantryWeapon === "rpg" ? "تفنگ" : "RPG"}</span>
                </button>
                <button
                  type="button"
                  className={`${roundBtn} border-[#62f2ff]/60`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onToggleAds();
                  }}
                >
                  <Eye className="w-4 h-4 text-[#62f2ff]" />
                  <span>زوم</span>
                </button>
                <button
                  type="button"
                  className={`${roundBtn} border-[#ff8b52]/65`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onThrowGrenade();
                  }}
                >
                  <Bomb className="w-4 h-4 text-[#ff8b52]" />
                  <span>نارنجک</span>
                </button>
                <button
                  type="button"
                  className={`${roundBtn} border-[#65e68b]/65`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onUseMedkit();
                  }}
                >
                  <Heart className="w-4 h-4 text-[#65e68b]" />
                  <span>درمان</span>
                </button>
              </>
            )}

            {mode === "tank" && (
              <>
                {isZ30 ? (
                  <button
                    type="button"
                    data-mobile-z30-sam="true"
                    className={`${roundBtn} border-[#62f2ff] text-[#dcfbff] ${
                      hud.aircraftLockState === "locked" ? "animate-pulse shadow-[0_0_16px_rgba(98,242,255,0.75)]" : ""
                    }`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onFireZ30Sam();
                    }}
                  >
                    <Rocket className="w-4 h-4 text-[#62f2ff]" />
                    <span>SAM {hud.z30MissilesLeft}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`${roundBtn} border-[#ffd269]/60`}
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
                    <Crosshair className="w-4 h-4 text-[#ffd269]" />
                    <span>رگبار</span>
                  </button>
                )}
                <button
                  type="button"
                  className={`${roundBtn} border-[#e3b459]/65`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onToggleZoom();
                  }}
                >
                  <ZoomIn className="w-4 h-4 text-[#e3b459]" />
                  <span>زوم</span>
                </button>
                <button
                  type="button"
                  className={`${roundBtn} border-[#62f2ff]/60`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onTriggerSmoke();
                  }}
                >
                  <Shield className="w-4 h-4 text-[#62f2ff]" />
                  <span>دود</span>
                </button>
                <button
                  type="button"
                  className={`${roundBtn} border-[#65e68b]/60`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onTriggerRepair();
                  }}
                >
                  <Wrench className="w-4 h-4 text-[#65e68b]" />
                  <span>تعمیر</span>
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
    </>
  );
};
