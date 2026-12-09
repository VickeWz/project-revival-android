package com.gamerun.screentime;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.admin.DevicePolicyManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The Android side of GameRun's screen time lock, with the same methods and answers as the
 * iPhone plugin (GameRunScreenTimePlugin.swift). Enforcement lives in GameRunBlockerService.
 */
@CapacitorPlugin(name = "GameRunScreenTime")
public class GameRunScreenTimePlugin extends Plugin {
    private static final long SETTINGS_PASS_MS = 10 * 60_000;
    private static final long USAGE_MAX_AGE_MS = 10_000;

    private ScreenTimeState state;
    private PluginCall waitingForSettings;
    private boolean pickerOpen;

    private interface Save {
        void apply(Set<String> chosen);
    }

    @Override
    public void load() {
        state = new ScreenTimeState(getContext());
        instance = this;
    }

    private boolean serviceOn() {
        return GameRunBlockerService.isEnabled(getContext());
    }

    private boolean usageOn() {
        return UsageTracker.hasAccess(getContext());
    }

    /** Both switches a parent turns on: Accessibility (the lock) and Usage access (app limits). */
    private boolean authorized() {
        return serviceOn() && usageOn();
    }

    /** The last step: GameRun cannot be uninstalled without a parent (GameRunAdminReceiver). */
    private boolean uninstallProtected() {
        return GameRunAdminReceiver.isActive(getContext());
    }

    private JSObject payload() {
        long now = System.currentTimeMillis();
        LockRules.Snapshot rules = state.snapshot();
        Long downtimeEnd = LockRules.downtimeEnd(rules.downtimes, now);
        Long nextDowntime = LockRules.nextDowntimeStart(rules.downtimes, now);
        Map<String, Set<String>> selections = rules.limitApps;
        JSArray limits = new JSArray();
        for (LockRules.Limit limit : rules.limits) {
            Set<String> apps = selections.get(limit.id);
            int count = apps == null ? 0 : apps.size();
            long used = count > 0 ? UsageTracker.usedToday(getContext(), apps, now, USAGE_MAX_AGE_MS) : 0;
            JSObject item = new JSObject();
            item.put("id", limit.id);
            item.put("minutes", limit.minutes);
            item.put("selectionCount", count);
            item.put("reached", count > 0 && used >= limit.minutes * 60_000L);
            // Whole minutes used today, for Hem ("12 av 30 min").
            item.put("usedMinutes", (int) (used / 60_000L));
            limits.put(item);
        }
        boolean service = serviceOn();
        boolean usage = usageOn();
        JSObject p = new JSObject();
        p.put("platform", "android");
        p.put("authorized", service && usage);
        p.put("accessibilityEnabled", service);
        p.put("usageAccess", usage);
        p.put("uninstallProtected", uninstallProtected());
        p.put("selectionCount", rules.blocked.size());
        p.put("blockedCount", rules.blocked.size());
        p.put("lockMode", rules.mode);
        // GameRun counts as allowed: it is never locked on Android.
        p.put("allowedCount", rules.allowed.size() + 1);
        p.put("needsAllowedApps", false);
        p.put("downtimeActive", downtimeEnd != null);
        p.put("downtimeEndsAt", downtimeEnd == null ? 0 : downtimeEnd);
        p.put("nextDowntimeAt", nextDowntime == null ? 0 : nextDowntime);
        p.put("limits", limits);
        p.put("downtimeJson", state.downtimeJson());
        // Skärmfri tid: whether the lock applies now, when the current period ends and the next starts (ms, 0 none).
        Long lockEnd = rules.lockTimes == null ? null : LockRules.downtimeEnd(rules.lockTimes, now);
        Long nextLock = rules.lockTimes == null ? null : LockRules.nextDowntimeStart(rules.lockTimes, now);
        p.put("lockActive", LockRules.lockActive(rules, now));
        p.put("lockEndsAt", lockEnd == null ? 0 : lockEnd);
        p.put("nextLockAt", nextLock == null ? 0 : nextLock);
        p.put("lockTimesJson", state.lockTimesJson());
        p.put("appRulesJson", state.appRulesJson());
        p.put("limitsJson", state.limitsJson());
        p.put("deviceId", state.deviceId());
        p.put("expiresAt", rules.expiresAt);
        p.put("sessionId", state.sessionId());
        p.put("endedSessionId", state.endedSessionId());
        p.put("configured", true);
        // The app the lock last sent the child away from, for GameRun's lock screen.
        p.put("blockedApp", state.blockedApp());
        p.put("blockedReason", state.blockedReason());
        p.put("blockedAt", state.blockedAt());
        return p;
    }

    private boolean approved(PluginCall call) {
        if (!authorized()) {
            call.reject("Godkänn skärmtid med förälder först.");
            return false;
        }
        return true;
    }

