package com.gamerun.motion;

import static org.junit.Assert.assertArrayEquals;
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
        // The ride's time is kept, so the app can leave out the steps taken then.
        assertArrayEquals(new long[] {0, 120_000}, gps.fast());
    }

    @Test
    public void walkingAndRunningLeaveNoFastStretches() {
        GpsDistance gps = new GpsDistance();
        // 2 km at 6.5 m/s (23 km/h, a fast run), a fix every second.
        for (int second = 0; second <= 300; second++) {
            gps.add(LAT + second * 6.5 * DEGREE_PER_METER, LON, 5, second * 1000L);
        }
        assertTrue("meters " + gps.meters(), gps.meters() > 1900);
        assertEquals(0, gps.fast().length);
    }

    @Test
    public void aCarWaitingAtARedLightIsOneStretch() {
        GpsDistance gps = new GpsDistance();
        // 50 km/h (14 m/s) for 20 s, 45 s at a red light, then 20 s more.
        long at = 0;
        double north = 0;
        for (int second = 0; second < 20; second++) gps.add(LAT + (north += 14) * DEGREE_PER_METER, LON, 5, at += 1000);
        at += 45_000;
        for (int second = 0; second < 20; second++) gps.add(LAT + (north += 14) * DEGREE_PER_METER, LON, 5, at += 1000);
        long[] fast = gps.fast();
        assertEquals(2, fast.length);
        assertEquals(1000, fast[0]);
        // Fixes 14 m apart are closer than 15 m, so a stretch ends on every other fix.
        assertTrue("end " + fast[1], fast[1] >= at - 2_000 && fast[1] <= at);
    }

    @Test
    public void rideStretchesFarApartStaySeparate() {
        GpsDistance gps = new GpsDistance();
        // A bus ride (1 km in 60 s), a 5-minute walk (400 m), another ride.
        gps.add(LAT, LON, 5, 0);
        gps.add(LAT + 1000 * DEGREE_PER_METER, LON, 5, 60_000);
        gps.add(LAT + 1400 * DEGREE_PER_METER, LON, 5, 360_000);
        gps.add(LAT + 2400 * DEGREE_PER_METER, LON, 5, 420_000);
        assertArrayEquals(new long[] {0, 60_000, 360_000, 420_000}, gps.fast());
        assertEquals(400, gps.meters(), 1);
    }

    @Test
    public void keepsAtMostFiftyStretchesByGrowingTheLast() {
        GpsDistance gps = new GpsDistance();
        double north = 0;
        long at = 0;
        gps.add(LAT, LON, 5, at);
        // 60 short rides, each 100 m in 5 s, with a 2-minute walk of 150 m in between.
        for (int ride = 0; ride < 60; ride++) {
            gps.add(LAT + (north += 100) * DEGREE_PER_METER, LON, 5, at += 5_000);
            gps.add(LAT + (north += 150) * DEGREE_PER_METER, LON, 5, at += 120_000);
        }
        long[] fast = gps.fast();
        assertEquals(100, fast.length);
        // The last stretch reaches the end of the last ride.
        assertEquals(at - 120_000, fast[99]);
    }

    @Test
    public void aGapWithTheScreenOffStillCountsTheStretch() {
        GpsDistance gps = new GpsDistance();
        gps.add(LAT, LON, 5, 0);
        gps.add(LAT + 300 * DEGREE_PER_METER, LON, 5, 240_000);
        assertEquals(300, gps.meters(), 1);
    }

    @Test
    public void continuesASavedPassWithoutCountingTheGap() {
        GpsDistance gps = new GpsDistance();
        gps.restore(1234.5, 40, new long[] { 1_000, 2_000, 200_000, 210_000 });
        assertEquals(1234.5, gps.meters(), 0.001);
        assertEquals(40, gps.fixes());
        assertArrayEquals(new long[] { 1_000, 2_000, 200_000, 210_000 }, gps.fast());
        // The first fix after the restart only starts a new point, however far away it is.
        gps.add(59.3300, 18.0600, 5, 300_000);
        assertEquals(1234.5, gps.meters(), 0.001);
        gps.restore(Double.NaN, -3, null);
        assertEquals(0, gps.meters(), 0);
        assertEquals(0, gps.fixes());
        assertArrayEquals(new long[0], gps.fast());
    }

    @Test
    public void savedStretchesReadBackTheSame() {
        assertArrayEquals(new long[] { 1, 2, 3, 4 }, PassGps.parse(PassGps.join(new long[] { 1, 2, 3, 4 })));
        assertArrayEquals(new long[0], PassGps.parse(""));
        assertArrayEquals(new long[] { 5, 6 }, PassGps.parse("5,6,7"));
        assertArrayEquals(new long[0], PassGps.parse("a,b"));
    }
}
