package com.gamerun.screentime;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.os.Build;
import android.os.Process;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/**
 * Today's foreground time per app from Android's usage statistics ("Användningsåtkomst").
 * Used for app limits; the totals count from midnight, like Skärmtid on iPhone.
 */
final class UsageTracker {
    private static final int ACTIVITY_RESUMED = 1;
    private static final int ACTIVITY_PAUSED = 2;
    private static final int SCREEN_NON_INTERACTIVE = 16;
    private static final int DEVICE_SHUTDOWN = 26;

    private static Map<String, Long> cache = new HashMap<>();
    private static long cacheAt;
    private static long cacheDay;

    private UsageTracker() {}

    static boolean hasAccess(Context context) {
        AppOpsManager ops = (AppOpsManager) context.getSystemService(Context.APP_OPS_SERVICE);
        if (ops == null) return false;
        int mode = Build.VERSION.SDK_INT >= 29
            ? ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName())
            : ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName());
        if (mode == AppOpsManager.MODE_DEFAULT) {
            return context.checkCallingOrSelfPermission("android.permission.PACKAGE_USAGE_STATS") == android.content.pm.PackageManager.PERMISSION_GRANTED;
        }
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    /** Foreground time today (ms) for all of `packages` together, at most `maxAgeMs` old. */
    static synchronized long usedToday(Context context, Set<String> packages, long now, long maxAgeMs) {
        long day = LockRules.startOfDay(now);
        if (day != cacheDay || now - cacheAt > maxAgeMs || now < cacheAt) {
            cache = load(context, day, now);
            cacheAt = now;
            cacheDay = day;
        }
        long total = 0;
        for (String pkg : packages) {
            Long used = cache.get(pkg);
            if (used != null) total += used;
        }
        return total;
    }

    private static Map<String, Long> load(Context context, long start, long now) {
        Map<String, Long> totals = new HashMap<>();
        if (!hasAccess(context)) return totals;
        UsageStatsManager manager = (UsageStatsManager) context.getSystemService(Context.USAGE_STATS_SERVICE);
        if (manager == null) return totals;
        UsageEvents events = manager.queryEvents(start, now);
        if (events == null) return totals;
        Map<String, Long> open = new HashMap<>();
        UsageEvents.Event event = new UsageEvents.Event();
        while (events.hasNextEvent()) {
            events.getNextEvent(event);
            String pkg = event.getPackageName();
            long at = event.getTimeStamp();
            switch (event.getEventType()) {
                case ACTIVITY_RESUMED:
                    if (!open.containsKey(pkg)) open.put(pkg, at);
                    break;
                case ACTIVITY_PAUSED: {
                    Long from = open.remove(pkg);
                    if (from != null) add(totals, pkg, at - from);
                    break;
                }
                case SCREEN_NON_INTERACTIVE:
                case DEVICE_SHUTDOWN:
                    for (Map.Entry<String, Long> entry : open.entrySet()) add(totals, entry.getKey(), at - entry.getValue());
                    open.clear();
                    break;
                default:
                    break;
            }
        }
        for (Map.Entry<String, Long> entry : open.entrySet()) add(totals, entry.getKey(), now - entry.getValue());
        return totals;
    }

    private static void add(Map<String, Long> totals, String pkg, long ms) {
        if (ms <= 0) return;
        Long current = totals.get(pkg);
        totals.put(pkg, (current == null ? 0 : current) + ms);
    }
}
