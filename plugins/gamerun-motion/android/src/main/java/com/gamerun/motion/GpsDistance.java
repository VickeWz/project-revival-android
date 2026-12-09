package com.gamerun.motion;

/**
 * The distance walked or run during a pass, from GPS fixes. No Android types, so it is unit tested.
 *
 * GPS wanders by several meters even when the phone lies still, so a fix only counts once it is
 * further from the last counted point than both fixes' accuracy together (at least MIN_MOVE).
 * Standing still, or shaking the phone on the spot, therefore adds nothing. Fixes less accurate
 * than MAX_ACCURACY are skipped, and a stretch covered faster than MAX_SPEED (a car or a bus)
 * moves the point without counting. Its start and end are kept in fast(), so the app can leave out
 * the steps taken then and warn the child. The iPhone plugin (GameRunMotionPlugin.swift) has the
 * same rules.
 */
final class GpsDistance {
    static final double MAX_ACCURACY = 30;
    static final double MIN_MOVE = 15;
    /** Meters per second: 25 km/h, faster than children run. */
    static final double MAX_SPEED = 7;
    /** Fast stretches this close together become one (a car waiting at a red light). */
    static final long MERGE_GAP_MILLIS = 60_000;
    /** At most this many fast stretches are kept; after that the last one grows. */
    static final int MAX_STRETCHES = 50;
    private static final double EARTH_RADIUS = 6371000;

    private boolean hasPoint;
    private double latitude;
    private double longitude;
    private double accuracy;
    private long time;
    private double meters;
    private int fixes;
    /** Start and end (ms) of each stretch covered faster than MAX_SPEED, oldest first. */
    private final java.util.ArrayList<long[]> fast = new java.util.ArrayList<>();

    /** Adds one fix: degrees, its accuracy in meters (68 %), and its time in milliseconds. */
    synchronized void add(double lat, double lon, double acc, long millis) {
        if (!valid(lat, -90, 90) || !valid(lon, -180, 180) || !(acc > 0) || acc > MAX_ACCURACY) return;
        fixes++;
        if (!hasPoint) {
            set(lat, lon, acc, millis);
            return;
        }
        if (millis <= time) return;
        double moved = between(latitude, longitude, lat, lon);
        // Still near the point: wait (moving the point here would lose the stretch walked so far).
        if (moved < Math.max(MIN_MOVE, accuracy + acc)) return;
        double seconds = (millis - time) / 1000.0;
        if (moved / seconds <= MAX_SPEED) meters += moved;
        else addFast(time, millis);
        set(lat, lon, acc, millis);
    }

    /**
     * Continues a pass after GameRun or the phone restarted: the distance, fixes and fast stretches
     * saved before. The next fix starts a new point, so the time in between adds no distance.
     */
    synchronized void restore(double savedMeters, int savedFixes, long[] savedFast) {
        meters = Double.isFinite(savedMeters) ? Math.max(0, savedMeters) : 0;
        fixes = Math.max(0, savedFixes);
        fast.clear();
        if (savedFast != null) {
            for (int i = 0; i + 1 < savedFast.length; i += 2) addFast(savedFast[i], savedFast[i + 1]);
        }
        hasPoint = false;
    }

    synchronized double meters() {
        return meters;
    }

    /**
     * The stretches covered faster than MAX_SPEED as start, end, start, end, … in milliseconds since
     * 1970, oldest first. The app leaves out the steps taken in them.
     */
    synchronized long[] fast() {
        long[] list = new long[fast.size() * 2];
        for (int i = 0; i < fast.size(); i++) {
            list[i * 2] = fast.get(i)[0];
            list[i * 2 + 1] = fast.get(i)[1];
        }
        return list;
    }

    /** Accurate fixes received; 0 means the GPS never found the phone (indoors, or turned off). */
    synchronized int fixes() {
        return fixes;
    }

    private void addFast(long start, long end) {
        if (!fast.isEmpty()) {
            long[] previous = fast.get(fast.size() - 1);
            if (start - previous[1] <= MERGE_GAP_MILLIS || fast.size() >= MAX_STRETCHES) {
                previous[1] = Math.max(previous[1], end);
                return;
            }
        }
        fast.add(new long[] {start, end});
    }

    private void set(double lat, double lon, double acc, long millis) {
        hasPoint = true;
        latitude = lat;
        longitude = lon;
        accuracy = acc;
        time = millis;
    }

    private static boolean valid(double value, double min, double max) {
        return !Double.isNaN(value) && value >= min && value <= max;
    }

    /** Great-circle distance in meters (haversine). */
    static double between(double lat1, double lon1, double lat2, double lon2) {
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
            + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(a)));
    }
}
