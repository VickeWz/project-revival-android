package com.gamerun.screentime;

/**
 * When the unlock window really ends, so that changing the phone's date or time cannot make it longer.
 * Without Android, so it can be unit tested.
 *
 * With the window the phone saves an anchor: the boot it was made in, the time since boot
 * (SystemClock.elapsedRealtime, which the date and time settings do not touch) and how much was left
 * then. Within the same boot the time left only shrinks with the time since boot. After a restart the
 * time since boot starts again, so the wall clock is used, but never for more than what was left at the
 * last anchor. A wall clock set forward only ends the window earlier. An anchor with nothing left
 * (0) keeps the window over whatever the clock says.
 */
final class UnlockClock {
    /** How often the anchor is renewed while a window runs, so a restart loses at most this much. */
    static final long ANCHOR_EVERY_MS = 30_000;

    private UnlockClock() {}

    /**
     * The window's end in wall-clock ms for `now`.
     *
     * @param wallEnd the end the server gave, in ms since 1970 (0 when there has been no window)
     * @param anchorRemaining ms left at the anchor, or below 0 when there is no anchor (an older version)
     */
    static long effectiveEnd(long wallEnd, long now, long boot, long elapsed, long anchorBoot, long anchorElapsed, long anchorRemaining) {
        if (wallEnd <= 0) return wallEnd;
        if (anchorRemaining < 0) return wallEnd;
        long remaining;
        // Without a boot count (older phones) a smaller time since boot is what shows a restart.
        boolean sameBoot = boot == anchorBoot && elapsed >= anchorElapsed;
        if (sameBoot) {
            remaining = anchorRemaining - (elapsed - anchorElapsed);
        } else {
            remaining = Math.min(wallEnd - now, anchorRemaining);
        }
        // A clock set forward only ends it earlier.
        remaining = Math.min(remaining, wallEnd - now);
        return now + remaining;
    }

    /** Whether the anchor should be renewed now (after a restart, or every 30 seconds while it runs). */
    static boolean renew(long boot, long elapsed, long anchorBoot, long anchorElapsed, long anchorRemaining) {
        if (anchorRemaining == 0) return false;
        if (anchorRemaining < 0 || boot != anchorBoot || elapsed < anchorElapsed) return true;
        return elapsed - anchorElapsed >= ANCHOR_EVERY_MS;
    }
}
