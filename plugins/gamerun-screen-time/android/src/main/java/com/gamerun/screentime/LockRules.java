package com.gamerun.screentime;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The lock's rules as plain Java (no Android types), so they can be unit tested.
 * Same behaviour as ScreenTimeState.swift on iPhone:
 * - "all" (default) locks every app except the always-allowed ones; "selected" locks only the chosen apps.
 * - An unlock window opens everything until it expires.
 * - Skärmfri tid (lockTimes) decides when the lock applies at all: outside those times every app is open.
 * - Downtime locks everything except the always-allowed apps, also during an unlock window.
 * - A used-up app limit locks its apps for the rest of the day, also while unlocked.
 */
final class LockRules {
    static final String MODE_ALL = "all";
    static final String MODE_SELECTED = "selected";

    private LockRules() {}

    /** One downtime rule. Weekdays use Calendar numbering (1 = Sunday … 7 = Saturday) for the day it starts. */
    static final class Downtime {
        final Set<Integer> weekdays;
        /** Minutes after midnight. end <= start means it ends the next morning. */
        final int start;
        final int end;

        Downtime(Set<Integer> weekdays, int start, int end) {
            this.weekdays = weekdays;
            this.start = start;
            this.end = end;
        }

        int minutes() {
            return end > start ? end - start : 24 * 60 - start + end;
        }

        /** Same limits as the iPhone, where intervals must be at least 15 minutes. */
        boolean isValid() {
            if (weekdays.isEmpty()) return false;
            for (int day : weekdays) {
                if (day < 1 || day > 7) return false;
            }
            return start >= 0 && start < 1440 && end >= 0 && end < 1440 && start != end && minutes() >= 15;
        }
    }

    static final class Limit {
        final String id;
        final int minutes;
        /** Package names a parent picked in the parent app, or null when the apps are chosen on the phone. */
        final Set<String> apps;

        Limit(String id, int minutes) {
            this(id, minutes, null);
        }

        Limit(String id, int minutes, Set<String> apps) {
            this.id = id;
            this.minutes = minutes;
            this.apps = apps;
        }

        boolean isValid() {
            return id != null && !id.isEmpty() && id.length() <= 64 && minutes >= 1 && minutes <= 1440;
        }
    }

    /** Everything the lock needs to decide, read once from storage. */
    static final class Snapshot {
        String mode = MODE_ALL;
        Set<String> blocked = new HashSet<>();
        Set<String> allowed = new HashSet<>();
        /** Apps a parent chose in the parent app: "Alltid öppna" (never locked) and "Aldrig öppna" (never unlocked). */
        Set<String> parentAllowed = new HashSet<>();
        Set<String> parentBlocked = new HashSet<>();
        /** End of the unlock window in ms, 0 when there is none. */
        long expiresAt;
        List<Downtime> downtimes = new ArrayList<>();
        /**
         * Skärmfri tid: the times the lock applies, from the parents. Outside them every app is open.
         * Null until GameRun has sent them once, and then the lock always applies.
         */
        List<Downtime> lockTimes;
        List<Limit> limits = new ArrayList<>();
        Map<String, Set<String>> limitApps = new HashMap<>();
    }

    /** Whether the lock applies at `now`: always before the first lock times arrive, otherwise inside them. */
    static boolean lockActive(Snapshot s, long now) {
        return s.lockTimes == null || downtimeEnd(s.lockTimes, now) != null;
    }

    /** Today's foreground time for a group of apps, in ms. */
    interface Usage {
        long usedMillis(Set<String> packages);
    }

    static final class Verdict {
        static final int OPEN = 0;
        static final int LOCKED = 1;
        static final int DOWNTIME = 2;
        static final int LIMIT = 3;
        /** A parent chose that this app is never open ("Aldrig öppna"). */
        static final int BLOCKED = 4;
        static final Verdict ALLOW = new Verdict(OPEN, 0);

        final int kind;
        /** When it ends (ms), 0 when it lasts until time is unlocked. */
        final long until;

        Verdict(int kind, long until) {
            this.kind = kind;
            this.until = until;
        }
    }

