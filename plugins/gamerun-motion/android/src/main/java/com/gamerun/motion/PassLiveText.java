package com.gamerun.motion;

import java.util.Locale;

/**
 * What the running pass shows on the lock screen, without Android, so it can be unit tested.
 * The minutes follow src/lib/movement-formula.ts (verifiedPass, passPoints, minutesForPoints) and
 * the database: only steps the GPS distance confirms count, and each pass's points grow on its own
 * curve, 80 × (2^(points / 40) − 1) up to 80 points, then the same per point.
 */
final class PassLiveText {
    static final double MAX_STEPS_PER_GPS_METER = 2.5;
    static final double MAX_GPS_METERS_PER_STEP = 2;
    static final double DOUBLING_POINTS = 40;
    static final double GROWTH_STOP_POINTS = 80;
    static final double SCALE_MINUTES = 80;
    private static final double GROWTH_STOP_MINUTES = SCALE_MINUTES * (Math.pow(2, GROWTH_STOP_POINTS / DOUBLING_POINTS) - 1);
    private static final double TOP_RATE = (SCALE_MINUTES / DOUBLING_POINTS) * Math.log(2) * Math.pow(2, GROWTH_STOP_POINTS / DOUBLING_POINTS);
    private static final Locale SWEDISH = Locale.forLanguageTag("sv-SE");

    private PassLiveText() {}

    /**
     * A time in milliseconds from the app, or -1. Capacitor hands a number this big over as a Long, which
     * PluginCall.getDouble does not read (it returned null, and every pass was refused as unknown).
     */
    static long millis(Object raw) {
        if (!(raw instanceof Number)) return -1;
        double value = ((Number) raw).doubleValue();
        if (!(value > 0) || Double.isInfinite(value)) return -1;
        return (long) value;
    }

    /** Whole minutes the pass has earned so far; 0 without GPS (meters below 0). */
    static int minutes(long steps, double gpsMeters, int stepsPerMinute, int minutesPerKm) {
        if (!(gpsMeters >= 0) || Double.isInfinite(gpsMeters) || stepsPerMinute <= 0) return 0;
        long counted = Math.max(0, steps);
        long gps = (long) Math.floor(gpsMeters);
        long verifiedSteps = Math.min(counted, (long) Math.floor(gps * MAX_STEPS_PER_GPS_METER));
        long verifiedMeters = (long) Math.min(gps, counted * MAX_GPS_METERS_PER_STEP);
        long perKm = Math.max(0, minutesPerKm);
        double points = (verifiedSteps * 1000.0 + verifiedMeters * perKm * stepsPerMinute) / (stepsPerMinute * 1000.0);
        double minutes;
        if (!(points > 0)) minutes = 0;
        else if (points <= GROWTH_STOP_POINTS) minutes = SCALE_MINUTES * (Math.pow(2, points / DOUBLING_POINTS) - 1);
        else minutes = GROWTH_STOP_MINUTES + TOP_RATE * (points - GROWTH_STOP_POINTS);
        return (int) Math.floor(minutes + 1e-9);
    }

    /** Like formatPassDistance: "85 m", "850 m", "1,8 km", "2 km". */
    static String distance(double meters) {
        long whole = Double.isFinite(meters) ? Math.max(0, (long) Math.floor(meters)) : 0;
        if (whole <= 100) return whole + " m";
        if (whole < 1000) return (whole / 10) * 10 + " m";
        long tenths = whole / 100;
        return tenths % 10 == 0 ? (tenths / 10) + " km" : (tenths / 10) + "," + (tenths % 10) + " km";
    }

    /** "2 345" with a no-break space, like toLocaleString("sv-SE"). */
    static String steps(long steps) {
        return String.format(SWEDISH, "%,d", Math.max(0, steps)).replace(' ', ' ').replace(' ', ' ');
    }

    /** Title, short text and the longer text of the running pass. */
    static String[] running(int minutes, long steps, double gpsMeters, int balance) {
        String title = minutes > 0 ? "Pass pågår · +" + minutes + " min" : "Pass pågår";
        String line = steps(steps) + " steg" + (gpsMeters >= 0 ? " · " + distance(gpsMeters) : "");
        String screen = balance >= 0
            ? "Skärmtid " + balance + " min nu, ≈ " + (balance + minutes) + " min efter passet"
            : "+" + minutes + " min skärmtid i passet";
        if (!(gpsMeters >= 0)) screen = "Ingen GPS: stegen räknas som vardagssteg.";
        return new String[] { title, line, line + "\n" + screen };
    }

    /** Title and text once the pass is saved. */
    static String[] saved(int minutes, int balance) {
        String title = minutes > 0 ? "Bra jobbat! +" + minutes + " min skärmtid" : "Passet är sparat";
        String text = balance >= 0 ? "Du har " + balance + " min skärmtid." : "Passet är sparat.";
        return new String[] { title, text };
    }
}
