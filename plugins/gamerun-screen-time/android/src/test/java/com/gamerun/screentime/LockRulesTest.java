package com.gamerun.screentime;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import org.junit.Before;
import org.junit.Test;

public class LockRulesTest {
    private static final Set<Integer> ALL_DAYS = new HashSet<>(Arrays.asList(1, 2, 3, 4, 5, 6, 7));
    private final Map<String, Long> used = new HashMap<>();
    private final LockRules.Usage usage = packages -> {
        long total = 0;
        for (String pkg : packages) total += used.getOrDefault(pkg, 0L);
        return total;
    };

    @Before
    public void stockholm() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Stockholm"));
        used.clear();
    }

    /** 2026-11-25 (a Wednesday) at hh:mm, local time. */
    private static long at(int hour, int minute) {
        Calendar time = Calendar.getInstance();
        time.clear();
        time.set(2026, Calendar.NOVEMBER, 25, hour, minute);
        return time.getTimeInMillis();
    }

    private static LockRules.Snapshot rules() {
        LockRules.Snapshot s = new LockRules.Snapshot();
        s.allowed.add("com.whatsapp");
        s.blocked.add("com.zhiliaoapp.musically");
        return s;
    }

    @Test
    public void allModeLocksEverythingButAllowedApps() {
        LockRules.Snapshot s = rules();
        assertEquals(LockRules.Verdict.LOCKED, LockRules.decide(s, "com.google.android.youtube", at(12, 0), usage).kind);
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.whatsapp", at(12, 0), usage).kind);
    }

    @Test
    public void selectedModeLocksOnlyChosenApps() {
        LockRules.Snapshot s = rules();
        s.mode = LockRules.MODE_SELECTED;
        assertEquals(LockRules.Verdict.LOCKED, LockRules.decide(s, "com.zhiliaoapp.musically", at(12, 0), usage).kind);
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.google.android.youtube", at(12, 0), usage).kind);
    }

    @Test
    public void unlockWindowOpensUntilItExpires() {
        LockRules.Snapshot s = rules();
        s.expiresAt = at(12, 30);
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.google.android.youtube", at(12, 29), usage).kind);
        assertEquals(LockRules.Verdict.LOCKED, LockRules.decide(s, "com.google.android.youtube", at(12, 30), usage).kind);
    }

    @Test
    public void outsideSkarmfriTidEveryAppIsOpen() {
        LockRules.Snapshot s = rules();
        s.lockTimes = new ArrayList<>(Arrays.asList(new LockRules.Downtime(ALL_DAYS, 7 * 60, 16 * 60)));
        // Inside 07–16 the lock applies, and an unlock window with earned time opens it.
        assertEquals(LockRules.Verdict.LOCKED, LockRules.decide(s, "com.google.android.youtube", at(12, 0), usage).kind);
        s.expiresAt = at(12, 30);
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.google.android.youtube", at(12, 0), usage).kind);
        s.expiresAt = 0;
        // Outside it every app is open, also in the "selected" mode.
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.google.android.youtube", at(16, 0), usage).kind);
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.google.android.youtube", at(6, 59), usage).kind);
        s.mode = LockRules.MODE_SELECTED;
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.zhiliaoapp.musically", at(20, 0), usage).kind);
    }

    @Test
    public void skarmfriTidOffOpensEverythingButTheLockAppliesBeforeTheFirstTimesArrive() {
        LockRules.Snapshot s = rules();
        assertEquals(true, LockRules.lockActive(s, at(12, 0)));
        s.lockTimes = new ArrayList<>();
        assertEquals(false, LockRules.lockActive(s, at(12, 0)));
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.google.android.youtube", at(12, 0), usage).kind);
    }

    @Test
    public void aldrigOppnaIsLockedAlsoWhenUnlockedAndOutsideSkarmfriTid() {
        LockRules.Snapshot s = rules();
        s.parentBlocked.add("com.zhiliaoapp.musically");
        s.lockTimes = new ArrayList<>();
        s.expiresAt = at(13, 0);
        assertEquals(LockRules.Verdict.BLOCKED, LockRules.decide(s, "com.zhiliaoapp.musically", at(12, 0), usage).kind);
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.google.android.youtube", at(12, 0), usage).kind);
    }

    @Test
    public void alltidOppnaIsOpenInSkarmfriTidButItsLimitStillCounts() {
        LockRules.Snapshot s = rules();
        s.parentAllowed.add("com.google.android.youtube");
        s.parentAllowed.add("com.zhiliaoapp.musically");
        s.lockTimes = new ArrayList<>(Arrays.asList(new LockRules.Downtime(ALL_DAYS, 7 * 60, 16 * 60)));
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.google.android.youtube", at(12, 0), usage).kind);
        assertEquals(LockRules.Verdict.LOCKED, LockRules.decide(s, "com.android.settings", at(12, 0), usage).kind);
        s.mode = LockRules.MODE_SELECTED;
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.zhiliaoapp.musically", at(12, 0), usage).kind);
        s.limits.add(new LockRules.Limit("a", 30));
        s.limitApps.put("a", new HashSet<>(Arrays.asList("com.google.android.youtube")));
        used.put("com.google.android.youtube", 30 * 60_000L);
        assertEquals(LockRules.Verdict.LIMIT, LockRules.decide(s, "com.google.android.youtube", at(12, 0), usage).kind);
    }

    @Test
    public void anAppWithALimitIsOpenUntilItsTimeIsUsedUp() {
        LockRules.Snapshot s = rules();
        // Skärmfri tid runs and nothing is unlocked: other apps are locked.
        s.lockTimes = new ArrayList<>(Arrays.asList(new LockRules.Downtime(ALL_DAYS, 7 * 60, 16 * 60)));
        s.limits.add(new LockRules.Limit("a", 30));
        s.limitApps.put("a", new HashSet<>(Arrays.asList("se.aftonbladet.start")));
        used.put("se.aftonbladet.start", 29 * 60_000L);
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "se.aftonbladet.start", at(12, 0), usage).kind);
        assertEquals(LockRules.Verdict.LOCKED, LockRules.decide(s, "com.google.android.youtube", at(12, 0), usage).kind);
        assertEquals(60_000L, LockRules.limitTimeLeft(s, "se.aftonbladet.start", usage));
        used.put("se.aftonbladet.start", 30 * 60_000L);
        assertEquals(LockRules.Verdict.LIMIT, LockRules.decide(s, "se.aftonbladet.start", at(12, 0), usage).kind);
        // "Aldrig öppna" still wins.
        used.put("se.aftonbladet.start", 0L);
        s.parentBlocked.add("se.aftonbladet.start");
        assertEquals(LockRules.Verdict.BLOCKED, LockRules.decide(s, "se.aftonbladet.start", at(12, 0), usage).kind);
    }

    @Test
    public void appLimitsStillCountOutsideSkarmfriTid() {
        LockRules.Snapshot s = rules();
        s.lockTimes = new ArrayList<>();
        s.limits.add(new LockRules.Limit("a", 30));
        s.limitApps.put("a", new HashSet<>(Arrays.asList("com.google.android.youtube")));
        used.put("com.google.android.youtube", 30 * 60_000L);
        assertEquals(LockRules.Verdict.LIMIT, LockRules.decide(s, "com.google.android.youtube", at(20, 0), usage).kind);
    }

    @Test
    public void nextChangeIncludesStartAndEndOfSkarmfriTid() {
        LockRules.Snapshot s = rules();
        s.lockTimes = new ArrayList<>(Arrays.asList(new LockRules.Downtime(ALL_DAYS, 7 * 60, 16 * 60)));
        assertEquals(at(16, 0), LockRules.nextChange(s, at(15, 0), 3 * 3600_000L));
        assertEquals(at(7, 0), LockRules.nextChange(s, at(6, 30), 3 * 3600_000L));
    }

    @Test
    public void downtimeOverAMidnightLocksEvenWhenUnlocked() {
        LockRules.Snapshot s = rules();
        s.downtimes.add(new LockRules.Downtime(ALL_DAYS, 21 * 60, 7 * 60));
        s.expiresAt = at(23, 0);
        LockRules.Verdict verdict = LockRules.decide(s, "com.google.android.youtube", at(22, 0), usage);
        assertEquals(LockRules.Verdict.DOWNTIME, verdict.kind);
        assertEquals(at(7, 0) + 24 * 3600_000L, verdict.until);
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.whatsapp", at(22, 0), usage).kind);
        // The morning part belongs to the rule that started yesterday.
        assertEquals(Long.valueOf(at(7, 0)), LockRules.downtimeEnd(s.downtimes, at(6, 0)));
        assertNull(LockRules.downtimeEnd(s.downtimes, at(7, 0)));
    }

    @Test
    public void downtimeOnlyOnChosenWeekdays() {
        // 4 = Wednesday; the rule runs only on weekends.
        LockRules.Downtime weekend = new LockRules.Downtime(new HashSet<>(Arrays.asList(1, 7)), 9 * 60, 10 * 60);
        assertNull(LockRules.downtimeEnd(Arrays.asList(weekend), at(9, 30)));
        Calendar saturday = Calendar.getInstance();
        saturday.setTimeInMillis(at(9, 0));
        saturday.add(Calendar.DAY_OF_MONTH, 3);
        assertEquals(Long.valueOf(saturday.getTimeInMillis()), LockRules.nextDowntimeStart(Arrays.asList(weekend), at(9, 30)));
    }

    @Test
    public void usedUpLimitLocksAlsoWhileUnlocked() {
        LockRules.Snapshot s = rules();
        s.expiresAt = at(13, 0);
        s.limits.add(new LockRules.Limit("games", 30));
        s.limitApps.put("games", new HashSet<>(Arrays.asList("com.roblox.client", "com.whatsapp")));
        used.put("com.roblox.client", 20 * 60_000L);
        assertEquals(LockRules.Verdict.OPEN, LockRules.decide(s, "com.roblox.client", at(12, 0), usage).kind);
        assertEquals(10 * 60_000L, LockRules.limitTimeLeft(s, "com.roblox.client", usage));
        // Time in every app of the limit counts together.
        used.put("com.whatsapp", 10 * 60_000L);
        assertEquals(LockRules.Verdict.LIMIT, LockRules.decide(s, "com.roblox.client", at(12, 0), usage).kind);
        assertEquals(LockRules.Verdict.LIMIT, LockRules.decide(s, "com.whatsapp", at(12, 0), usage).kind);
        assertEquals(-1, LockRules.limitTimeLeft(s, "com.roblox.client", usage));
    }

    @Test
    public void nextChangeIsTheEarliestClockEvent() {
        LockRules.Snapshot s = rules();
        s.expiresAt = at(12, 10);
        assertEquals(at(12, 10), LockRules.nextChange(s, at(12, 0), 60 * 60_000L));
        s.expiresAt = 0;
        assertEquals(at(12, 1), LockRules.nextChange(s, at(12, 0), 60_000L));
        s.downtimes.add(new LockRules.Downtime(ALL_DAYS, 12 * 60 + 5, 13 * 60));
        assertEquals(at(12, 5), LockRules.nextChange(s, at(12, 0), 60 * 60_000L));
    }

    @Test
    public void downtimeValidationMatchesTheIphone() {
        assertEquals(false, new LockRules.Downtime(ALL_DAYS, 600, 610).isValid());
        assertEquals(true, new LockRules.Downtime(ALL_DAYS, 1430, 5).isValid());
        assertEquals(false, new LockRules.Downtime(new HashSet<>(Arrays.asList(0)), 60, 120).isValid());
        assertEquals(false, new LockRules.Downtime(ALL_DAYS, 60, 60).isValid());
    }

    @Test
    public void protectedScreensAreTheOnesThatTurnTheLockOffOrRemoveGameRun() {
        String settings = "com.android.settings";
        // Uninstall dialogs, for any app.
        assertEquals(true, LockRules.isProtectedScreen("com.google.android.packageinstaller", "com.android.packageinstaller.UninstallerActivity", null, "GameRun", null));
        assertEquals(false, LockRules.isProtectedScreen("com.google.android.packageinstaller", "com.android.packageinstaller.PackageInstallerActivity", null, "GameRun", null));
        // The device admin screen, where uninstall protection is turned off.
        assertEquals(true, LockRules.isProtectedScreen(settings, "com.android.settings.applications.specialaccess.deviceadmin.DeviceAdminAdd", "", "GameRun", null));
        // The lock's page under Accessibility and the "turn off?" dialog name it.
        assertEquals(true, LockRules.isProtectedScreen(settings, "com.android.settings.SubSettings", "GameRun skärmtidslås", "GameRun", null));
        assertEquals(true, LockRules.isProtectedScreen(settings, "android.app.AlertDialog", "Vill du stänga av GameRun Skärmtidslås?", "GameRun", null));
        // GameRun's own app page, when the phone titles it with the app's name.
        assertEquals(true, LockRules.isProtectedScreen(settings, "com.android.settings.applications.InstalledAppDetailsTop", " GameRun ", "GameRun", null));
        // The rest of Settings is an ordinary app.
        assertEquals(false, LockRules.isProtectedScreen(settings, "com.android.settings.Settings", "Inställningar", "GameRun", null));
        assertEquals(false, LockRules.isProtectedScreen(settings, "com.android.settings.SubSettings", "Tillgänglighet", "GameRun", null));
        assertEquals(false, LockRules.isProtectedScreen(settings, "com.android.settings.SubSettings", "GameRun Kids", "GameRun", null));
        assertEquals(false, LockRules.isProtectedScreen(settings, "com.android.settings.SubSettings", null, "", null));
        // The lock's name as the phone shows it, when it differs.
        assertEquals(true, LockRules.isProtectedScreen(settings, "com.android.settings.SubSettings", "GameRun lock", "GameRun", "GameRun lock"));
        assertEquals(false, LockRules.isProtectedScreen(settings, "com.android.settings.SubSettings", "GameRun skärmtidslås", "GameRun", "GameRun lock"));
        // Other apps never are, whatever they show.
        assertEquals(false, LockRules.isProtectedScreen("com.example.notes", "com.example.notes.Main", "GameRun skärmtidslås", "GameRun", null));
        assertEquals(false, LockRules.isProtectedScreen(null, null, null, null, null));
    }

    @Test
    public void onlyAParentsPassOpensTheProtectedScreens() {
        String adminScreen = "com.android.settings.applications.specialaccess.deviceadmin.DeviceAdminAdd";
        // A parent's pass (behind the parent code) opens everything.
        assertEquals(true, LockRules.passOpens(LockRules.PASS_PARENT, "com.android.settings.SubSettings", true));
        // A setup step opens Settings, but not the screens that turn the lock off.
        assertEquals(true, LockRules.passOpens(LockRules.PASS_SETUP, "com.android.settings.SubSettings", false));
        assertEquals(false, LockRules.passOpens(LockRules.PASS_SETUP, "com.android.settings.SubSettings", true));
        assertEquals(false, LockRules.passOpens(LockRules.PASS_SETUP, adminScreen, true));
        // The protection step opens its own device admin screen too.
        assertEquals(true, LockRules.passOpens(LockRules.PASS_ADMIN, adminScreen, true));
        assertEquals(false, LockRules.passOpens(LockRules.PASS_ADMIN, "com.android.settings.SubSettings", true));
        // No pass: the lock decides.
        assertEquals(false, LockRules.passOpens(LockRules.PASS_NONE, "com.android.settings.SubSettings", false));
    }
}