    /**
     * Whether the app `pkg` may be on screen at `now`. Never called for GameRun or system screens.
     * In order: "Aldrig öppna" (always locked); app limits: an app with a daily limit is open until its time
     * today is used up, also in skärmfri tid, and then locked for the rest of the day, also while unlocked;
     * "Alltid öppna" and the phone's always-allowed apps (never locked otherwise); downtime; skärmfri tid
     * (outside it everything is open); an unlock window; and the lock mode.
     */
    static Verdict decide(Snapshot s, String pkg, long now, Usage usage) {
        if (s.parentBlocked.contains(pkg)) return new Verdict(Verdict.BLOCKED, 0);
        boolean limited = false;
        for (Limit limit : s.limits) {
            Set<String> apps = s.limitApps.get(limit.id);
            if (apps == null || !apps.contains(pkg)) continue;
            limited = true;
            if (usage.usedMillis(apps) >= limit.minutes * 60_000L) return new Verdict(Verdict.LIMIT, startOfNextDay(now));
        }
        // Time left on every limit of the app: it is open until that time is used up.
        if (limited) return Verdict.ALLOW;
        boolean alwaysOpen = s.allowed.contains(pkg) || s.parentAllowed.contains(pkg);
        Long downtimeEnd = downtimeEnd(s.downtimes, now);
        if (downtimeEnd != null) {
            return alwaysOpen ? Verdict.ALLOW : new Verdict(Verdict.DOWNTIME, downtimeEnd);
        }
        // Outside skärmfri tid (or when a parent turned it off) every app is open; app limits still count.
        if (!lockActive(s, now)) return Verdict.ALLOW;
        if (s.expiresAt > now) return Verdict.ALLOW;
        boolean locked = MODE_SELECTED.equals(s.mode) ? s.blocked.contains(pkg) && !s.parentAllowed.contains(pkg) : !alwaysOpen;
        return locked ? new Verdict(Verdict.LOCKED, 0) : Verdict.ALLOW;
    }

    /** Time left (ms) before the first of `pkg`'s limits is used up, or -1 when it has no limit left. */
    static long limitTimeLeft(Snapshot s, String pkg, Usage usage) {
        long left = -1;
        for (Limit limit : s.limits) {
            Set<String> apps = s.limitApps.get(limit.id);
            if (apps == null || !apps.contains(pkg)) continue;
            long remaining = limit.minutes * 60_000L - usage.usedMillis(apps);
            if (remaining > 0 && (left < 0 || remaining < left)) left = remaining;
        }
        return left;
    }

    /** The next moment (ms) the verdict can change because of the clock, at most `fallback` ms from now. */
    static long nextChange(Snapshot s, long now, long fallback) {
        long next = now + fallback;
        if (s.expiresAt > now) next = Math.min(next, s.expiresAt);
        Long end = downtimeEnd(s.downtimes, now);
        if (end != null) next = Math.min(next, end);
        Long start = nextDowntimeStart(s.downtimes, now);
        if (start != null) next = Math.min(next, start);
        if (s.lockTimes != null) {
            Long lockEnd = downtimeEnd(s.lockTimes, now);
            if (lockEnd != null) next = Math.min(next, lockEnd);
            Long lockStart = nextDowntimeStart(s.lockTimes, now);
            if (lockStart != null) next = Math.min(next, lockStart);
        }
        return Math.min(next, startOfNextDay(now));
    }

    /**
     * When the period of `rules` that covers `now` ends, or null when none runs. Used for downtime and
     * for skärmfri tid (lockTimes): a period belongs to the day it starts and may end the next morning.
     */
    static Long downtimeEnd(List<Downtime> rules, long now) {
        Calendar today = startOfDayCalendar(now);
        Calendar yesterday = (Calendar) today.clone();
        yesterday.add(Calendar.DAY_OF_MONTH, -1);
        Long latest = null;
        for (Downtime rule : rules) {
            for (Calendar day : new Calendar[] { yesterday, today }) {
                if (!rule.weekdays.contains(day.get(Calendar.DAY_OF_WEEK))) continue;
                long start = at(day, rule.start, 0);
                long end = at(day, rule.end, rule.end > rule.start ? 0 : 1);
                if (start <= now && now < end) latest = latest == null ? end : Math.max(latest, end);
            }
        }
        return latest;
    }

    /** The next time a downtime starts after `now`, looking one week ahead. */
    static Long nextDowntimeStart(List<Downtime> rules, long now) {
        Calendar today = startOfDayCalendar(now);
        Long next = null;
        for (int offset = 0; offset <= 7; offset++) {
            Calendar day = (Calendar) today.clone();
            day.add(Calendar.DAY_OF_MONTH, offset);
            for (Downtime rule : rules) {
                if (!rule.weekdays.contains(day.get(Calendar.DAY_OF_WEEK))) continue;
                long start = at(day, rule.start, 0);
                if (start > now) next = next == null ? start : Math.min(next, start);
            }
        }
        return next;
    }

    static long startOfDay(long now) {
        return startOfDayCalendar(now).getTimeInMillis();
    }

    static long startOfNextDay(long now) {
        Calendar day = startOfDayCalendar(now);
        day.add(Calendar.DAY_OF_MONTH, 1);
        return day.getTimeInMillis();
    }

    private static Calendar startOfDayCalendar(long now) {
        Calendar day = Calendar.getInstance();
        day.setTimeInMillis(now);
        day.set(Calendar.HOUR_OF_DAY, 0);
        day.set(Calendar.MINUTE, 0);
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        return day;
    }

    private static long at(Calendar day, int minutes, int addDays) {
        Calendar time = (Calendar) day.clone();
        time.add(Calendar.DAY_OF_MONTH, addDays);
        time.set(Calendar.HOUR_OF_DAY, minutes / 60);
        time.set(Calendar.MINUTE, minutes % 60);
        time.set(Calendar.SECOND, 0);
        time.set(Calendar.MILLISECOND, 0);
        return time.getTimeInMillis();
    }
}
