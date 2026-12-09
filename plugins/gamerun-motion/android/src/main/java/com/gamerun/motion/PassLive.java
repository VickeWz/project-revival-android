package com.gamerun.motion;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;

/**
 * The running pass on the lock screen and in the notification shade: time (a chronometer), minutes
 * earned in the pass, steps, distance and the balance, with "Avsluta pass". It is the notification of
 * PassLocationService while the GPS runs, and an ordinary ongoing notification without GPS. The phone
 * counts the minutes itself (PassLiveText) from the step counter and the GPS, so it keeps up with the
 * screen off; the app only adds the steps to leave out and its own step count.
 */
final class PassLive {
    static final String CHANNEL = "gamerun.pass.live";
    static final int NOTIFICATION_ID = 4711;
    static final int SAVED_ID = 4712;
    /** The launch intent's extra for "Avsluta pass": the pass to end. */
    static final String EXTRA_END = "com.gamerun.motion.END_PASS";
    private static final long MIN_INTERVAL_MS = 4000;
    private static final long SAVED_SHOWN_MS = 15 * 60 * 1000L;

    private static String sessionId;
    private static long startedAt;
    private static int balance = -1;
    private static int stepsPerMinute = 200;
    private static int minutesPerKm = 0;
    private static long sensorSteps;
    private static long appSteps;
    private static long fastSteps;
    /** The last GPS distance, kept after the GPS stops while the pass is being saved; -1 without GPS. */
    private static double lastMeters = -1;
    private static String lastText = "";
    private static long lastPosted;

    private PassLive() {}

    static synchronized void start(Context context, String id, long started, int startBalance, int spm, int mpk) {
        // The pass screen opened again for the pass already shown (GameRun was closed): keep its numbers.
        if (id.equals(sessionId)) {
            if (startBalance >= 0) balance = startBalance;
            stepsPerMinute = Math.max(1, spm);
            minutesPerKm = Math.max(0, mpk);
            post(context, true);
            return;
        }
        sessionId = id;
        startedAt = started;
        balance = startBalance;
        stepsPerMinute = Math.max(1, spm);
        minutesPerKm = Math.max(0, mpk);
        sensorSteps = 0;
        appSteps = 0;
        fastSteps = 0;
        lastMeters = -1;
        lastText = "";
        lastPosted = 0;
        NotificationManager manager = manager(context);
        if (manager != null) manager.cancel(SAVED_ID);
        post(context, true);
    }

    static synchronized boolean active() {
        return sessionId != null;
    }

    static synchronized boolean active(String id) {
        return id != null && id.equals(sessionId);
    }

    /** Live steps from the plugin's step counter. */
    static void sensorSteps(Context context, String id, long steps) {
        synchronized (PassLive.class) {
            if (!active(id)) return;
            sensorSteps = Math.max(sensorSteps, steps);
        }
        post(context, false);
    }

    /**
     * The app's own count (Health Connect when the sensor has none), the steps taken too fast, and the
     * balance once it is read. A value below 0 keeps the one we have.
     */
    static void fromApp(Context context, String id, long steps, long fast, int newBalance) {
        synchronized (PassLive.class) {
            if (!active(id)) return;
            if (steps >= 0) appSteps = steps;
            if (fast >= 0) fastSteps = fast;
            if (newBalance >= 0) balance = newBalance;
        }
        post(context, false);
    }

    /** A new GPS fix (PassLocationService). */
    static void moved(Context context) {
        post(context, false);
    }

    /** The pass is saved: show the result for 15 minutes. */
    static synchronized void saved(Context context, String id, int minutes, int newBalance) {
        if (!active(id)) return;
        sessionId = null;
        NotificationManager manager = manager(context);
        if (manager == null) return;
        manager.cancel(NOTIFICATION_ID);
        String[] text = PassLiveText.saved(minutes, newBalance);
        Notification.Builder builder = builder(context)
            .setContentTitle(text[0])
            .setContentText(text[1])
            .setAutoCancel(true)
            .setTimeoutAfter(SAVED_SHOWN_MS);
        PendingIntent open = openApp(context, null, 1);
        if (open != null) builder.setContentIntent(open);
        manager.notify(SAVED_ID, builder.build());
    }

