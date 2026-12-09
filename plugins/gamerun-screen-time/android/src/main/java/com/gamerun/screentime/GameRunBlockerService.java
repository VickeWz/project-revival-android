package com.gamerun.screentime;

import android.accessibilityservice.AccessibilityService;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.telecom.TelecomManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.Toast;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Enforces the lock on Android (what ManagedSettings shields do on iPhone). It only reads which
 * app is in front, never screen content. When a locked app opens, GameRun is brought to the front
 * instead, so the child can unlock with earned time. Runs whenever it is turned on under
 * Settings → Accessibility, also when GameRun itself is closed.
 */
public class GameRunBlockerService extends AccessibilityService {
    private static final long FALLBACK_CHECK_MS = 60_000;
    private static final long USAGE_MAX_AGE_MS = 10_000;
    private static final int PROTECTED = 100;
    private static volatile GameRunBlockerService running;

    /** System screens that always stay open: the system itself, calls and permission dialogs. */
    private static final Set<String> SYSTEM_APPS = new HashSet<>(Arrays.asList(
        "android",
        "com.android.systemui",
        "com.android.phone",
        "com.android.server.telecom",
        "com.android.emergency",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller",
        "com.google.android.apps.healthdata",
        "com.android.healthconnect.controller",
        "com.google.android.healthconnect.controller"
    ));
    /*
     * Settings is an ordinary app for the lock (locked in skärmfri tid unless unlocked, open outside it, and
     * a parent can put it in "Alltid öppna" or "Aldrig öppna"); it is only kept off the list of home screens.
     * The screens that would turn the lock off or remove GameRun (LockRules.isProtectedScreen) stay locked
     * at every hour unless GameRun opened Settings itself, behind the parent code.
     */

    private static final long LIVE_REFRESH_MS = 30_000;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable recheck = this::evaluate;
    private final Map<String, Boolean> activityCache = new HashMap<>();
    private ScreenTimeState state;
    private String foreground;
    private String foregroundClass = "";
    /** The window's title (or a dialog's text) as Android sends it with the event; never screen content. */
    private String foregroundTitle = "";
    private String appLabel;
    private String lockLabel;
    private Set<String> exempt;
    private long exemptAt;
    private String lastSent;
    private long lastSentAt;
    /** Whether the lock applied (skärmfri tid) at the last check; null before the first one, so starting up says nothing. */
    private Boolean lockOn;
    private BroadcastReceiver screenReceiver;

    static boolean isRunning() {
        return running != null;
    }

