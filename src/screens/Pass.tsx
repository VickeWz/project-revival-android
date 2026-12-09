// @ts-nocheck -- imported code written for a looser TypeScript config
import { useState, useEffect, useCallback, useRef } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { formatPassDistance } from "@/lib/pass-metrics";
import { describeDailyCap, nextPassMinute, passMinutes, passPoints, passRate, verifiedPass } from "@/lib/movement-formula";
import { useMovementFormula } from "@/hooks/useMovementFormula";
import { completeStepPass } from "@/lib/step-rewards";
import { AlertTriangle, Brain, Footprints, Play, Square, Trophy } from "lucide-react";
import { useNavigate, useSearchParams } from "@/lib/router-compat";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { markMovedToday } from "@/lib/notifications";
import { healthKitService } from "@/services/healthKit";
import { startPassDistance, stopPassDistance, watchPassData, watchPassDistance, type PassGpsResult, type PassGpsStatus } from "@/services/passTracking";
import { endPassLive, loadBalance, onPassEndRequested, passLiveHelp, preparePassLive, startPassLive, updatePassLive, type PassLiveStatus } from "@/services/passLive";
import { clearActivePass, loadActivePass, saveActivePass } from "@/lib/active-pass";
import { addStepSample, fastStepsByDay, MAX_PASS_KMH, movingTooFast, recordFastSteps, stepsInStretches, type FastStretch, type StepSample } from "@/lib/pass-speed";
import { supabase } from "@/integrations/supabase/client";
import { AppScreen } from "@/components/layout/AppScreen";
import { ActivitySummary } from "@/components/home/ActivitySummary";
import { RewardScreen } from "@/components/RewardScreen";
import { ChallengeList, PassChallenges } from "@/components/challenges/ChallengeList";
import { ClaimExpiredError, claimMovementChallenge, useMovementChallenges } from "@/hooks/useMovementChallenges";
import { claimKey, completedByPass } from "@/lib/movement-challenges";
import { usePinnedChallenges } from "@/lib/pinned-challenges";
import { TaskPicker } from "@/components/tasks/TaskPicker";
import { TaskSession } from "@/components/tasks/TaskSession";
import { MemorySession } from "@/components/memory/MemorySession";
import { EXERCISE_INFO, exerciseForDay, stockholmDay } from "@/lib/memory/exercises";
import { loadMemoryStatus, type MemoryStatus } from "@/lib/memory/rewards";
import { loadTaskProgressToday, loadTaskSettings, minutesPerCorrect, type TaskProgress } from "@/lib/tasks/rewards";
import { levelForAge, type Level, type Subject } from "@/lib/tasks/questions";
import { format } from "date-fns";
import { healthAppName } from "@/lib/platform";

/** The two ways to earn screen time. Hem links straight to either with ?del=. */
type EarnPart = "rorelse" | "uppgifter";

interface PassSession {
  id: string;
  startTime: Date;
}

interface ActivityLog {
  id: string;
  logged_at: string;
  steps: number;
  distance_meters: number;
  screen_time_earned: number;
  active_minutes: number;
}

interface PassResult {
  minutes: number;
  balance: number;
  steps: number;
  distance: number;
  seconds: number;
  /** GPS meters, or null when the pass had no GPS. */
  gpsMeters: number | null;
  /** Steps the GPS distance confirmed. */
  verifiedSteps: number;
  /** Steps taken faster than 25 km/h, which earn nothing. */
  fastSteps: number;
  /** Challenges this pass completed, with their reward minutes (in minutes, unless claim: then they wait for Hämta). */
  challenges: { id: string; title: string; minutes: number; claim?: boolean | undefined }[];
}

/** What the child sees when the pass has no GPS. */
const NO_GPS_TEXT: Record<Exclude<PassGpsStatus, "running">, string> = {
  denied: "Tillåt exakt plats för GameRun så räknas passet.",
  off: "Platstjänster är avstängda i telefonen.",
  unavailable: "Den här versionen av appen kan inte mäta sträckan.",
};

/** "1,4": how many times a step is worth now compared with the start of the pass. */
const formatRate = (rate: number) => rate.toLocaleString("sv-SE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const formatTime = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mmss = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
};

// Local calendar day, matching p_day when the pass is saved (not the UTC day).
const localDay = (date: Date) => format(date, "yyyy-MM-dd");

