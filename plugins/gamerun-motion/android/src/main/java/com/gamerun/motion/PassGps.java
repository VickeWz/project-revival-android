package com.gamerun.motion;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * The GPS distance of the pass that is running, shared by the plugin and PassLocationService
 * (same process). Only the distance is kept: no positions are saved or sent anywhere.
 *
 * The distance is also saved on the phone (at most every 5 seconds), so a pass continues with what it
 * had when GameRun is closed or the phone restarts: the pass ends only with "Avsluta pass".
 */
final class PassGps {
    private static final String PREFS = "gamerun.passGps";
    private static final long SAVE_EVERY_MS = 5_000;
    /** A pass nobody ends stops measuring after 12 hours (it keeps what it measured). */
    static final long MAX_RUN_MS = 12L * 60 * 60 * 1000;

    private static String sessionId;
    private static GpsDistance distance;
    private static boolean failed;
    private static long startedAt;
    private static long lastSaved;

    private PassGps() {}

    /** Starts measuring for this pass, or continues what was saved for it. False when it already runs. */
    static synchronized boolean start(Context context, String id) {
        if (id.equals(sessionId) && distance != null && !failed) return false;
        sessionId = id;
        distance = new GpsDistance();
        failed = false;
        startedAt = System.currentTimeMillis();
        SharedPreferences prefs = prefs(context);
        if (id.equals(prefs.getString("sessionId", null))) {
            distance.restore(
                Double.longBitsToDouble(prefs.getLong("meters", 0)),
                prefs.getInt("fixes", 0),
                parse(prefs.getString("fast", ""))
            );
            startedAt = prefs.getLong("startedAt", startedAt);
        } else {
            prefs.edit().clear().putString("sessionId", id).putLong("startedAt", startedAt).apply();
        }
        lastSaved = 0;
        return true;
    }

    static synchronized void add(double latitude, double longitude, double accuracy, long millis) {
        if (distance != null) distance.add(latitude, longitude, accuracy, millis);
    }

    /** Saves the distance so far, at most every 5 seconds. */
    static synchronized void save(Context context) {
        if (sessionId == null || distance == null) return;
        long now = System.currentTimeMillis();
        if (now - lastSaved < SAVE_EVERY_MS && now >= lastSaved) return;
        lastSaved = now;
        prefs(context).edit()
            .putString("sessionId", sessionId)
            .putLong("startedAt", startedAt)
            .putLong("meters", Double.doubleToRawLongBits(distance.meters()))
            .putInt("fixes", distance.fixes())
            .putString("fast", join(distance.fast()))
            .apply();
    }

    /** Whether this pass has measured for longer than 12 hours (then the GPS stops by itself). */
    static synchronized boolean tooLong(long now) {
        return sessionId != null && now - startedAt > MAX_RUN_MS;
    }

    /** The service could not get locations (permission taken away, or not allowed to start). */
    static synchronized void fail() {
        failed = true;
    }

    static synchronized boolean active() {
        return sessionId != null;
    }

    /** The pass the GPS measures now, or null. */
    static synchronized String session() {
        return failed ? null : sessionId;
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
    static synchronized boolean stop(Context context, String id) {
        if (id == null || !id.equals(sessionId)) return false;
        stopAll();
        prefs(context).edit().clear().apply();
        return true;
    }

    static synchronized void stopAll() {
        sessionId = null;
        distance = null;
        failed = false;
    }

    static String join(long[] values) {
        StringBuilder text = new StringBuilder();
        for (long value : values) {
            if (text.length() > 0) text.append(',');
            text.append(value);
        }
        return text.toString();
    }

    static long[] parse(String text) {
        if (text == null || text.isEmpty()) return new long[0];
        String[] parts = text.split(",");
        long[] values = new long[parts.length - parts.length % 2];
        try {
            for (int i = 0; i < values.length; i++) values[i] = Long.parseLong(parts[i].trim());
        } catch (NumberFormatException e) {
            return new long[0];
        }
        return values;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