    /** Whether the service is switched on under Settings → Accessibility. */
    static boolean isEnabled(Context context) {
        String enabled = Settings.Secure.getString(context.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (enabled == null || enabled.isEmpty()) return false;
        ComponentName me = new ComponentName(context, GameRunBlockerService.class);
        for (String item : enabled.split(":")) {
            if (me.equals(ComponentName.unflattenFromString(item))) return true;
        }
        return false;
    }

    /** Re-checks the app in front after the plugin changed the rules. Safe from any thread. */
    static void refresh() {
        GameRunBlockerService service = running;
        if (service != null) service.handler.post(service::evaluate);
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        state = new ScreenTimeState(this);
        running = this;
        screenReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                evaluate();
            }
        };
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(screenReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(screenReceiver, filter);
        }
        evaluate();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        CharSequence pkg = event.getPackageName();
        CharSequence cls = event.getClassName();
        if (pkg == null || cls == null) return;
        String name = pkg.toString();
        String className = cls.toString();
        String title = windowText(event);
        // Only activities change which app is in front: dialogs, keyboards and toasts do not. A dialog or
        // page inside Settings that would turn the lock off counts too, since it opens no new activity.
        boolean activity = isActivity(name, className);
        if (!activity && !LockRules.isProtectedScreen(name, className, title, appLabel(), lockLabel())) return;
        foreground = name;
        foregroundClass = className;
        foregroundTitle = title;
        evaluate();
    }

    /** The text Android sends with a window change: the window's title, or a dialog's title and message. */
    private static String windowText(AccessibilityEvent event) {
        StringBuilder text = new StringBuilder();
        for (CharSequence part : event.getText()) {
            if (part == null || part.length() == 0) continue;
            if (text.length() > 0) text.append(' ');
            text.append(part);
        }
        if (text.length() == 0 && event.getContentDescription() != null) text.append(event.getContentDescription());
        return text.toString();
    }

    @Override
    public void onInterrupt() {}

    @Override
    public boolean onUnbind(Intent intent) {
        stop();
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        stop();
        super.onDestroy();
    }

    private void stop() {
        if (running == this) running = null;
        handler.removeCallbacksAndMessages(null);
        if (screenReceiver != null) {
            try {
                unregisterReceiver(screenReceiver);
            } catch (IllegalArgumentException ignored) {
                // Already unregistered.
            }
            screenReceiver = null;
        }
    }

    private void evaluate() {
        if (state == null) return;
        handler.removeCallbacks(recheck);
        final long now = System.currentTimeMillis();
        LockRules.Snapshot rules = state.snapshot();
        LockRules.Usage usage = packages -> UsageTracker.usedToday(this, packages, System.currentTimeMillis(), USAGE_MAX_AGE_MS);
        String pkg = foreground;
        long next = LockRules.nextChange(rules, now, FALLBACK_CHECK_MS);
        boolean sent = false;
        if (pkg != null && !isExempt(pkg, now)) {
            // A screen GameRun opened itself (Settings behind the parent code, or a step that turns the lock on)
            // stays open; the screens that turn the lock off or remove GameRun only for a parent.
            boolean protectedScreen = LockRules.isProtectedScreen(pkg, foregroundClass, foregroundTitle, appLabel(), lockLabel());
            LockRules.Verdict verdict = LockRules.passOpens(state.pass(pkg, now), foregroundClass, protectedScreen) ? LockRules.Verdict.ALLOW
                : protectedScreen ? new LockRules.Verdict(PROTECTED, 0)
                : LockRules.decide(rules, pkg, now, usage);
            if (verdict.kind != LockRules.Verdict.OPEN) {
                sendToGameRun(pkg, verdict);
                sent = true;
            } else {
                long left = LockRules.limitTimeLeft(rules, pkg, usage);
                if (left > 0) next = Math.min(next, now + Math.max(5_000, left));
            }
        }
        announceLockTime(rules, now, sent);
        // The unlock on the lock screen: refreshed every 30 seconds while it runs, gone when it ends.
        UnlockLive.sync(this, state.sessionId(), state.expiresAt(), now);
        if (state.unlocked(now)) next = Math.min(next, now + LIVE_REFRESH_MS);
        handler.postDelayed(recheck, Math.max(1_000, next - now));
    }

    /**
     * Tells the child when skärmfri tid starts or ends (a parent turned it on or off, or its time came):
     * the apps lock and open with earned time, or every app is open again. Also on the home screen. Not
     * when a locked app was just sent away (it has its own message) or GameRun is in front (Hem shows it).
     */
    private void announceLockTime(LockRules.Snapshot rules, long now, boolean sent) {
        boolean on = LockRules.lockActive(rules, now);
        Boolean before = lockOn;
        lockOn = on;
        if (before == null || before == on || sent || getPackageName().equals(foreground)) return;
        Long end = rules.lockTimes == null ? null : LockRules.downtimeEnd(rules.lockTimes, now);
        String text = !on
            ? "Skärmfri tid är slut. Alla appar är öppna."
            : "Skärmfri tid har börjat" + (end == null ? "" : " och pågår till " + clock(end))
                + ". Lås upp appar med din skärmtid i GameRun.";
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private static String clock(long ms) {
        return new SimpleDateFormat("HH:mm", new Locale("sv", "SE")).format(new Date(ms));
    }

    private boolean isExempt(String pkg, long now) {
        if (pkg.equals(getPackageName())) return true;
        if (exempt == null || now - exemptAt > 5 * 60_000 || now < exemptAt) {
            exempt = systemApps();
            exemptAt = now;
        }
        return exempt.contains(pkg);
    }

    /** GameRun's name, as Settings titles its app page on some phones. */
    private String appLabel() {
        if (appLabel == null) appLabel = label(getPackageName());
        return appLabel;
    }

    /** The lock's name under Settings → Accessibility, as this phone shows it. */
    private String lockLabel() {
        if (lockLabel == null) {
            CharSequence name = null;
            try {
                if (getServiceInfo() != null && getServiceInfo().getResolveInfo() != null) {
                    name = getServiceInfo().getResolveInfo().loadLabel(getPackageManager());
                }
            } catch (RuntimeException ignored) {
                // The default name below.
            }
            lockLabel = name == null || name.length() == 0 ? LockRules.LOCK_LABEL : name.toString();
        }
        return lockLabel;
    }

    /** Home screens, the default phone app and keyboards, plus the fixed system list. */
    private Set<String> systemApps() {
        Set<String> apps = new HashSet<>(SYSTEM_APPS);
        PackageManager pm = getPackageManager();
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        for (ResolveInfo info : pm.queryIntentActivities(home, 0)) {
            if (info.activityInfo != null && !LockRules.SETTINGS_APPS.contains(info.activityInfo.packageName)) apps.add(info.activityInfo.packageName);
        }
        TelecomManager telecom = (TelecomManager) getSystemService(Context.TELECOM_SERVICE);
        if (telecom != null && telecom.getDefaultDialerPackage() != null) apps.add(telecom.getDefaultDialerPackage());
        InputMethodManager keyboards = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        if (keyboards != null) {
            for (InputMethodInfo info : keyboards.getEnabledInputMethodList()) apps.add(info.getPackageName());
        }
        return apps;
    }

    private boolean isActivity(String pkg, String cls) {
        String key = pkg + "/" + cls;
        Boolean cached = activityCache.get(key);
        if (cached != null) return cached;
        boolean result;
        try {
            getPackageManager().getActivityInfo(new ComponentName(pkg, cls), 0);
            result = true;
        } catch (PackageManager.NameNotFoundException e) {
            result = false;
        }
        if (activityCache.size() > 500) activityCache.clear();
        activityCache.put(key, result);
        return result;
    }

    /** Brings GameRun to the front over the locked app; falls back to the home screen. */
    private void sendToGameRun(final String pkg, LockRules.Verdict verdict) {
        long now = System.currentTimeMillis();
        if (pkg.equals(lastSent) && now - lastSentAt < 1_500) return;
        lastSent = pkg;
        lastSentAt = now;
        String app = label(pkg);
        // GameRun's lock screen reads this to say which app was locked and why.
        state.rememberBlocked(app, reason(verdict), now);
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        boolean started = false;
        if (launch != null) {
            // NO_USER_ACTION keeps video apps from switching to picture-in-picture.
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
            launch.putExtra("gamerun.blockedPackage", pkg);
            try {
                startActivity(launch);
                started = true;
            } catch (RuntimeException ignored) {
                // Some phones refuse background starts; the home screen below still locks the app.
            }
        }
        if (!started) performGlobalAction(GLOBAL_ACTION_HOME);
        handler.postDelayed(() -> {
            if (pkg.equals(foreground)) performGlobalAction(GLOBAL_ACTION_HOME);
        }, 700);
        Toast.makeText(this, message(pkg, app, verdict), Toast.LENGTH_LONG).show();
    }

    private static String reason(LockRules.Verdict verdict) {
        switch (verdict.kind) {
            case LockRules.Verdict.DOWNTIME:
                return "downtime";
            case LockRules.Verdict.LIMIT:
                return "limit";
            case LockRules.Verdict.BLOCKED:
                return "blocked";
            case PROTECTED:
                return "settings";
            default:
                return "locked";
        }
    }

    private String message(String pkg, String app, LockRules.Verdict verdict) {
        switch (verdict.kind) {
            case LockRules.Verdict.DOWNTIME:
                return "Skärmfri tid till " + clock(verdict.until) + ".";
            case LockRules.Verdict.LIMIT:
                return "Dagens appgräns för " + app + " är slut.";
            case LockRules.Verdict.BLOCKED:
                return app + " är spärrad av en förälder.";
            case PROTECTED:
                return LockRules.INSTALLER_APPS.contains(pkg)
                    ? "Att avinstallera appar är spärrat. En förälder kan öppna telefonens inställningar i GameRun."
                    : "Bara en förälder kan stänga av skärmtidslåset eller ta bort GameRun. En förälder kan öppna telefonens inställningar i GameRun.";
            default:
                return app + " är låst. Lås upp med tid du har tjänat i GameRun.";
        }
    }

    private String label(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
            return String.valueOf(pm.getApplicationLabel(info));
        } catch (PackageManager.NameNotFoundException e) {
            return "Appen";
        }
    }
}