const TASK_LEVEL_KEY = "gamerun_task_level";

// The chosen level is a per-phone convenience; storage may be unavailable.
const readTaskLevel = (): Level => {
  try {
    const stored = Number(localStorage.getItem(TASK_LEVEL_KEY));
    return stored === 2 || stored === 3 ? stored : 1;
  } catch {
    return 1;
  }
};

const formatLogDay = (day: string, today: string) => {
  if (day === today) return "Idag";
  return new Date(`${day}T12:00:00`).toLocaleDateString("sv-SE", { day: "numeric", month: "short" });
};

export default function Pass() {
  const [searchParams] = useSearchParams();
  const [part, setPart] = useState<EarnPart>(searchParams.get("del") === "uppgifter" ? "uppgifter" : "rorelse");
  const [view, setView] = useState<"home" | "active" | "done">("home");
  const [isActive, setIsActive] = useState(false);
  const [session, setSession] = useState<PassSession | null>(null);
  const [passData, setPassData] = useState({ steps: 0, distance: 0, activeMinutes: 0 });
  const [syncError, setSyncError] = useState(false);
  const [starting, setStarting] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [passHistory, setPassHistory] = useState<ActivityLog[]>([]);
  const [result, setResult] = useState<PassResult | null>(null);
  const [taskLevel, setTaskLevel] = useState<Level>(readTaskLevel);
  const [taskSubject, setTaskSubject] = useState<Subject | null>(null);
  const [taskProgress, setTaskProgress] = useState<TaskProgress | null>(null);
  const [boostedSubjects, setBoostedSubjects] = useState<Subject[]>([]);
  /** Minnesträning (IQ-träning): open in focus mode, and today's record and minutes from it. */
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memoryStatus, setMemoryStatus] = useState<MemoryStatus | null>(null);
  // A level a parent locked the tasks to; the child's own choice applies when there is none.
  const [lockedLevel, setLockedLevel] = useState<Level | null>(null);
  const [taskSettingsVersion, setTaskSettingsVersion] = useState(0);
  const [gps, setGps] = useState<{ status: PassGpsStatus | "starting"; meters: number | null }>({ status: "starting", meters: null });
  /** Whether the running pass is on the phone's lock screen (null until the phone has answered). */
  const [liveStatus, setLiveStatus] = useState<PassLiveStatus | null>(null);
  /** Stretches of the running pass covered faster than 25 km/h (from the GPS). */
  const [fastStretches, setFastStretches] = useState<FastStretch[]>([]);
  /** The running pass's step readings over time, to tell which steps fell in a fast stretch. */
  const stepSamplesRef = useRef<StepSample[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const endingRef = useRef(false);
  const endTimeRef = useRef<Date | null>(null);
  /** The GPS result read when the pass ended (and its fast steps per day), kept for a retried save. */
  const endGpsRef = useRef<(PassGpsResult & { fastSteps?: Record<string, number> }) | null>(null);
  /** The running pass's id, set at once (state updates come later). */
  const passIdRef = useRef<string | null>(null);

  const { profile } = useAuth();
  const navigate = useNavigate();
  const { formula } = useMovementFormula();
  const {
    challenges, ready: challengesReady, loading: challengesLoading, refresh: refreshChallenges, claims, claimsReady,
  } = useMovementChallenges();
  const [claiming, setClaiming] = useState<string | null>(null);
  // Hämta: the done challenge's minutes reach the balance now (Lovable prompt 13).
  const claimChallenge = async (claim: { id: string; periodStart: string; title?: string }) => {
    if (claiming) return;
    setClaiming(claimKey(claim));
    try {
      const result = await claimMovementChallenge(claim);
      if (result.already) toast("Minuterna är redan hämtade.");
      else if (result.added >= result.minutes) toast.success(`+${result.added} min skärmtid`, { description: `Du har ${result.balance} min.` });
      else if (result.added > 0) toast.success(`+${result.added} min skärmtid`, { description: "Mer får inte plats i dag, din förälders max per dag är nådd." });
      else toast("Dagens max är nådd", { description: "Din förälder har satt ett max per dag, så minuterna fick inte plats." });
    } catch (error) {
      if (error instanceof ClaimExpiredError) toast.error("Tiden för att hämta har gått ut.", { description: "Minuterna kan hämtas i 48 timmar." });
      else {
        console.error("Error claiming challenge:", error);
        toast.error("Kunde inte hämta minuterna. Försök igen.");
      }
    } finally {
      setClaiming(null);
      refreshChallenges();
    }
  };
  // Pinned challenges stay pinned after the pass ends, until the child unpins them.
  const { pinned, toggle: togglePin } = usePinnedChallenges(profile?.id);

  // Live estimate with the same rules as the database: steps count as far as the GPS distance allows,
  // and steps taken faster than 25 km/h (a car, a bus) count not at all.
  const gpsRunning = gps.status === "running";
  const liveFastSteps = gpsRunning ? Math.min(passData.steps, stepsInStretches(stepSamplesRef.current, fastStretches)) : 0;
  const countedSteps = passData.steps - liveFastSteps;
  const tooFast = gpsRunning && movingTooFast(fastStretches, Date.now());
  const livePass = verifiedPass(countedSteps, gpsRunning ? (gps.meters ?? 0) : null, null);
  const earnedMinutes = passMinutes(formula, livePass);
  // The minutes grow faster the longer the pass goes on, so the next minute needs fewer steps.
  const nextMinute = nextPassMinute(formula, livePass);
  const rate = passRate(passPoints(formula, livePass));
  const passMeters = gpsRunning ? livePass.meters : 0;

  // A challenge that reaches 100 % during the pass is announced once (pinned or not).
  const announced = useRef(new Set<string>());
  useEffect(() => {
    announced.current = new Set();
  }, [session?.id]);
  useEffect(() => {
    if (view !== "active") return;
    for (const challenge of completedByPass(challenges, passMeters)) {
      if (announced.current.has(challenge.id)) continue;
      announced.current.add(challenge.id);
      toast.success(`Utmaning avklarad: ${challenge.title}`, {
        description: claimsReady ? `Hämta ${challenge.rewardMinutes} min under Utmaningar när passet är sparat.` : `+${challenge.rewardMinutes} min när passet sparas.`,
      });
    }
  }, [view, challenges, passMeters, claimsReady]);

  const loadHistory = useCallback(async () => {
    if (!profile) return;
    const { data } = await supabase
      .from("activity_logs")
      .select("*")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(10);
    if (data) setPassHistory(data);
  }, [profile]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!profile?.id) return;
    let cancelled = false;
    void loadTaskProgressToday(profile.id).then((progress) => { if (!cancelled) setTaskProgress(progress); });
    void loadMemoryStatus().then((status) => { if (!cancelled) setMemoryStatus(status); });
    void loadTaskSettings(profile.id).then((settings) => {
      if (cancelled) return;
      setBoostedSubjects(settings.boosted);
      setLockedLevel(settings.lockedLevel);
    });
    return () => { cancelled = true; };
  }, [profile?.id, taskSettingsVersion]);
  const playLevel: Level = lockedLevel ?? taskLevel;
  // Frågesport is played on the level for the child's age, unless a parent locked one.
  const quizLevel: Level = lockedLevel ?? levelForAge(formula.age);
  const memoryDay = stockholmDay();
  const todayExercise = exerciseForDay(memoryDay);

  const changeTaskLevel = (level: Level) => {
    setTaskLevel(level);
    try { localStorage.setItem(TASK_LEVEL_KEY, String(level)); } catch { /* the level is only remembered when storage works */ }
  };

  // Ask for HealthKit access up front so the start button can explain a missing permission.
  useEffect(() => {
    let cancelled = false;
    void healthKitService.requestAuthorization()
      .then((granted) => { if (!cancelled) setHasPermission(granted); })
      .catch(() => { if (!cancelled) setHasPermission(false); });
    return () => {
      cancelled = true;
    };
  }, []);

  // Timer for elapsed time
  useEffect(() => {
    if (isActive) {
      timerRef.current = setInterval(() => {
        if (session) setElapsedSeconds(Math.floor((Date.now() - session.startTime.getTime()) / 1000));
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isActive, session]);

  // GPS distance while the pass runs (the GPS itself keeps measuring with the screen off).
  useEffect(() => {
    if (!isActive || !session || saving || !gpsRunning) return;
    return watchPassDistance(session.id, (meters, running, fast) => {
      if (endingRef.current) return;
      setGps({ status: running ? "running" : "off", meters });
      setFastStretches(fast ?? []);
    });
  }, [isActive, session, saving, gpsRunning]);

  // Leaving the screen, closing GameRun or restarting the phone does not end a pass: only "Avsluta pass"
  // does. Its GPS and the lock screen go on, and this screen continues it when it opens again.

  // The lock screen counts the minutes from the phone's own steps and GPS; the app adds the steps to
  // leave out (too fast) and its own count, at most every 2 seconds.
  const liveSentRef = useRef(0);
  useEffect(() => {
    if (!isActive || !session || saving) return;
    const now = Date.now();
    if (now - liveSentRef.current < 2000) return;
    liveSentRef.current = now;
    void updatePassLive(session.id, { steps: passData.steps, fastSteps: liveFastSteps });
  }, [isActive, session, saving, passData.steps, liveFastSteps]);

  // Replace cumulative session samples; never add a polled total again.
  useEffect(() => {
    if (!isActive || !session || saving) return;
    return watchPassData(
      session,
      (data) => {
        if (endingRef.current) return;
        stepSamplesRef.current = addStepSample(stepSamplesRef.current, Date.now(), data.steps);
        setPassData(data);
        setSyncError(false);
      },
      () => setSyncError(true),
    );
  }, [isActive, session, saving]);

  // The pass on the lock screen, with the balance once it is read. On Android it first asks for
  // notifications (needed there for the lock screen); `force` asks again after "Tillåt notiser".
  const showOnLockScreen = useCallback(async (id: string, startTime: Date, force = false) => {
    await preparePassLive(force);
    const [status, balance] = await Promise.all([
      startPassLive({
        sessionId: id,
        startedAt: startTime.getTime(),
        balance: null,
        stepsPerMinute: formula.stepsPerMinute,
        minutesPerKm: formula.minutesPerKm,
      }),
      profile ? loadBalance(profile.id) : Promise.resolve(null),
    ]);
    if (passIdRef.current !== id) return;
    setLiveStatus(status);
    if (status === "shown" && balance !== null) await updatePassLive(id, { balance });
  }, [formula.stepsPerMinute, formula.minutesPerKm, profile]);

  // Runs a pass: a new one, or one that was running when this screen (or GameRun) was closed.
  const beginPass = useCallback((id: string, startTime: Date) => {
    passIdRef.current = id;
    stepSamplesRef.current = [{ at: startTime.getTime(), steps: 0 }];
    setFastStretches([]);
    setSession({ id, startTime });
    endTimeRef.current = null;
    endGpsRef.current = null;
    setGps({ status: "starting", meters: null });
    setLiveStatus(null);
    void showOnLockScreen(id, startTime);
    // GPS starts alongside (it may ask for location first); the pass runs either way. A pass that is
    // continued gets the distance the phone saved for it.
    void startPassDistance(id).then((status) => {
      if (passIdRef.current !== id) return;
      setGps((current) => ({ status, meters: status === "running" ? (current.meters ?? 0) : null }));
    });
    setPassData({ steps: 0, distance: 0, activeMinutes: 0 });
    setSyncError(false);
    setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startTime.getTime()) / 1000)));
    setIsActive(true);
    setView("active");
  }, [showOnLockScreen]);

  // A pass that was running when GameRun or this screen was closed goes on where it was.
  const resumedRef = useRef(false);
  useEffect(() => {
    if (!profile?.id || resumedRef.current || passIdRef.current) return;
    resumedRef.current = true;
    const saved = loadActivePass(profile.id);
    if (saved) beginPass(saved.id, new Date(saved.startedAt));
  }, [profile?.id, beginPass]);

  // One tap starts the pass: no separate "ready" screen.
  const handleStart = useCallback(async () => {
    if (starting || session) return;
    setStarting(true);
    try {
      if (!hasPermission) {
        const granted = await healthKitService.requestAuthorization({ prompt: true });
        setHasPermission(granted);
        if (!granted) {
          toast.error(`Tillåt åtkomst till ${healthAppName()} för att starta.`);
          return;
        }
      }

      const id = crypto.randomUUID();
      const startTime = new Date();
      if (profile) saveActivePass(profile.id, { id, startedAt: startTime.getTime() });
      beginPass(id, startTime);
    } catch {
      toast.error("Kunde inte starta passet. Försök igen.");
    } finally {
      setStarting(false);
    }
  }, [hasPermission, starting, session, profile, beginPass]);

  const handleEnd = useCallback(async () => {
    if (!session || !profile || endingRef.current) return;
    endingRef.current = true;
    setSaving(true);
    endTimeRef.current ??= new Date();

    try {
      // The GPS stops at the first tap; a retried save sends the same distance.
      endGpsRef.current ??= await stopPassDistance(session.id);
      const gpsMeters = endGpsRef.current.meters;
      // Read once more at the fixed end time so the last received steps are included.
      const finalData = await healthKitService.getPassData(session.startTime, endTimeRef.current);
      setPassData(finalData);
      const seconds = Math.floor((endTimeRef.current.getTime() - session.startTime.getTime()) / 1000);
      // Steps taken faster than 25 km/h earn nothing: they leave the pass, and are remembered for the
      // day so Hem leaves them out of the everyday steps too (even if this save fails).
      endGpsRef.current.fastSteps ??= await fastStepsByDay(
        endGpsRef.current.fast,
        { start: session.startTime, end: endTimeRef.current },
        (start, end) => healthKitService.getStepsBetween(start, end),
      );
      recordFastSteps(profile.id, session.id, endGpsRef.current.fastSteps);
      const fastSteps = Math.min(finalData.steps, Object.values(endGpsRef.current.fastSteps).reduce((sum, steps) => sum + steps, 0));
      const passSteps = finalData.steps - fastSteps;
      const saved = await completeStepPass({
        id: session.id,
        startedAt: session.startTime,
        endedAt: endTimeRef.current,
        day: localDay(session.startTime),
        steps: passSteps,
        distance: finalData.distance,
        activeMinutes: finalData.activeMinutes,
        gpsMeters,
      });
      // The lock screen shows the result for a while.
      void endPassLive(session.id, { minutes: saved.earnedMinutes + saved.challengeMinutes, balance: saved.balance });
      // A finished pass: no reminder to move today.
      if (profile?.id) markMovedToday(profile.id);

      setResult({
        minutes: saved.earnedMinutes + saved.challengeMinutes,
        balance: saved.balance,
        steps: finalData.steps,
        distance: gpsMeters ?? finalData.distance,
        seconds,
        gpsMeters,
        verifiedSteps: verifiedPass(passSteps, gpsMeters, seconds).steps,
        fastSteps,
        challenges: saved.challenges,
      });
      passIdRef.current = null;
      clearActivePass(profile.id);
      refreshChallenges();
      setSession(null);
      setIsActive(false);
      setElapsedSeconds(0);
      setView("done");
      void loadHistory();
    } catch (error) {
      console.error("Error saving pass:", error);
      toast.error("Kunde inte spara passet. Försök igen.");
    } finally {
      endingRef.current = false;
      setSaving(false);
    }
  }, [session, profile, loadHistory, refreshChallenges]);

  // "Avsluta pass" on the lock screen opened GameRun: end and save this pass as with the button.
  const endRef = useRef(handleEnd);
  useEffect(() => {
    endRef.current = handleEnd;
  }, [handleEnd]);
  useEffect(
    () =>
      onPassEndRequested((id) => {
        const running = passIdRef.current;
        if (!running || (id && id !== running)) return;
        void endRef.current();
      }),
    [],
  );

  // Opened from "Avsluta pass" on the lock screen while another screen was shown (PassEndBridge).
  const endAskedRef = useRef<string | null>(null);
  const askedToEnd = searchParams.get("avsluta");
  useEffect(() => {
    if (!askedToEnd || !session || askedToEnd !== session.id || endAskedRef.current === askedToEnd) return;
    endAskedRef.current = askedToEnd;
    void endRef.current();
  }, [askedToEnd, session]);

  // Minnesträning: the day's exercise in focus mode.
  if (memoryOpen) {
    return (
      <MemorySession
        key={memoryDay}
        exercise={todayExercise}
        recordBefore={memoryStatus?.record ?? 0}
        attemptsBefore={memoryStatus?.plays ?? 0}
        onExit={() => { setMemoryOpen(false); setTaskSettingsVersion((version) => version + 1); }}
        onAttempt={() => setMemoryStatus((status) => ({
          record: status?.record ?? 0,
          todayMinutes: status?.todayMinutes ?? 0,
          plays: (status?.plays ?? 0) + 1,
          best: status?.best ?? {},
        }))}
        onSaved={(saved) => setMemoryStatus((status) => ({
          record: saved.record,
          todayMinutes: saved.todayMinutes,
          plays: Math.max(status?.plays ?? 0, saved.plays ?? 0),
          best: { ...(status?.best ?? {}), [todayExercise]: Math.max(status?.best[todayExercise] ?? 0, saved.sequences) },
        }))}
      />
    );
  }

  // A round of tasks: focus mode like an active pass.
  if (taskSubject) {
    const level = taskSubject === "fragesport" ? quizLevel : playLevel;
    return (
      <TaskSession
        key={`${taskSubject}-${level}`}
        subject={taskSubject}
        level={level}
        onExit={() => { setTaskSubject(null); setTaskSettingsVersion((version) => version + 1); }}
        rate={minutesPerCorrect(boostedSubjects.includes(taskSubject))}
        onSaved={(saved) => setTaskProgress({ minutes: saved.todayMinutes, answers: saved.todayAnswers })}
        onHome={() => navigate("/child")}
      />
    );
  }

  // Active pass: focus mode without navigation, one big number that matters (+minutes).
  if (view === "active") {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <header className="header-safe px-5">
          <h1 className="mx-auto flex h-8 w-fit max-w-lg items-center justify-center gap-2 rounded-full border border-border bg-muted px-3.5 font-body text-[13px] font-semibold text-primary">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-40 motion-reduce:hidden" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
            </span>
            {saving ? "Sparar passet…" : gps.status === "running" ? "Pass pågår · GPS på" : "Pass pågår"}
          </h1>
        </header>

        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pt-6">
          <p className="text-center font-display text-7xl font-bold tracking-tight tabular-nums text-foreground" aria-label="Tid">
            {formatTime(elapsedSeconds)}
          </p>

          {tooFast && (
            <p role="status" className="mt-6 flex items-start gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-left text-sm">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
              <span>
                <span className="block font-semibold text-foreground">Du rör dig snabbare än {MAX_PASS_KMH} km/h</span>
                <span className="block text-muted-foreground">Sträcka och steg räknas inte förrän du saktar ner.</span>
              </span>
            </p>
          )}

          {liveStatus && session && (() => {
            const help = passLiveHelp(liveStatus);
            if (!help) return null;
            return (
              <div role="status" className="mt-6 rounded-2xl border border-border bg-muted p-4 text-left text-sm">
                <p className="font-semibold text-foreground">Passet syns inte på låsskärmen</p>
                <p className="mt-1 text-muted-foreground">{help.text}</p>
                {help.allow && (
                  <Button variant="outline" className="mt-3 h-10" onClick={() => void showOnLockScreen(session.id, session.startTime, true)}>
                    Tillåt notiser
                  </Button>
                )}
              </div>
            );
          })()}

          {gps.status === "running" || gps.status === "starting" ? (
            <section className="card-metal mt-8 rounded-3xl p-6 text-center">
              <p className="text-sm font-semibold text-muted-foreground">Intjänat hittills</p>
              <p className="mt-1 font-display text-6xl font-bold tabular-nums text-reward">
                +<span aria-label="Intjänade minuter">{earnedMinutes}</span>
                <span className="ml-2 text-2xl">min</span>
              </p>
              <div
                className="mt-5 h-2.5 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-label="Mot nästa minut"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(nextMinute.share * 100)}
              >
                <motion.div
                  className="progress-fill h-full rounded-full"
                  animate={{ width: `${nextMinute.share * 100}%` }}
                />
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                {gps.status === "starting" ? "Startar GPS…" : `Nästa minut om ${nextMinute.steps} steg framåt`}
              </p>
              {gpsRunning && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {rate >= 4 ? "Högsta takten: varje steg ger" : "Varje steg ger mer ju längre du rör dig. Nu"}{" "}
                  <span aria-label={`${formatRate(rate)} gånger så mycket som i början`} className="font-semibold tabular-nums text-reward">
                    ×{formatRate(rate)}
                  </span>
                </p>
              )}
              {gpsRunning && countedSteps - livePass.steps >= formula.stepsPerMinute && (
                <p className="mt-1 text-xs text-muted-foreground">Steg utan sträcka räknas som vardagssteg.</p>
              )}
            </section>
          ) : (
            <section role="status" className="mt-8 rounded-3xl border border-border bg-card p-6 text-center">
              <p className="text-sm font-semibold text-muted-foreground">Ingen GPS</p>
              <p className="mt-2 text-sm text-foreground">{NO_GPS_TEXT[gps.status]}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                Stegen räknas som vardagssteg. {describeDailyCap(formula)}.
              </p>
            </section>
          )}

          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-border bg-muted/70 px-4 py-3.5">
              <dt className="text-[13px] text-muted-foreground">Steg</dt>
              <dd aria-label="Steg under passet" className="mt-1 font-display text-2xl font-bold tabular-nums">
                {passData.steps.toLocaleString("sv-SE")}
              </dd>
            </div>
            <div className="rounded-2xl border border-border bg-muted/70 px-4 py-3.5">
              <dt className="text-[13px] text-muted-foreground">{gpsRunning ? "Sträcka (GPS)" : "Distans"}</dt>
              <dd aria-label="Distans under passet" className="mt-1 font-display text-2xl font-bold tabular-nums">
                {formatPassDistance(gpsRunning ? (gps.meters ?? 0) : passData.distance)}
              </dd>
            </div>
          </dl>

          <div className="mt-6">
            <PassChallenges
              challenges={challenges}
              ready={challengesReady}
              loading={challengesLoading}
              passMeters={passMeters}
              pinned={pinned}
              onTogglePin={togglePin}
              claimsReady={claimsReady}
            />
          </div>

          {syncError && <p role="status" className="mt-4 text-center text-sm text-destructive">Kunde inte synka med {healthAppName()}. Försöker igen…</p>}

          <div className="mt-auto pt-8 bottom-bar-safe">
            <Button
              onClick={handleEnd}
              disabled={saving}
              className="h-14 w-full rounded-2xl font-display text-base font-bold"
            >
              <Square className="h-4 w-4 fill-current" />
              {saving ? "Sparar…" : "Avsluta pass"}
            </Button>
            <p className="mt-3 text-center text-xs text-muted-foreground">Steg från {healthAppName()} kan komma med lite fördröjning.</p>
          </div>
        </main>
      </div>
    );
  }

  // Pass result: the reward moment gets its own screen instead of a toast.
  if (view === "done" && result) {
    const earnedAny = result.minutes > 0;
    const unverified = result.steps - result.fastSteps - result.verifiedSteps;
    const fastNote = result.fastSteps > 0
      ? `${result.fastSteps.toLocaleString("sv-SE")} steg när du åkte snabbare än ${MAX_PASS_KMH} km/h räknas inte.`
      : undefined;
    const stepNote = result.gpsMeters === null
      ? "Passet hade ingen GPS, så stegen räknas som vardagssteg när du öppnar Hem."
      : unverified >= formula.stepsPerMinute
        ? `${unverified.toLocaleString("sv-SE")} steg utan sträcka räknas som vardagssteg när du öppnar Hem.`
        : earnedAny ? undefined : `Gå minst ${nextPassMinute(formula, { steps: 0, meters: 0 }).steps} steg framåt för att tjäna den första minuten.`;
    const note = [fastNote, stepNote].filter(Boolean).join(" ") || undefined;
    return (
      <RewardScreen
        title={earnedAny ? "Bra jobbat!" : "Passet är sparat"}
        minutes={result.minutes}
        details={`${result.steps.toLocaleString("sv-SE")} steg · ${formatPassDistance(result.distance)} · ${formatTime(result.seconds)}`}
        note={note}
        extra={result.challenges.length > 0 && (
          <ul className="mt-5 w-full space-y-2" aria-label="Klara utmaningar">
            {result.challenges.map((challenge) => (
              <li key={challenge.id} className="flex items-center justify-between gap-3 rounded-2xl border border-reward/30 bg-reward/10 px-4 py-3 text-left">
                <span className="flex min-w-0 items-center gap-2 font-semibold">
                  <Trophy className="h-4 w-4 shrink-0 text-reward" aria-hidden="true" />
                  Utmaning klar: {challenge.title}
                </span>
                <span className="shrink-0 font-display font-bold tabular-nums text-reward">
                  {challenge.claim ? `${challenge.minutes} min att hämta` : `+${challenge.minutes} min`}
                </span>
              </li>
            ))}
            {result.challenges.some((challenge) => challenge.claim) && (
              <li className="px-1 text-center text-sm text-muted-foreground">Tryck på Hämta under Utmaningar på Tjäna för att få minuterna.</li>
            )}
          </ul>
        )}
        balance={result.balance}
        primary={{ label: "Till min skärmtid", onClick: () => navigate("/child") }}
        secondary={{ label: "Klar", onClick: () => { setResult(null); setView("home"); } }}
      />
    );
  }

  // Tjäna: choose how to earn — Rörelse (physical) or Uppgifter (cognitive).
  const today = localDay(new Date());
  const earnedToday = passHistory
    .filter((log) => log.logged_at === today)
    .reduce((sum, log) => sum + log.screen_time_earned, 0);

  return (
    <AppScreen title="Tjäna tid">
      <Tabs value={part} onValueChange={(value) => setPart(value as EarnPart)}>
        <TabsList aria-label="Välj hur du vill tjäna tid" className="grid h-auto w-full grid-cols-2 rounded-2xl bg-muted p-1">
          <TabsTrigger value="rorelse" className="h-11 gap-2 rounded-xl text-sm font-semibold data-[state=active]:bg-card">
            <Footprints className="h-4 w-4" aria-hidden="true" />
            Rörelse
          </TabsTrigger>
          <TabsTrigger value="uppgifter" className="h-11 gap-2 rounded-xl text-sm font-semibold data-[state=active]:bg-card">
            <Brain className="h-4 w-4" aria-hidden="true" />
            Uppgifter
          </TabsTrigger>
        </TabsList>

        <TabsContent value="rorelse" className="mt-6 space-y-7">
          {hasPermission === false && (
            <p role="status" className="flex items-start gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
              Pass kräver GameRun-appen på telefonen och att GameRun får läsa steg i {healthAppName()}.
            </p>
          )}

          <section className="card-navy rounded-3xl p-5">
            <div className="flex items-center gap-3">
              <span className="icon-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
                <Footprints className="h-6 w-6" aria-hidden="true" />
              </span>
              <h2 className="font-display text-lg font-bold text-white">Gå eller spring</h2>
            </div>
            <Button variant="ghost" onClick={handleStart} disabled={starting} className="mt-5 h-14 w-full rounded-2xl bg-white font-display text-base font-bold text-primary hover:bg-white/90 hover:text-primary dark:bg-primary dark:text-primary-foreground">
              <Play className="h-5 w-5" />
              {starting ? "Startar…" : "Starta pass"}
            </Button>
          </section>

          <ChallengeList
            challenges={challenges}
            ready={challengesReady}
            loading={challengesLoading}
            pinned={pinned}
            onTogglePin={togglePin}
            claims={claims}
            claimsReady={claimsReady}
            onClaim={(claim) => void claimChallenge(claim)}
            claiming={claiming}
          />

          <section aria-labelledby="history-heading" className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="history-heading" className="font-display text-lg font-semibold">Senaste dagarna</h2>
              <p className="text-sm text-muted-foreground">
                Idag <span className="font-semibold text-reward">+{earnedToday} min</span>
              </p>
            </div>
            {passHistory.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                Inga pass ännu. Starta ditt första!
              </p>
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {passHistory.slice(0, 5).map((log) => (
                  <li key={log.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold">{formatLogDay(log.logged_at, today)}</p>
                      <p className="text-xs text-muted-foreground">
                        {(log.steps ?? 0).toLocaleString("sv-SE")} steg · {formatPassDistance(log.distance_meters)}
                      </p>
                    </div>
                    <p className="font-display font-bold tabular-nums text-reward">+{log.screen_time_earned} min</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <ActivitySummary onSync={() => {}} />
        </TabsContent>

        <TabsContent value="uppgifter" className="mt-6">
          <TaskPicker
            level={playLevel}
            lockedLevel={lockedLevel}
            onLevelChange={changeTaskLevel}
            progress={taskProgress}
            boosted={boostedSubjects}
            onStart={setTaskSubject}
            quizLevel={quizLevel}
            memory={{ title: EXERCISE_INFO[todayExercise].title, record: memoryStatus?.record ?? 0, minutes: memoryStatus?.todayMinutes ?? 0, plays: memoryStatus?.plays ?? 0 }}
            onStartMemory={() => setMemoryOpen(true)}
          />
        </TabsContent>
      </Tabs>
    </AppScreen>
  );
}
