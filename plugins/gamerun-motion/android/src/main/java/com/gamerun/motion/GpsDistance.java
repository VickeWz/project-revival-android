package com.gamerun.motion;

/**
 * The distance walked or run during a pass, from GPS fixes. No Android types, so it is unit tested.
 *
 * GPS wanders by several meters even when the phone lies still, so a fix only counts once it is
 * further from the last counted point than both fixes' accuracy together (at least MIN_MOVE).
 * Standing still, or shaking the phone on the spot, therefore adds nothing. Fixes less accurate
 * than MAX_ACCURACY are skipped, and a stretch covered faster than MAX_SPEED (a car or a bus)
 * moves the point without counting. The iPhone plugin (GameRunMotionPlugin.swift) has the same rules.
 */
final class GpsDistance {
    static final double MAX_ACCURACY = 30;
    static final double MIN_MOVE = 15;
    /** Meters per second: 25 km/h, faster than children run. */
    static final double MAX_SPEED = 7;
    private static final double EARTH_RADIUS = 6371000;

    private boolean hasPoint;
    private double latitude;
    private double longitude;
    private double accuracy;
    private long time;
    private double meters;
    private int fixes;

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
        set(lat, lon, acc, millis);
    }

    synchronized double meters() {
        return meters;
    }

    /** Accurate fixes received; 0 means the GPS never found the phone (indoors, or turned off). */
    synchronized int fixes() {
        return fixes;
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
