import { useEffect, useRef } from "react";
import { msUntilNextSecond } from "@/lib/screen-time";

/**
 * Calls onTick(Date.now()) every time the countdown to endsAt shows a new second, and once more when
 * it reaches zero. Each wait is computed from the real clock and the absolute end time (never by
 * counting ticks), so a busy thread or a paused app cannot make it drift or skip; coming back to the
 * app ticks at once. It stops, and leaves no timer or listener behind, when endsAt has passed or
 * changes (a new unlock, or one ended early) and when the component goes away.
 */
export function useSecondTicker(endsAt: number, onTick: (now: number) => void) {
  const onTickRef = useRef(onTick);
  onTickRef.current = onTick;

  useEffect(() => {
    if (!(endsAt > Date.now())) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const tick = () => {
      if (stopped) return;
      const now = Date.now();
      onTickRef.current(now);
      const wait = msUntilNextSecond(endsAt, now);
      // A few ms past the change, so the rounded-up second has really moved on when we look.
      timer = wait > 0 ? setTimeout(tick, wait + 5) : undefined;
    };
    const resync = () => {
      if (document.visibilityState !== "visible") return;
      if (timer) clearTimeout(timer);
      tick();
    };

    tick();
    document.addEventListener("visibilitychange", resync);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", resync);
    };
  }, [endsAt]);
}
