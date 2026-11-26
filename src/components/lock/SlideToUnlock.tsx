import { useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { ChevronRight, Loader2 } from "lucide-react";

const KNOB = 56;
const PAD = 4;

interface SlideToUnlockProps {
  /** Shown in the track, e.g. "Dra för att låsa upp 15 min". */
  label: string;
  /** Name for screen readers, e.g. "Lås upp 15 minuter". */
  actionLabel: string;
  disabled?: boolean;
  busy?: boolean;
  /** Resolves true when the unlock worked; the knob then stays at the end. */
  onComplete: () => Promise<boolean>;
}

/**
 * Drag the knob to the right to spend screen time. Dragging (not tapping) avoids spending minutes by
 * accident. Screen readers get an ordinary button with the same action.
 */
export function SlideToUnlock({ label, actionLabel, disabled = false, busy = false, onComplete }: SlideToUnlockProps) {
  const track = useRef<HTMLDivElement>(null);
  const [max, setMax] = useState(0);
  const x = useMotionValue(0);
  const labelOpacity = useTransform(x, [0, Math.max(1, max * 0.55)], [1, 0]);
  const fill = useTransform(x, (value) => value + KNOB + PAD * 2);

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const measure = () => setMax(Math.max(0, element.clientWidth - KNOB - PAD * 2));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const springBack = () => void animate(x, 0, { type: "spring", stiffness: 500, damping: 40 });

  const complete = async () => {
    if (disabled || busy) return;
    await animate(x, max, { duration: 0.15, ease: "easeOut" });
    if (!(await onComplete())) springBack();
  };

  const nudge = () => {
    if (disabled || busy || x.get() > 0) return;
    void animate(x, [0, 28, 0], { duration: 0.6, ease: "easeInOut" });
  };

  return (
    <div
      ref={track}
      className="relative h-16 w-full overflow-hidden rounded-full bg-white/10 ring-1 ring-inset ring-white/15 backdrop-blur-xl"
      aria-disabled={disabled || busy}
    >
      <motion.div aria-hidden="true" className="absolute inset-y-0 left-0 rounded-full bg-white/10" style={{ width: fill }} />
      <motion.span
        aria-hidden="true"
        style={{ opacity: labelOpacity }}
        className="lock-shimmer pointer-events-none absolute inset-0 flex items-center justify-center pl-14 pr-4 text-[15px] font-semibold"
      >
        {label}
      </motion.span>
      <motion.div
        aria-hidden="true"
        drag={disabled || busy ? false : "x"}
        dragConstraints={{ left: 0, right: max }}
        dragElastic={0.04}
        dragMomentum={false}
        style={{ x, width: KNOB, height: KNOB, top: PAD, left: PAD }}
        onTap={nudge}
        onDragEnd={() => {
          if (x.get() >= max * 0.85) void complete();
          else springBack();
        }}
        className={
          "absolute flex touch-none items-center justify-center rounded-full bg-white text-black shadow-[0_6px_20px_-6px_rgba(0,0,0,0.6)] " +
          (disabled ? "opacity-40" : "cursor-grab active:cursor-grabbing")
        }
      >
        {busy ? <Loader2 className="h-6 w-6 animate-spin" /> : <ChevronRight className="h-7 w-7" strokeWidth={2.5} />}
      </motion.div>
      <button type="button" className="sr-only" disabled={disabled || busy} onClick={() => void complete()}>
        {actionLabel}
      </button>
    </div>
  );
}