    /** Lock settings may only change between unlock windows, never while apps are open. */
    private boolean canChangeLock(PluginCall call) {
        if (!authorized() || state.unlocked(System.currentTimeMillis())) {
            call.reject("Appval kräver godkännande och ett avslutat tidsfönster.");
            return false;
        }
        return true;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(payload());
    }

    // MARK: - Turning the lock on

    /**
     * Opens the next switch a parent has to turn on (Accessibility, then Usage access, then GameRun's
     * uninstall protection) after explaining why. Resolves when the child returns to GameRun.
     */
    @PluginMethod
    public void authorize(final PluginCall call) {
        final boolean service = serviceOn();
        final boolean usage = usageOn();
        if (service && usage && uninstallProtected()) {
            call.resolve(payload());
            return;
        }
        final Activity activity = getActivity();
        if (activity == null || waitingForSettings != null) {
            call.reject("Inställningar är redan öppna.");
            return;
        }
        final String title;
        final String message;
        final String button;
        final Intent intent;
        // The child can start these steps without the parent code, so only step 1 (the lock is still off)
        // opens all of Settings; steps 2 and 3 leave the screens that turn the lock off locked.
        final int pass;
        if (!service) {
            pass = LockRules.PASS_PARENT;
            title = "Steg 1 av 3: Tillgänglighet";
            message = "Slå på \"GameRun skärmtidslås\" under Tillgänglighet (ibland under Installerade appar eller Hämtade appar). "
                + "GameRun ser bara vilken app som är öppen, aldrig vad som står på skärmen, och låser appar när det inte finns tid kvar. "
                + "Gör det tillsammans med en förälder.";
            button = "Öppna Inställningar";
            intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
        } else if (!usage) {
            pass = LockRules.PASS_SETUP;
            title = "Steg 2 av 3: Användningsåtkomst";
            message = "Slå på GameRun under Användningsåtkomst. Det behövs för att räkna hur länge appar med appgräns har använts i dag.";
            button = "Öppna Inställningar";
            intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            // Opens GameRun's own switch where the phone supports it.
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            if (intent.resolveActivity(getContext().getPackageManager()) == null) intent.setData(null);
        } else {
            pass = LockRules.PASS_ADMIN;
            title = "Steg 3 av 3: Skydda GameRun";
            message = "Tryck på Aktivera på nästa sida. Då kan GameRun inte tas bort från telefonen utan en förälder. "
                + "GameRun får inga andra rättigheter.";
            button = "Fortsätt";
            intent = new Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN);
            intent.putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, GameRunAdminReceiver.component(getContext()));
            intent.putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                "GameRun kan då inte tas bort utan en förälder. En förälder stänger av skyddet via telefonens inställningar i GameRun.");
        }
        activity.runOnUiThread(() -> new AlertDialog.Builder(activity, AppPicker.dialogTheme(activity))
            .setTitle(title)
            .setMessage(message)
            .setCancelable(false)
            .setNegativeButton("Avbryt", (dialog, which) -> execute(() -> call.resolve(payload())))
            .setPositiveButton(button, (dialog, which) -> openSettings(call, intent, pass, false))
            .show());
    }

    /**
     * Opens Android's Settings for a parent (after the parent code in GameRun). The screens that turn the
     * lock off or remove GameRun are otherwise locked; for 10 minutes the parent can also uninstall apps.
     */
    @PluginMethod
    public void openSettings(PluginCall call) {
        if (getActivity() == null || waitingForSettings != null) {
            call.reject("Inställningar är redan öppna.");
            return;
        }
        openSettings(call, new Intent(Settings.ACTION_SETTINGS), LockRules.PASS_PARENT, true);
    }

    /**
     * Opens a Settings screen with a 10-minute pass past the lock (LockRules.PASS_*), ended when GameRun is
     * back in front. `withUninstall`: the parent may also uninstall apps (Settings behind the parent code).
     */
    private void openSettings(final PluginCall call, final Intent intent, int pass, boolean withUninstall) {
        final Activity activity = getActivity();
        Set<String> packages = new HashSet<>(LockRules.SETTINGS_APPS);
        if (withUninstall) packages.addAll(LockRules.INSTALLER_APPS);
        List<ResolveInfo> handlers = getContext().getPackageManager().queryIntentActivities(intent, 0);
        for (ResolveInfo info : handlers) {
            if (info.activityInfo != null) packages.add(info.activityInfo.packageName);
        }
        state.allowTemporarily(packages, System.currentTimeMillis() + SETTINGS_PASS_MS, pass);
        waitingForSettings = call;
        activity.runOnUiThread(() -> {
            try {
                activity.startActivity(intent);
            } catch (ActivityNotFoundException | SecurityException e) {
                waitingForSettings = null;
                state.endTemporaryAccess();
                call.reject("Inställningar kunde inte öppnas.");
            }
        });
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        // Back in GameRun: Settings lock again, and the waiting call gets the new state.
        if (state != null) state.endTemporaryAccess();
        final PluginCall call = waitingForSettings;
        waitingForSettings = null;
        if (call != null) execute(() -> call.resolve(payload()));
        GameRunBlockerService.refresh();
    }

    // MARK: - App choices and lock mode

    @PluginMethod
    public void selectApps(PluginCall call) {
        pick(call, "Appar som spärras", "Används i läget Valda appar.", state.blocked(), chosen -> state.saveBlocked(chosen));
    }

    @PluginMethod
    public void selectAllowedApps(PluginCall call) {
        pick(call, "Alltid tillåtna",
            "GameRun, hemskärmen, telefonsamtal och tangentbordet fungerar alltid. Välj vilka appar som också alltid ska fungera, till exempel Meddelanden.",
            state.allowed(), chosen -> state.saveAllowed(chosen));
    }

    @PluginMethod
    public void selectLimitApps(PluginCall call) {
        final String id = call.getString("limitId");
        if (id == null || id.isEmpty() || id.length() > 64) {
            call.reject("Okänd appgräns.");
            return;
        }
        String name = call.getString("name", "Appgräns");
        Set<String> initial = state.limitSelections().get(id);
        pick(call, name, "Välj de appar som gränsen ska gälla. All användning i dag räknas, från midnatt.",
            initial == null ? new HashSet<String>() : initial, chosen -> state.saveLimitSelection(id, chosen));
    }

    /**
     * The apps on the phone (name and package), so a parent can pick apps for app limits in the
     * parent app. Only home-screen apps, no usage; their icons come from appIcons.
     */
    @PluginMethod
    public void installedApps(PluginCall call) {
        execute(() -> {
            JSArray apps = new JSArray();
            for (String[] app : AppPicker.names(getContext())) {
                JSObject item = new JSObject();
                item.put("id", app[0]);
                item.put("name", app[1]);
                apps.put(item);
            }
            JSObject result = new JSObject();
            result.put("apps", apps);
            call.resolve(result);
        });
    }

    /**
     * The home-screen apps' icons as small data URLs ({ icons: [{ id, icon }] }), shared with linked
     * parents so the parent app shows each app's real icon. Nothing else about the apps.
     */
    @PluginMethod
    public void appIcons(PluginCall call) {
        execute(() -> {
            JSArray icons = new JSArray();
            for (java.util.Map.Entry<String, String> entry : AppIcons.all(getContext()).entrySet()) {
                JSObject item = new JSObject();
                item.put("id", entry.getKey());
                item.put("icon", entry.getValue());
                icons.put(item);
            }
            JSObject result = new JSObject();
            result.put("icons", icons);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void setLockMode(PluginCall call) {
        if (!canChangeLock(call)) return;
        String mode = call.getString("mode");
        if (!LockRules.MODE_ALL.equals(mode) && !LockRules.MODE_SELECTED.equals(mode)) {
            call.reject("Okänt låsläge.");
            return;
        }
        state.setLockMode(mode);
        GameRunBlockerService.refresh();
        call.resolve(payload());
    }

    private void pick(final PluginCall call, String title, String note, Set<String> initial, final Save save) {
        if (!canChangeLock(call)) return;
        Activity activity = getActivity();
        if (activity == null || pickerOpen) {
            call.reject("Appväljaren är redan öppen.");
            return;
        }
        pickerOpen = true;
        AppPicker.show(activity, title, note, initial, chosen -> execute(() -> {
            pickerOpen = false;
            if (chosen != null) {
                save.apply(chosen);
                GameRunBlockerService.refresh();
            }
            call.resolve(payload());
        }));
    }

    // MARK: - Skärmfri tid (downtime)

    /**
     * Replaces all downtime rules (a lock without unlocking). options.json = [{ weekdays: [1–7], start, end }].
     * GameRun now always sends [] here: skärmfri tid uses setLockTimes. Needs only the lock service.
     */
    @PluginMethod
    public void setDowntime(PluginCall call) {
        if (!serviceOn()) {
            call.reject("Slå på skärmtidslåset först.");
            return;
        }
        String json = call.getString("json");
        if (ScreenTimeState.parseDowntimes(json) == null) {
            call.reject("Ogiltigt schema för skärmfri tid.");
            return;
        }
        state.saveDowntimes(json);
        GameRunBlockerService.refresh();
        call.resolve(payload());
    }

    /**
     * Skärmfri tid: the times the lock applies (unlock with earned time); outside them every app is open.
     * options.json = [{ weekdays: [1–7], start: minutes, end: minutes }], [] when a parent turned it off.
     * Needs only the lock service (usage access is for app limits).
     */
    @PluginMethod
    public void setLockTimes(PluginCall call) {
        if (!serviceOn()) {
            call.reject("Slå på skärmtidslåset först.");
            return;
        }
        String json = call.getString("json");
        if (ScreenTimeState.parseDowntimes(json) == null) {
            call.reject("Ogiltiga tider för skärmfri tid.");
            return;
        }
        state.saveLockTimes(json);
        // Locks or opens the app in front at once, and tells the child when skärmfri tid starts or ends.
        GameRunBlockerService.refresh();
        call.resolve(payload());
    }

    // MARK: - Alltid öppna / Aldrig öppna

    /**
     * Apps a parent chose in the parent app. options.json = { allow: [package names], block: [package names] }:
     * "allow" apps are never locked (app limits still count), "block" apps are never open. Needs only the lock service.
     */
    @PluginMethod
    public void setAppRules(PluginCall call) {
        if (!serviceOn()) {
            call.reject("Slå på skärmtidslåset först.");
            return;
        }
        String json = call.getString("json");
        if (ScreenTimeState.parseAppRules(json) == null) {
            call.reject("Ogiltiga appval.");
            return;
        }
        state.saveAppRules(json);
        // Locks or opens the app in front at once.
        GameRunBlockerService.refresh();
        call.resolve(payload());
    }

    // MARK: - Appgränser (daily limits)

    /** Replaces all limits. options.json = [{ id, minutes }]. Apps for each limit are chosen with selectLimitApps. */
    @PluginMethod
    public void setLimits(PluginCall call) {
        if (!approved(call)) return;
        String json = call.getString("json");
        List<LockRules.Limit> limits = ScreenTimeState.parseLimits(json);
        if (limits == null) {
            call.reject("Ogiltiga appgränser.");
            return;
        }
        state.saveLimits(json, limits);
        GameRunBlockerService.refresh();
        call.resolve(payload());
    }

    // MARK: - Unlock with earned time

    @PluginMethod
    public void activate(PluginCall call) {
        String id = call.getString("sessionId");
        // Millisecond timestamps arrive as Long, which PluginCall.getDouble does not read.
        Object raw = call.getData().opt("expiresAt");
        double ms = raw instanceof Number ? ((Number) raw).doubleValue() : Double.NaN;
        if (!authorized() || !state.isConfigured() || !ScreenTimeState.isUuid(id) || Double.isNaN(ms) || Double.isInfinite(ms)) {
            call.reject("Godkänn skärmtid och välj appar först.");
            return;
        }
        long now = System.currentTimeMillis();
        long end = (long) ms;
        if (end <= now || end - now > ScreenTimeState.MAX_UNLOCK_MS) {
            call.reject("Tidsfönstret har löpt ut.");
            return;
        }
        List<LockRules.Downtime> downtimes = state.downtimes();
        if (LockRules.downtimeEnd(downtimes, now) != null) {
            call.reject("Skärmfri tid pågår.");
            return;
        }
        Long next = LockRules.nextDowntimeStart(downtimes, now);
        if (next != null && next < end - 5_000) {
            call.reject("Upplåsningen skulle gå in i skärmfri tid.");
            return;
        }
        if (state.unlocked(now) && !id.equals(state.sessionId())) {
            call.reject("Ett tidsfönster är redan aktivt.");
            return;
        }
        if (id.equals(state.endedSessionId())) {
            call.reject("Tidsfönstret är avslutat.");
            return;
        }
        // The blocker service locks again by itself at `end`, also when GameRun is closed.
        state.startWindow(id, end);
        GameRunBlockerService.refresh();
        // The unlock on the lock screen, with the balance after it when the app sends it.
        Object balance = call.getData().opt("balance");
        UnlockLive.started(getContext(), id, now, end, balance instanceof Number ? ((Number) balance).intValue() : -1);
        call.resolve(payload());
    }

    /**
     * Ends the running unlock window now, when the child chooses to stop early: the apps are locked at
     * once, as when the time runs out. Only the given session (an old screen cannot end a newer one);
     * ending one that is already over changes nothing.
     */
    @PluginMethod
    public void endWindow(PluginCall call) {
        String id = call.getString("sessionId");
        long now = System.currentTimeMillis();
        if (ScreenTimeState.isUuid(id) && id.equals(state.sessionId()) && state.unlocked(now)) {
            state.endWindow(now);
            GameRunBlockerService.refresh();
            UnlockLive.cancel(getContext());
        }
        call.resolve(payload());
    }

    private static volatile GameRunScreenTimePlugin instance;

    /** "Avsluta och lås" on the lock screen ended an unlock: tell the app so the minutes come back now. */
    static void unlockEnded(String sessionId) {
        GameRunScreenTimePlugin plugin = instance;
        if (plugin == null) return;
        JSObject data = new JSObject();
        data.put("sessionId", sessionId);
        plugin.notifyListeners("unlockEnded", data, true);
    }
}
