package com.gamerun.motion;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** The numbers come from src/lib/movement-formula.ts and pass-metrics.ts, so the lock screen agrees with the app. */
public class PassLiveTextTest {
    @Test
    public void minutesMatchTheApp() {
        assertEquals(35, PassLiveText.minutes(3000, 2000, 175, 2));
        assertEquals(1, PassLiveText.minutes(500, 100, 200, 0));
        assertEquals(557, PassLiveText.minutes(12000, 9000, 130, 5));
        assertEquals(1182, PassLiveText.minutes(40000, 30000, 250, 3));
        assertEquals(28, PassLiveText.minutes(2000, 5000, 150, 1));
        assertEquals(6279, PassLiveText.minutes(100000, 80000, 130, 5));
    }

    @Test
    public void noGpsMeansNoPassMinutes() {
        assertEquals(0, PassLiveText.minutes(3000, 0, 175, 2));
        assertEquals(0, PassLiveText.minutes(3000, -1, 175, 2));
        assertEquals(0, PassLiveText.minutes(3000, Double.NaN, 175, 2));
        assertEquals(0, PassLiveText.minutes(3000, 2000, 0, 2));
    }

    @Test
    public void distanceLikeTheApp() {
        assertEquals("0 m", PassLiveText.distance(0));
        assertEquals("85 m", PassLiveText.distance(85));
        assertEquals("100 m", PassLiveText.distance(101));
        assertEquals("850 m", PassLiveText.distance(856));
        assertEquals("990 m", PassLiveText.distance(999));
        assertEquals("1 km", PassLiveText.distance(1000));
        assertEquals("1,8 km", PassLiveText.distance(1849));
        assertEquals("2 km", PassLiveText.distance(2000));
        assertEquals("12,3 km", PassLiveText.distance(12345));
    }

    @Test
    public void textsForTheLockScreen() {
        assertEquals("2 345", PassLiveText.steps(2345));
        assertArrayEquals(
            new String[] { "Pass pågår · +12 min", "2 345 steg · 1,8 km", "2 345 steg · 1,8 km\nSkärmtid 45 min nu, ≈ 57 min efter passet" },
            PassLiveText.running(12, 2345, 1849, 45)
        );
        assertEquals("Pass pågår", PassLiveText.running(0, 10, 5, -1)[0]);
        assertEquals("10 steg\nIngen GPS: stegen räknas som vardagssteg.", PassLiveText.running(0, 10, -1, 45)[2]);
        assertArrayEquals(new String[] { "Bra jobbat! +12 min skärmtid", "Du har 57 min skärmtid." }, PassLiveText.saved(12, 57));
    }

    @Test
    public void readsTheStartTimeWhateverKindOfNumberItArrivesAs() {
        // A start time in milliseconds is too big for an int, so Capacitor hands it over as a Long.
        assertEquals(1_765_300_000_000L, PassLiveText.millis(1_765_300_000_000L));
        assertEquals(1_765_300_000_000L, PassLiveText.millis(1.7653e12));
        assertEquals(1_000L, PassLiveText.millis(1_000));
        assertEquals(-1L, PassLiveText.millis(null));
        assertEquals(-1L, PassLiveText.millis("1765300000000"));
        assertEquals(-1L, PassLiveText.millis(0));
        assertEquals(-1L, PassLiveText.millis(Double.NaN));
    }
}
