package com.gamerun.screentime;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class UnlockClockTest {
    private static final long MIN = 60_000;
    private static final long NOW = 1_765_300_860_000L;

    /** A 30-minute window made at NOW, 1 000 s after boot number 7. */
    private static long end(long now, long boot, long elapsed) {
        return UnlockClock.effectiveEnd(NOW + 30 * MIN, now, boot, elapsed, 7, 1_000_000, 30 * MIN);
    }

    @Test
    public void runsOnTheTimeSinceBoot() {
        assertEquals(NOW + 30 * MIN, end(NOW, 7, 1_000_000));
        assertEquals(NOW + 30 * MIN, end(NOW + 10 * MIN, 7, 1_000_000 + 10 * MIN));
    }

    @Test
    public void settingTheClockBackDoesNotMakeItLonger() {
        // Ten minutes in, the clock is set back two hours: 20 minutes are still left, not 2 h 20 min.
        long now = NOW + 10 * MIN - 120 * MIN;
        assertEquals(now + 20 * MIN, end(now, 7, 1_000_000 + 10 * MIN));
    }

    @Test
    public void settingTheClockForwardOnlyEndsItEarlier() {
        long now = NOW + 60 * MIN;
        assertTrue(end(now, 7, 1_000_000 + 5 * MIN) <= now);
    }

    @Test
    public void aRestartKeepsTheTimeLeftButNeverMore() {
        // Restarted 12 minutes in (honest clock): 18 minutes are left.
        assertEquals(NOW + 30 * MIN, UnlockClock.effectiveEnd(NOW + 30 * MIN, NOW + 12 * MIN, 8, 20_000, 7, 1_000_000 + 10 * MIN, 20 * MIN));
        // Restarted and the clock set back a day: at most what was left at the last anchor.
        long back = NOW - 24 * 60 * MIN;
        assertEquals(back + 20 * MIN, UnlockClock.effectiveEnd(NOW + 30 * MIN, back, 8, 20_000, 7, 1_000_000 + 10 * MIN, 20 * MIN));
    }

    @Test
    public void overStaysOver() {
        long back = NOW - 60 * MIN;
        assertTrue(UnlockClock.effectiveEnd(NOW + 30 * MIN, back, 7, 1_000_000 + 40 * MIN, 7, 1_000_000, 0) <= back);
        assertTrue(UnlockClock.effectiveEnd(NOW + 30 * MIN, back, 9, 5_000, 7, 1_000_000, 0) <= back);
        assertFalse(UnlockClock.renew(9, 5_000, 7, 1_000_000, 0));
    }

    @Test
    public void olderWindowsWithoutAnAnchorKeepTheirEnd() {
        assertEquals(NOW + 30 * MIN, UnlockClock.effectiveEnd(NOW + 30 * MIN, NOW, 7, 1, -1, -1, -1));
        assertTrue(UnlockClock.renew(7, 1, -1, -1, -1));
        assertEquals(0, UnlockClock.effectiveEnd(0, NOW, 7, 1, 7, 1, 5));
    }

    @Test
    public void theAnchorIsRenewedEvery30SecondsAndAfterARestart() {
        assertFalse(UnlockClock.renew(7, 1_000_000 + 29_000, 7, 1_000_000, MIN));
        assertTrue(UnlockClock.renew(7, 1_000_000 + 30_000, 7, 1_000_000, MIN));
        assertTrue(UnlockClock.renew(8, 10, 7, 1_000_000, MIN));
        // Boot count unknown: a smaller time since boot means a restart.
        assertTrue(UnlockClock.renew(-1, 10, -1, 1_000_000, MIN));
    }

    @Test
    public void withoutABootCountTheTimeSinceBootStillCounts() {
        long back = NOW - 60 * MIN;
        assertEquals(back + 20 * MIN, UnlockClock.effectiveEnd(NOW + 30 * MIN, back, -1, 1_000_000 + 10 * MIN, -1, 1_000_000, 30 * MIN));
    }
}