    /** The pass was left without saving (or the app went away): nothing stays on the lock screen. */
    static synchronized void cancel(Context context, String id) {
        if (id != null && !active(id)) return;
        sessionId = null;
        NotificationManager manager = manager(context);
        if (manager != null) manager.cancel(NOTIFICATION_ID);
    }

    /** The notification as it should look now, for PassLocationService.startForeground. */
    static synchronized Notification current(Context context) {
        return build(context);
    }

    private static void post(Context context, boolean force) {
        synchronized (PassLive.class) {
            if (sessionId == null) return;
            long now = SystemClock.elapsedRealtime();
            Notification notification = build(context);
            CharSequence text = notification.extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
            String key = String.valueOf(notification.extras.getCharSequence(Notification.EXTRA_TITLE)) + "|" + text;
            if (!force && (key.equals(lastText) || now - lastPosted < MIN_INTERVAL_MS)) return;
            lastText = key;
            lastPosted = now;
            NotificationManager manager = manager(context);
            if (manager != null) manager.notify(NOTIFICATION_ID, notification);
        }
    }

    private static Notification build(Context context) {
        long steps = Math.max(sensorSteps, appSteps);
        long counted = Math.max(0, steps - Math.min(steps, fastSteps));
        double meters = PassGps.meters(sessionId);
        if (meters >= 0) lastMeters = meters;
        else meters = lastMeters;
        int minutes = PassLiveText.minutes(counted, meters, stepsPerMinute, minutesPerKm);
        String[] text = PassLiveText.running(minutes, steps, meters, balance);
        Notification.Builder builder = builder(context)
            .setContentTitle(text[0])
            .setContentText(text[1])
            .setStyle(new Notification.BigTextStyle().bigText(text[2]))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setWhen(startedAt > 0 ? startedAt : System.currentTimeMillis())
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setCategory(Notification.CATEGORY_PROGRESS);
        // Android 16 shows a "Live update" at the top of the lock screen and as a chip in the status bar.
        if (android.os.Build.VERSION.SDK_INT >= 36) {
            builder.setRequestPromotedOngoing(true).setShortCriticalText(minutes > 0 ? "+" + minutes + " min" : "Pass");
        }
        PendingIntent open = openApp(context, null, 2);
        if (open != null) builder.setContentIntent(open);
        PendingIntent end = openApp(context, sessionId, 3);
        if (end != null) {
            builder.addAction(new Notification.Action.Builder(null, "Avsluta pass", end).build());
        }
        return builder.build();
    }

    private static Notification.Builder builder(Context context) {
        NotificationManager manager = manager(context);
        if (manager != null && manager.getNotificationChannel(CHANNEL) == null) {
            // Default importance so it shows on the lock screen, but silent.
            NotificationChannel channel = new NotificationChannel(CHANNEL, "Pass", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("Ett pass som pågår: tid, intjänade minuter och Avsluta pass, också på låsskärmen.");
            channel.setSound(null, null);
            channel.enableVibration(false);
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            manager.createNotificationChannel(channel);
            // The old channel from before the lock screen pass.
            manager.deleteNotificationChannel("gamerun.pass");
        }
        int icon = context.getResources().getIdentifier("ic_stat_gamerun", "drawable", context.getPackageName());
        return new Notification.Builder(context, CHANNEL)
            .setSmallIcon(icon != 0 ? icon : android.R.drawable.ic_menu_mylocation)
            .setVisibility(Notification.VISIBILITY_PUBLIC);
    }

    /** Opens GameRun; with an id it also asks the pass screen to end that pass. */
    private static PendingIntent openApp(Context context, String endId, int request) {
        Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (open == null) return null;
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (endId != null) open.putExtra(EXTRA_END, endId);
        return PendingIntent.getActivity(context, request, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static NotificationManager manager(Context context) {
        return (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
    }
}
