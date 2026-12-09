package com.gamerun.motion;

import android.content.Context;
import android.content.SharedPreferences;
import android.provider.Settings;

/**
 * The pass's first reading of the phone's step counter, which counts only since the phone started.
 * Shared by the plugin (while GameRun is open) and PassLocationService (which keeps counting when
 * GameRun is closed during a pass), so both count the same steps from the same number. It is saved per
 * pass and boot, so a reloaded pass screen continues from it.
 */
final class PassSteps {
    static final String PREFS = "gamerun.motion";
    private static String cachedId;
    private static long cachedValue;
    private static int cachedBoot;

    private PassSteps() {}

    /** Steps in this pass at a counter reading of `total`. */
    static long since(Context context, String id, long total) {
        return Math.max(0, total - baseline(context, id, total));
    }

    static synchronized long baseline(Context context, String id, long total) {
        int boot = Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
        if (id.equals(cachedId) && cachedBoot == boot && cachedValue <= total) return cachedValue;
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String saved = prefs.getString(id, null);
        if (saved != null) {
            String[] parts = saved.split(":");
            try {
                long value = Long.parseLong(parts[0]);
                int savedBoot = Integer.parseInt(parts[1]);
                if (savedBoot == boot && value <= total) return remember(id, value, boot);
            } catch (RuntimeException ignored) {
                // Unreadable: start over from this reading.
            }
        }
        prefs.edit().putString(id, total + ":" + boot).apply();
        return remember(id, total, boot);
    }

    /** The pass ended: forget its first reading. */
    static synchronized void forget(Context context, String id) {
        if (id == null) return;
        if (id.equals(cachedId)) cachedId = null;
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(id).apply();
    }

    private static long remember(String id, long value, int boot) {
        cachedId = id;
        cachedValue = value;
        cachedBoot = boot;
        return value;
    }
}
