package com.gamerun.motion;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class GpsDistanceTest {
    /** About 0.000009 degrees of latitude per meter. */
    private static final double DEGREE_PER_METER = 1 / 111195.0;
    private static final double LAT = 59.33;
    private static final double LON = 18.06;

    @Test
    public void walkingAKilometerCountsAboutAKilometer() {
        GpsDistance gps = new GpsDistance();
        // 1 000 m north at 1.4 m/s, a fix every 2 seconds, 8 m accuracy.
        for (int second = 0; second <= 714; second += 2) {
            gps.add(LAT + second * 1.4 * DEGREE_PER_METER, LON, 8, second * 1000L);
        }
        assertTrue("meters " + gps.meters(), gps.meters() > 950 && gps.meters() <= 1001);
    }

    @Test
    public void standingStillWithGpsWanderingAddsNothing() {
        GpsDistance gps = new GpsDistance();
        // Thirty minutes on the spot; the fixes wander up to 6 m in every direction with 5 m accuracy.
        java.util.Random random = new java.util.Random(7);
        for (int second = 0; second < 1800; second += 2) {
            double north = (random.nextDouble() * 2 - 1) * 6;
            double east = (random.nextDouble() * 2 - 1) * 6;
            gps.add(LAT + north * DEGREE_PER_METER, LON + east * DEGREE_PER_METER / Math.cos(Math.toRadians(LAT)), 5, second * 1000L);
        }
        assertEquals(0, gps.meters(), 0);
        assertEquals(900, gps.fixes());
    }

    @Test
    public void inaccurateFixesAreSkipped() {
        GpsDistance gps = new GpsDistance();
        gps.add(LAT, LON, 8, 0);
        gps.add(LAT + 500 * DEGREE_PER_METER, LON, 500, 60_000);
        assertEquals(0, gps.meters(), 0);
        assertEquals(1, gps.fixes());
    }

    @Test
    public void aCarRideDoesNotCount() {
        GpsDistance gps = new GpsDistance();
        // 2 km in 2 minutes (60 km/h), then 100 m walked in 70 seconds.
        gps.add(LAT, LON, 5, 0);
        gps.add(LAT + 2000 * DEGREE_PER_METER, LON, 5, 120_000);
        gps.add(LAT + 2100 * DEGREE_PER_METER, LON, 5, 190_000);
        assertEquals(100, gps.meters(), 1);
    }

    @Test
    public void aGapWithTheScreenOffStillCountsTheStretch() {
        GpsDistance gps = new GpsDistance();
        gps.add(LAT, LON, 5, 0);
        gps.add(LAT + 300 * DEGREE_PER_METER, LON, 5, 240_000);
        assertEquals(300, gps.meters(), 1);
    }
}
