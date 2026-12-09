package com.gamerun.screentime;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/** The words of the running unlock on the lock screen, without Android, so they can be unit tested. */
final class UnlockLiveText {
    private UnlockLiveText() {}

    /** Whole minutes left, rounded up, as the app's countdown shows them. */
    static long minutesLeft(long now, long expiresAt) {
        long ms = Math.max(0, expiresAt - now);
        return (ms + 59_999) / 60_000;
    }

    /** "24 min", "1 h 5 min", "1 h", "under 1 min". */
    static String left(long now, long expiresAt) {
        long minutes = minutesLeft(now, expiresAt);
        if (expiresAt - now < 60_000) return "under 1 min";
        if (minutes < 60) return minutes + " min";
        return minutes % 60 == 0 ? (minutes / 60) + " h" : (minutes / 60) + " h " + (minutes % 60) + " min";
    }

    /** At most 7 characters for the status bar chip: "24 min", "1h 5m", "<1 min". */
    static String chip(long now, long expiresAt) {
        long minutes = minutesLeft(now, expiresAt);
        if (expiresAt - now < 60_000) return "<1 min";
        if (minutes < 60) return minutes + " min";
        return (minutes / 60) + "h " + (minutes % 60) + "m";
    }

    static String clock(long ms, TimeZone zone) {
        SimpleDateFormat format = new SimpleDateFormat("HH:mm", Locale.forLanguageTag("sv-SE"));
        format.setTimeZone(zone);
        return format.format(new Date(ms));
    }

    /** Title and text: "Skärmtid kvar: 24 min", "Apparna är öppna till 18:45 · 30 min kvar i saldot". */
    static String[] lines(long now, long expiresAt, int balance, TimeZone zone) {
        String title = "Skärmtid kvar: " + left(now, expiresAt);
        String text = "Apparna är öppna till " + clock(expiresAt, zone);
        if (balance >= 0) text += " · " + balance + " min kvar i saldot";
        return new String[] { title, text };
    }

    /** How far the unlock has come, 0–1000, for the progress bar. */
    static int progress(long now, long startedAt, long expiresAt) {
        long total = expiresAt - startedAt;
        if (total <= 0) return 1000;
        long done = Math.min(total, Math.max(0, now - startedAt));
        return (int) (done * 1000 / total);
    }
}
