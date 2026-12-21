import { useEffect, useRef, useState } from "react";

interface SplashIntroProps {
  onFinish: () => void;
}

const LETTERS = ["B", "&", "B", " ", "S", "T", "U", "D", "I", "O"];

type SplashPhase = "ready" | "enter" | "hold" | "exit" | "fade";

export function SplashIntro({ onFinish }: SplashIntroProps) {
  const [phase, setPhase] = useState<SplashPhase>("ready");
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let raf1 = 0;
    let raf2 = 0;
    const timers: number[] = [];

    const startSequence = () => {
      if (reduced) {
        setPhase("hold");
        timers.push(window.setTimeout(() => setPhase("fade"), 950));
        timers.push(window.setTimeout(() => onFinishRef.current(), 1320));
        return;
      }

      setPhase("enter");
      // Enter: 10 chars × 65ms stagger + 540ms rise ≈ 1190ms
      timers.push(window.setTimeout(() => setPhase("hold"), 1260));
      // Hold cleanly centered with amber hairline
      timers.push(window.setTimeout(() => setPhase("exit"), 2160));
      // Exit: 10 chars × 55ms stagger + 460ms drop ≈ 1010ms
      timers.push(window.setTimeout(() => setPhase("fade"), 3120));
      timers.push(window.setTimeout(() => onFinishRef.current(), 3500));
    };

    // Wait until the browser has actually finished initial WebGL setup and painted
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        startSequence();
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      for (const id of timers) window.clearTimeout(id);
    };
  }, []);

  const handleSkip = () => {
    setPhase("fade");
    window.setTimeout(() => onFinishRef.current(), 220);
  };

  return (
    <div
      data-splash-intro="true"
      data-splash-phase={phase}
      onClick={handleSkip}
      role="status"
      aria-label="B&B STUDIO"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#120f0b] select-none cursor-pointer transition-opacity duration-350 ${
        phase === "fade" ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Subtle warm tactical radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgba(227, 180, 89, 0.16) 0%, rgba(28, 25, 20, 0.25) 42%, rgba(12, 10, 7, 0.96) 80%)",
        }}
      />

      {/* Masked letter stage: letters emerge strictly from below center and drop straight back down */}
      <div
        dir="ltr"
        className="relative z-10 flex items-center justify-center overflow-hidden px-4 py-4"
      >
        <div className="flex items-baseline gap-1 sm:gap-2">
          {LETTERS.map((ch, idx) => {
            if (ch === " ") {
              return <span key={`sp-${idx}`} className="w-3 sm:w-5 shrink-0" aria-hidden="true" />;
            }
            const isAmp = ch === "&";
            const delayMs = phase === "exit" ? idx * 55 : idx * 65;
            const animClass =
              phase === "enter"
                ? "bnb-letter-enter"
                : phase === "exit"
                  ? "bnb-letter-exit"
                  : phase === "hold"
                    ? "opacity-100 translate-y-0"
                    : "opacity-0 translate-y-[125%]";

            return (
              <span
                key={`${ch}-${idx}`}
                className={`font-tactical inline-block text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-[0.06em] leading-none will-change-transform ${
                  isAmp ? "text-[#e3b459]" : "text-[#fbf3e2]"
                } ${animClass}`}
                style={{
                  animationDelay: `${delayMs}ms`,
                  textShadow: isAmp
                    ? "0 0 26px rgba(227,180,89,0.55)"
                    : "0 8px 28px rgba(0,0,0,0.65)",
                }}
              >
                {ch}
              </span>
            );
          })}
        </div>
      </div>

      {/* Crisp amber baseline expanding during hold and retracting on exit */}
      <div
        aria-hidden="true"
        className={`relative z-10 mt-2 h-[2px] w-44 sm:w-64 origin-center bg-gradient-to-r from-transparent via-[#e3b459] to-transparent transition-transform duration-500 ease-out ${
          phase === "hold" ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
        }`}
      />
    </div>
  );
}
