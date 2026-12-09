package com.gamerun.screentime;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.util.Collections;
import java.util.TimeZone;

/**
 * The running unlock as a live activity on the lock screen: the time left counting down, how far it
 * has come, when the apps lock, the balance after, and "Avsluta och lås". On Android 16 it is a Live
 * Update (a progress-centric notification at the top of the lock screen and a chip with the time left
 * in the status bar); before that an ongoing notification with a countdown and a progress bar. The
 * plugin shows it when an unlock starts; GameRunBlockerService refreshes it every 30 seconds and takes
 * it away when the unlock ends, and Android removes it by itself at the end time even if nothing runs.
 */
final class UnlockLive {
    static final String CHANNEL = "gamerun.unlock.live";
    static final int NOTIFICATION_ID = 4721;
    static final String ACTION_END = "com.gamerun.screentime.END_UNLOCK";
    static final String EXTRA_SESSION = "sessionId";
    private static final String PREFS = "gamerun.unlockLive";
    private static final int NAVY = 0xFF0B1F3A;
    private static final int LIGHT_BLUE = 0xFF3B82F6;

    private static String lastKey = "";
    private static long lastPosted;

    private UnlockLive() {}

    /** An unlock started: remember when, how long and the balance after, then show it. */
    static void started(Context context, String sessionId, long startedAt, long expiresAt, int balance) {
        synchronized (UnlockLive.class) {
            lastKey = "";
        }
        prefs(context).edit()
            .putString("sessionId", sessionId)
            .putLong("startedAt", startedAt)
            .putLong("expiresAt", expiresAt)
            .putInt("balance", balance)
            .apply();
        sync(context, sessionId, expiresAt, System.currentTimeMillis());
    }

    /** Shows or refreshes the unlock that is running now, or takes it away when none is. */
    static void sync(Context context, String sessionId, long expiresAt, long now) {
        NotificationManager manager = manager(context);
        if (manager == null) return;
        if (sessionId == null || sessionId.isEmpty() || expiresAt <= now) {
            cancel(context);
            return;
        }
        SharedPreferences prefs = prefs(context);
        if (!sessionId.equals(prefs.getString("sessionId", ""))) {
            // An unlock from before this version, or after a restart: count it from now.
            prefs.edit().putString("sessionId", sessionId).putLong("startedAt", now).putLong("expiresAt", expiresAt).putInt("balance", -1).apply();
        }
        long startedAt = Math.min(prefs.getLong("startedAt", now), now);
        int balance = prefs.getInt("balance", -1);
        // The lock's checks run on every window change: post only when something shown changed, or every 25 s.
        String key = sessionId + "|" + UnlockLiveText.lines(now, expiresAt, balance, TimeZone.getDefault())[0] + "|" + balance;
        synchronized (UnlockLive.class) {
            if (key.equals(lastKey) && now - lastPosted < 25_000 && now >= lastPosted) return;
            lastKey = key;
            lastPosted = now;
        }
        manager.notify(NOTIFICATION_ID, build(context, sessionId, startedAt, expiresAt, balance, now));
    }

    static void cancel(Context context) {
        synchronized (UnlockLive.class) {
            lastKey = "";
        }
        NotificationManager manager = manager(context);
        if (manager != null) manager.cancel(NOTIFICATION_ID);
    }

    private static Notification build(Context context, String sessionId, long startedAt, long expiresAt, int balance, long now) {
        ensureChannel(context);
        String[] text = UnlockLiveText.lines(now, expiresAt, balance, TimeZone.getDefault());
        int icon = context.getResources().getIdentifier("ic_stat_gamerun", "drawable", context.getPackageName());
        Notification.Builder builder = new Notification.Builder(context, CHANNEL)
            .setSmallIcon(icon != 0 ? icon : android.R.drawable.ic_lock_idle_lock)
            .setContentTitle(text[0])
            .setContentText(text[1])
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setColor(NAVY)
            // Counts down by itself, also while nothing of GameRun runs.
            .setWhen(expiresAt)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            // Android removes it by itself when the time is up.
            .setTimeoutAfter(Math.max(1_000, expiresAt - now));
        int progress = UnlockLiveText.progress(now, startedAt, expiresAt);
        if (Build.VERSION.SDK_INT >= 36) {
            Notification.ProgressStyle style = new Notification.ProgressStyle()
                .setProgressSegments(Collections.singletonList(new Notification.ProgressStyle.Segment(1000).setColor(LIGHT_BLUE)))
                .setProgress(progress);
            builder.setStyle(style)
                .setShortCriticalText(UnlockLiveText.chip(now, expiresAt))
                .setRequestPromotedOngoing(true);
        } else {
            builder.setProgress(1000, progress, false);
        }
        PendingIntent open = openApp(context);
        if (open != null) builder.setContentIntent(open);
        Intent end = new Intent(context, UnlockEndReceiver.class).setAction(ACTION_END).putExtra(EXTRA_SESSION, sessionId);
        PendingIntent endIntent = PendingIntent.getBroadcast(context, 1, end, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        builder.addAction(new Notification.Action.Builder(null, "Avsluta och lås", endIntent).build());
        return builder.build();
    }

    private static void ensureChannel(Context context) {
        NotificationManager manager = manager(context);
        if (manager == null || manager.getNotificationChannel(CHANNEL) != null) return;
        // Default importance so it shows on the lock screen, but silent.
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Skärmtid", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("Skärmtid som pågår: tiden som är kvar och Avsluta och lås, också på låsskärmen.");
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }

    private static PendingIntent openApp(Context context) {
        Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (open == null) return null;
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 2, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static NotificationManager manager(Context context) {
        return (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
    }
}
