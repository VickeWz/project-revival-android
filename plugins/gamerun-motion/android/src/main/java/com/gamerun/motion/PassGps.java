package com.gamerun.motion;

/**
 * The GPS distance of the pass that is running, shared by the plugin and PassLocationService
 * (same process). Only the distance is kept: no positions are saved or sent anywhere.
 */
final class PassGps {
    private static String sessionId;
    private static GpsDistance distance;
    private static boolean failed;

    private PassGps() {}

    static synchronized void start(String id) {
        sessionId = id;
        distance = new GpsDistance();
        failed = false;
    }

    static synchronized void add(double latitude, double longitude, double accuracy, long millis) {
        if (distance != null) distance.add(latitude, longitude, accuracy, millis);
    }

    /** The service could not get locations (permission taken away, or not allowed to start). */
    static synchronized void fail() {
        failed = true;
    }

    static synchronized boolean active() {
        return sessionId != null;
    }

    static synchronized boolean running(String id) {
        return id != null && id.equals(sessionId) && !failed;
    }

    /** Meters so far for this pass, or -1 when it has no GPS. */
    static synchronized double meters(String id) {
        return id != null && id.equals(sessionId) && distance != null ? distance.meters() : -1;
    }

    /** This pass's stretches faster than 25 km/h (start, end, … in ms), or none. */
    static synchronized long[] fast(String id) {
        return id != null && id.equals(sessionId) && distance != null ? distance.fast() : new long[0];
    }

    static synchronized int fixes(String id) {
        return id != null && id.equals(sessionId) && distance != null ? distance.fixes() : 0;
    }

    /** Ends this pass's GPS; true when it was the running one (an old screen must not stop a newer pass). */
    static synchronized boolean stop(String id) {
        if (id == null || !id.equals(sessionId)) return false;
        stopAll();
        return true;
    }

    static synchronized void stopAll() {
        sessionId = null;
        distance = null;
        failed = false;
    }
}
