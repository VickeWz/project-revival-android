package com.gamerun.screentime;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;

import java.util.TimeZone;
import org.junit.Test;

public class UnlockLiveTextTest {
    private static final TimeZone STOCKHOLM = TimeZone.getTimeZone("Europe/Stockholm");
    /** 18:21:00 on a December evening in Stockholm. */
    private static final long NOW = 1_765_300_860_000L;

    @Test
    public void timeLeftRoundsUpLikeTheApp() {
        assertEquals("24 min", UnlockLiveText.left(NOW, NOW + 24 * 60_000));
        assertEquals("24 min", UnlockLiveText.left(NOW, NOW + 23 * 60_000 + 1));
        assertEquals("under 1 min", UnlockLiveText.left(NOW, NOW + 59_000));
        assertEquals("1 h", UnlockLiveText.left(NOW, NOW + 60 * 60_000));
        assertEquals("1 h 5 min", UnlockLiveText.left(NOW, NOW + 65 * 60_000));
        assertEquals("under 1 min", UnlockLiveText.left(NOW, NOW - 5_000));
    }

    @Test
    public void chipFitsTheStatusBar() {
        assertEquals("24 min", UnlockLiveText.chip(NOW, NOW + 24 * 60_000));
        assertEquals("2h 0m", UnlockLiveText.chip(NOW, NOW + 120 * 60_000));
        assertEquals("<1 min", UnlockLiveText.chip(NOW, NOW + 10_000));
        for (long minutes : new long[] { 1, 59, 61, 180 }) {
            assertEquals(true, UnlockLiveText.chip(NOW, NOW + minutes * 60_000).length() <= 7);
        }
    }

    @Test
    public void linesForTheLockScreen() {
        assertArrayEquals(
            new String[] { "Skärmtid kvar: 24 min", "Apparna är öppna till 18:45 · 30 min kvar i saldot" },
            UnlockLiveText.lines(NOW, NOW + 24 * 60_000, 30, STOCKHOLM)
        );
        assertEquals("Apparna är öppna till 18:45", UnlockLiveText.lines(NOW, NOW + 24 * 60_000, -1, STOCKHOLM)[1]);
    }

    @Test
    public void progressFromStartToEnd() {
        assertEquals(0, UnlockLiveText.progress(NOW, NOW, NOW + 600_000));
        assertEquals(500, UnlockLiveText.progress(NOW + 300_000, NOW, NOW + 600_000));
        assertEquals(1000, UnlockLiveText.progress(NOW + 900_000, NOW, NOW + 600_000));
        assertEquals(1000, UnlockLiveText.progress(NOW, NOW, NOW));
    }
}
