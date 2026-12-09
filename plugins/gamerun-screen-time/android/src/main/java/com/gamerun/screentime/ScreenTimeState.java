package com.gamerun.screentime;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.provider.Settings;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The lock's saved state on the child's phone, shared by the plugin and the blocker service
 * (both run in the app's process). App choices are package names and never leave the phone.
 */
final class ScreenTimeState {
    /** The longest unlock window the server hands out (180 minutes), plus clock slack. */
    static final long MAX_UNLOCK_MS = (180L * 60 + 5) * 1000;
    private static final String PREFS = "gamerun.screentime";
    private static final Pattern PACKAGE_PATTERN = Pattern.compile("^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+$");
    private static final Pattern UUID_PATTERN =
        Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

    private final Context context;
    private final SharedPreferences prefs;

    ScreenTimeState(Context context) {
        this.context = context.getApplicationContext();
        prefs = this.context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean isUuid(String value) {
        return value != null && UUID_PATTERN.matcher(value).matches();
    }

    // MARK: - Device and unlock window

    /**
     * The phone's id for unlocks and for binding a child account to one phone. Made from ANDROID_ID
     * (fixed per phone and app signing key), so it stays the same when GameRun is reinstalled; a phone
     * without one gets a random id. A saved id is kept as it is.
     */
    synchronized String deviceId() {
        String id = prefs.getString("deviceId", null);
        if (id == null) {
            String androidId = Settings.Secure.getString(context.getContentResolver(), Settings.Secure.ANDROID_ID);
            id = androidId == null || androidId.isEmpty()
                ? UUID.randomUUID().toString()
                : UUID.nameUUIDFromBytes(("gamerun:" + androidId).getBytes(StandardCharsets.UTF_8)).toString();
            prefs.edit().putString("deviceId", id).commit();
        }
        return id;
    }

    /**
     * End of the unlock window in ms since 1970, 0 when there has been none: the end the server gave, but
     * counted with the time since boot so that changing the phone's date or time cannot make it longer,
     * and kept after a restart (UnlockClock). Every reader of the window goes through here.
     */
    synchronized long expiresAt() {
        long wall = prefs.getLong("expiresAt", 0);
        if (wall <= 0) return wall;
        long now = System.currentTimeMillis();
        long elapsed = SystemClock.elapsedRealtime();
        long boot = bootCount();
        long anchorBoot = prefs.getLong("anchorBoot", -1);
        long anchorElapsed = prefs.getLong("anchorElapsed", -1);
        long anchorRemaining = prefs.getLong("anchorRemaining", -1);
        long end = UnlockClock.effectiveEnd(wall, now, boot, elapsed, anchorBoot, anchorElapsed, anchorRemaining);
        if (end <= now) {
            // Over: nothing left, whatever the clock says later.
            if (anchorRemaining != 0) prefs.edit().putLong("anchorRemaining", 0).apply();
        } else if (UnlockClock.renew(boot, elapsed, anchorBoot, anchorElapsed, anchorRemaining)) {
            prefs.edit().putLong("anchorBoot", boot).putLong("anchorElapsed", elapsed).putLong("anchorRemaining", end - now).apply();
        }
        return end;
    }

    /** How many times the phone has started (Android 7+), or -1 when unknown. */
    private long bootCount() {
        try {
            return Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
        } catch (RuntimeException e) {
            return -1;
        }
    }

    String sessionId() {
        return prefs.getString("sessionId", "");
    }

    boolean unlocked(long now) {
        return expiresAt() > now;
    }

    /**
     * Downtime locks the phone also during an unlock window (LockRules.decide) but does not end it:
     * when a parent turns downtime off again, what is left of the window applies again, as on iPhone.
     */
    synchronized void startWindow(String sessionId, long expiresAt) {
        long now = System.currentTimeMillis();
        prefs.edit()
            .putString("sessionId", sessionId)
            .putLong("expiresAt", expiresAt)
            .putLong("anchorBoot", bootCount())
            .putLong("anchorElapsed", SystemClock.elapsedRealtime())
            .putLong("anchorRemaining", Math.max(0, expiresAt - now))
            .commit();
    }

    /**
     * Ends the unlock window at `now` (the child ended it early). The session is remembered as ended,
     * so a retried activate with its old end time can never open it again.
     */
    synchronized void endWindow(long now) {
        prefs.edit()
            .putLong("expiresAt", Math.min(expiresAt(), now))
            .putLong("anchorRemaining", 0)
            .putString("endedSessionId", sessionId())
            .commit();
    }

    /** The last unlock the child ended early, "" when none. */
    String endedSessionId() {
        return prefs.getString("endedSessionId", "");
    }

    // MARK: - Lock mode and app choices

    String lockMode() {
        return LockRules.MODE_SELECTED.equals(prefs.getString("lockMode", LockRules.MODE_ALL)) ? LockRules.MODE_SELECTED : LockRules.MODE_ALL;
    }

    void setLockMode(String mode) {
        prefs.edit().putString("lockMode", mode).commit();
    }

    /** Apps locked in the "selected" mode. */
    Set<String> blocked() {
        return new HashSet<>(prefs.getStringSet("blocked", Collections.<String>emptySet()));
    }

    /** Apps that stay open in the "all" mode and during downtime. */
    Set<String> allowed() {
        return new HashSet<>(prefs.getStringSet("allowed", Collections.<String>emptySet()));
    }

    void saveBlocked(Set<String> apps) {
        prefs.edit().putStringSet("blocked", new HashSet<>(apps)).commit();
    }

    void saveAllowed(Set<String> apps) {
        prefs.edit().putStringSet("allowed", new HashSet<>(apps)).commit();
    }

    /** GameRun itself is never locked on Android, so the "all" mode works without any allowed app. */
    boolean isConfigured() {
        return LockRules.MODE_ALL.equals(lockMode()) || !blocked().isEmpty();
    }

    // MARK: - Settings passes

    /**
     * Lets GameRun open a system settings screen that is otherwise locked, until `until` or GameRun returns.
     * kind: LockRules.PASS_PARENT, PASS_SETUP or PASS_ADMIN (see LockRules.passOpens).
     */
    void allowTemporarily(Set<String> packages, long until, int kind) {
        prefs.edit()
            .putStringSet("passPackages", new HashSet<>(packages))
            .putLong("passUntil", until)
            .putInt("passKind", kind)
            .commit();
    }

    void endTemporaryAccess() {
        prefs.edit().remove("passPackages").remove("passUntil").remove("passKind").commit();
    }

    /** The kind of pass that covers `pkg` now, LockRules.PASS_NONE when none does. */
    int pass(String pkg, long now) {
        if (prefs.getLong("passUntil", 0) <= now) return LockRules.PASS_NONE;
        if (!prefs.getStringSet("passPackages", Collections.<String>emptySet()).contains(pkg)) return LockRules.PASS_NONE;
        return prefs.getInt("passKind", LockRules.PASS_PARENT);
    }

    // MARK: - Last locked app (shown on GameRun's lock screen)

    /** reason: "locked", "downtime", "limit", "blocked" (Aldrig öppna) or "settings" (an uninstall dialog). */
    void rememberBlocked(String label, String reason, long at) {
        prefs.edit().putString("blockedApp", label).putString("blockedReason", reason).putLong("blockedAt", at).apply();
    }

    String blockedApp() {
        return prefs.getString("blockedApp", "");
    }

    String blockedReason() {
        return prefs.getString("blockedReason", "");
    }

    long blockedAt() {
        return prefs.getLong("blockedAt", 0);
    }

    // MARK: - Skärmfri tid (downtime)

    /** Exactly what JavaScript last sent, so it can skip unchanged rules. */
    String downtimeJson() {
        return prefs.getString("downtimeJson", "");
    }

    void saveDowntimes(String json) {
        prefs.edit().putString("downtimeJson", json).commit();
    }

    List<LockRules.Downtime> downtimes() {
        List<LockRules.Downtime> rules = parseDowntimes(downtimeJson());
        return rules == null ? new ArrayList<LockRules.Downtime>() : rules;
    }

    // MARK: - Skärmfri tid (the times the lock applies)

    /** Exactly what JavaScript last sent with setLockTimes, "" before the first time. */
    String lockTimesJson() {
        return prefs.getString("lockTimesJson", "");
    }

    void saveLockTimes(String json) {
        prefs.edit().putString("lockTimesJson", json).commit();
    }

    /** The times the lock applies, or null before GameRun has sent them (then the lock always applies). */
    List<LockRules.Downtime> lockTimes() {
        String json = lockTimesJson();
        return json.isEmpty() ? null : parseDowntimes(json);
    }

    /** Parses [{ weekdays: [1–7], start, end }]. Null when anything is invalid. */
    static List<LockRules.Downtime> parseDowntimes(String json) {
        if (json == null || json.isEmpty()) return null;
        try {
            JSONArray array = new JSONArray(json);
            if (array.length() > 8) return null;
            List<LockRules.Downtime> rules = new ArrayList<>();
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.getJSONObject(i);
                JSONArray days = item.getJSONArray("weekdays");
                Set<Integer> weekdays = new HashSet<>();
                for (int j = 0; j < days.length(); j++) weekdays.add(days.getInt(j));
                LockRules.Downtime rule = new LockRules.Downtime(weekdays, item.getInt("start"), item.getInt("end"));
                if (!rule.isValid()) return null;
                rules.add(rule);
            }
            return rules;
        } catch (JSONException e) {
            return null;
        }
    }

    // MARK: - Alltid öppna / Aldrig öppna (apps a parent chose in the parent app)

    static final class AppRules {
        final Set<String> allow = new HashSet<>();
        final Set<String> block = new HashSet<>();
    }

    /** Exactly what JavaScript last sent with setAppRules, "" before the first time. */
    String appRulesJson() {
        return prefs.getString("appRulesJson", "");
    }

    void saveAppRules(String json) {
        prefs.edit().putString("appRulesJson", json).commit();
    }

    AppRules appRules() {
        AppRules rules = parseAppRules(appRulesJson());
        return rules == null ? new AppRules() : rules;
    }

    /** Parses { allow: [package names], block: [package names] }. Null when anything is invalid. */
    static AppRules parseAppRules(String json) {
        if (json == null || json.isEmpty()) return null;
        try {
            JSONObject object = new JSONObject(json);
            AppRules rules = new AppRules();
            if (!readPackages(object.optJSONArray("allow"), rules.allow) || !readPackages(object.optJSONArray("block"), rules.block)) return null;
            return rules;
        } catch (JSONException e) {
            return null;
        }
    }

    private static boolean readPackages(JSONArray array, Set<String> into) throws JSONException {
        if (array == null) return true;
        if (array.length() > 500) return false;
        for (int i = 0; i < array.length(); i++) {
            String pkg = array.getString(i);
            if (pkg.length() > 255 || !PACKAGE_PATTERN.matcher(pkg).matches()) return false;
            into.add(pkg);
        }
        return true;
    }

    // MARK: - Appgränser (daily limits)

    String limitsJson() {
        return prefs.getString("limitsJson", "");
    }

    List<LockRules.Limit> limits() {
        List<LockRules.Limit> limits = parseLimits(limitsJson());
        return limits == null ? new ArrayList<LockRules.Limit>() : limits;
    }

    /** Parses [{ id, minutes, apps? }] (apps: package names a parent picked). Null when anything is invalid. */
    static List<LockRules.Limit> parseLimits(String json) {
        if (json == null || json.isEmpty()) return null;
        try {
            JSONArray array = new JSONArray(json);
            if (array.length() > 20) return null;
            List<LockRules.Limit> limits = new ArrayList<>();
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.getJSONObject(i);
                Set<String> apps = null;
                JSONArray picked = item.optJSONArray("apps");
                if (picked != null) {
                    if (picked.length() > 200) return null;
                    apps = new HashSet<>();
                    for (int j = 0; j < picked.length(); j++) {
                        String pkg = picked.getString(j);
                        if (pkg.length() > 255 || !PACKAGE_PATTERN.matcher(pkg).matches()) return null;
                        apps.add(pkg);
                    }
                }
                LockRules.Limit limit = new LockRules.Limit(item.getString("id"), item.getInt("minutes"), apps);
                if (!limit.isValid()) return null;
                limits.add(limit);
            }
            return limits;
        } catch (JSONException e) {
            return null;
        }
    }

    /** Replaces the limits and forgets the apps of limits that no longer exist. */
    void saveLimits(String json, List<LockRules.Limit> limits) {
        Set<String> keep = new HashSet<>();
        for (LockRules.Limit limit : limits) keep.add(limit.id);
        Map<String, Set<String>> selections = limitSelections();
        selections.keySet().retainAll(keep);
        // Apps a parent picked in the parent app replace what was chosen on the phone.
        for (LockRules.Limit limit : limits) {
            if (limit.apps != null) selections.put(limit.id, new HashSet<>(limit.apps));
        }
        prefs.edit().putString("limitsJson", json).putString("limitSelections", encodeSelections(selections)).commit();
    }

    Map<String, Set<String>> limitSelections() {
        Map<String, Set<String>> result = new HashMap<>();
        try {
            JSONObject all = new JSONObject(prefs.getString("limitSelections", "{}"));
            Iterator<String> ids = all.keys();
            while (ids.hasNext()) {
                String id = ids.next();
                JSONArray apps = all.getJSONArray(id);
                Set<String> set = new HashSet<>();
                for (int i = 0; i < apps.length(); i++) set.add(apps.getString(i));
                result.put(id, set);
            }
        } catch (JSONException ignored) {
            // Unreadable choices are dropped; a parent picks the apps again.
        }
        return result;
    }

    void saveLimitSelection(String id, Set<String> apps) {
        Map<String, Set<String>> selections = limitSelections();
        selections.put(id, new HashSet<>(apps));
        prefs.edit().putString("limitSelections", encodeSelections(selections)).commit();
    }

    private static String encodeSelections(Map<String, Set<String>> selections) {
        JSONObject all = new JSONObject();
        try {
            for (Map.Entry<String, Set<String>> entry : selections.entrySet()) {
                all.put(entry.getKey(), new JSONArray(entry.getValue()));
            }
        } catch (JSONException ignored) {
            // Keys are limit ids (strings), so put() cannot fail.
        }
        return all.toString();
    }

    // MARK: - Everything at once

    LockRules.Snapshot snapshot() {
        LockRules.Snapshot s = new LockRules.Snapshot();
        s.mode = lockMode();
        s.blocked = blocked();
        s.allowed = allowed();
        s.expiresAt = expiresAt();
        s.downtimes = downtimes();
        s.lockTimes = lockTimes();
        AppRules app = appRules();
        s.parentAllowed = app.allow;
        s.parentBlocked = app.block;
        s.limits = limits();
        s.limitApps = limitSelections();
        return s;
    }
}
