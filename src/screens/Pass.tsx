// @ts-nocheck -- imported code written for a looser TypeScript config
import { useState, useEffect, useCallback, useRef } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { formatPassDistance } from "@/lib/pass-metrics";
import { describeDailyCap, describeExample, describeKm, describeSteps, nextPassMinute, passMinutes, passPoints, passRate, verifiedPass } from "@/lib/movement-formula";
import { useMovementFormula } from "@/hooks/useMovementFormula";
import { completeStepPass } from "@/lib/step-rewards";
import { AlertTriangle, Brain, Footprints, Play, Square, Trophy } from "lucide-react";
import { useNavigate, useSearchParams } from "@/lib/router-compat";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { markMovedToday } from "@/lib/notifications";
import { healthKitService } from "@/services/healthKit";
import { startPassDistance, stopPassDistance, watchPassData, watchPassDistance, type PassGpsStatus } from "@/services/passTracking";
import { supabase } from "@/integrations/supabase/client";
import { AppScreen } from "@/components/layout/AppScreen";
import { ActivitySummary } from "@/components/home/ActivitySummary";
import { RewardScreen } from "@/components/RewardScreen";
import { ChallengeList, PassChallenges } from "@/components/challenges/ChallengeList";
import { useMovementChallenges } from "@/hooks/useMovementChallenges";
import { completedByPass } from "@/lib/movement-challenges";
import { usePinnedChallenges } from "@/lib/pinned-challenges";
import { TaskPicker } from "@/components/tasks/TaskPicker";
import { TaskSession } from "@/components/tasks/TaskSession";
import { loadTaskProgressToday, loadTaskSettings, minutesPerCorrect, type TaskProgress } from "@/lib/tasks/rewards";
import type { Level, Subject } from "@/lib/tasks/questions";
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
  /** Challenges this pass completed, with their reward minutes (included in minutes). */
  challenges: { id: string; title: string; minutes: number }[];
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
  // A level a parent locked the tasks to; the child's own choice applies when there is none.
  const [lockedLevel, setLockedLevel] = useState<Level | null>(null);
  const [taskSettingsVersion, setTaskSettingsVersion] = useState(0);
  const [gps, setGps] = useState<{ status: PassGpsStatus | "starting"; meters: number | null }>({ status: "starting", meters: null });
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const endingRef = useRef(false);
  const endTimeRef = useRef<Date | null>(null);
  /** The GPS distance read when the pass ended, kept for a retried save. */
  const endGpsRef = useRef<{ meters: number | null } | null>(null);
  /** The running pass's id, set at once (state updates come later). */
  const passIdRef = useRef<string | null>(null);

  const { profile } = useAuth();
  const navigate = useNavigate();
  const { formula } = useMovementFormula();
  const { challenges, ready: challengesReady, loading: challengesLoading, refresh: refreshChallenges } = useMovementChallenges();
  // Pinned challenges stay pinned after the pass ends, until the child unpins them.
  const { pinned, toggle: togglePin } = usePinnedChallenges(profile?.id);

  // Live estimate with the same rules as the database: steps count as far as the GPS distance allows.
  const gpsRunning = gps.status === "running";
  const livePass = verifiedPass(passData.steps, gpsRunning ? (gps.meters ?? 0) : null, null);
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
      toast.success(`Utmaning avklarad: ${challenge.title}`, { description: `+${challenge.rewardMinutes} min när passet sparas.` });
    }
  }, [view, challenges, passMeters]);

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
    void loadTaskSettings(profile.id).then((settings) => {
      if (cancelled) return;
      setBoostedSubjects(settings.boosted);
      setLockedLevel(settings.lockedLevel);
    });
    return () => { cancelled = true; };
  }, [profile?.id, taskSettingsVersion]);
  const playLevel: Level = lockedLevel ?? taskLevel;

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
    return watchPassDistance(session.id, (meters, running) => {
      if (endingRef.current) return;
      setGps({ status: running ? "running" : "off", meters });
    });
  }, [isActive, session, saving, gpsRunning]);

  // Leaving the screen ends a pass that was not saved: stop its GPS (and its notification).
  useEffect(() => () => {
    if (passIdRef.current) void stopPassDistance(passIdRef.current);
  }, []);

  // Replace cumulative session samples; never add a polled total again.
  useEffect(() => {
    if (!isActive || !session || saving) return;
    return watchPassData(
      session,
      (data) => { if (!endingRef.current) { setPassData(data); setSyncError(false); } },
      () => setSyncError(true),
    );
  }, [isActive, session, saving]);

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
      passIdRef.current = id;
      setSession({ id, startTime: new Date() });
      endTimeRef.current = null;
      endGpsRef.current = null;
      setGps({ status: "starting", meters: null });
      // GPS starts alongside (it may ask for location first); the pass runs either way.
      void startPassDistance(id).then((status) => {
        if (passIdRef.current !== id) {
          if (status === "running") void stopPassDistance(id);
          return;
        }
        setGps({ status, meters: status === "running" ? 0 : null });
      });
      setPassData({ steps: 0, distance: 0, activeMinutes: 0 });
      setSyncError(false);
      setElapsedSeconds(0);
      setIsActive(true);
      setView("active");
    } catch {
      toast.error("Kunde inte starta passet. Försök igen.");
    } finally {
      setStarting(false);
    }
  }, [hasPermission, starting, session]);

  const handleEnd = useCallback(async () => {
    if (!session || !profile || endingRef.current) return;
    endingRef.current = true;
    setSaving(true);
    endTimeRef.current ??= new Date();

    try {
      // The GPS stops at the first tap; a retried save sends the same distance.
      endGpsRef.current ??= { meters: await stopPassDistance(session.id) };
      const gpsMeters = endGpsRef.current.meters;
      // Read once more at the fixed end time so the last received steps are included.
      const finalData = await healthKitService.getPassData(session.startTime, endTimeRef.current);
      setPassData(finalData);
      const seconds = Math.floor((endTimeRef.current.getTime() - session.startTime.getTime()) / 1000);
      const saved = await completeStepPass({
        id: session.id,
        startedAt: session.startTime,
        endedAt: endTimeRef.current,
        day: localDay(session.startTime),
        steps: finalData.steps,
        distance: finalData.distance,
        activeMinutes: finalData.activeMinutes,
        gpsMeters,
      });
      // A finished pass: no reminder to move today.
      if (profile?.id) markMovedToday(profile.id);

      setResult({
        minutes: saved.earnedMinutes + saved.challengeMinutes,
        balance: saved.balance,
        steps: finalData.steps,
        distance: gpsMeters ?? finalData.distance,
        seconds,
        gpsMeters,
        verifiedSteps: verifiedPass(finalData.steps, gpsMeters, seconds).steps,
        challenges: saved.challenges,
      });
      passIdRef.current = null;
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

  // A round of tasks: focus mode like an active pass.
  if (taskSubject) {
    return (
      <TaskSession
        key={`${taskSubject}-${playLevel}`}
        subject={taskSubject}
        level={playLevel}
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
          <h1 className="mx-auto flex max-w-lg items-center justify-center gap-2 font-body text-sm font-semibold text-reward">
            <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-reward opacity-60 motion-reduce:hidden" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-reward" />
            </span>
            {saving ? "Sparar passet…" : "Pass pågår"}
          </h1>
        </header>

        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pt-6">
          <p className="text-center font-display text-6xl font-bold tabular-nums text-foreground" aria-label="Tid">
            {formatTime(elapsedSeconds)}
          </p>

          {gps.status === "running" || gps.status === "starting" ? (
            <section className="mt-8 rounded-3xl border border-reward/30 bg-reward/10 p-6 text-center">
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
                  className="h-full rounded-full bg-reward"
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
              {gpsRunning && passData.steps - livePass.steps >= formula.stepsPerMinute && (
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
            <div className="rounded-2xl border border-border bg-card p-4 text-center">
              <dt className="text-xs font-semibold text-muted-foreground">Steg</dt>
              <dd aria-label="Steg under passet" className="mt-1 font-display text-2xl font-bold tabular-nums">
                {passData.steps.toLocaleString("sv-SE")}
              </dd>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 text-center">
              <dt className="text-xs font-semibold text-muted-foreground">{gpsRunning ? "Sträcka (GPS)" : "Distans"}</dt>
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
            />
          </div>

          {syncError && <p role="status" className="mt-4 text-center text-sm text-destructive">Kunde inte synka med {healthAppName()}. Försöker igen…</p>}

          <div className="mt-auto pt-8 bottom-bar-safe">
            <Button
              onClick={handleEnd}
              disabled={saving}
              variant="destructive"
              className="h-14 w-full font-display text-base font-bold"
            >
              <Square className="h-5 w-5" />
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
    const unverified = result.steps - result.verifiedSteps;
    const note = result.gpsMeters === null
      ? "Passet hade ingen GPS, så stegen räknas som vardagssteg när du öppnar Hem."
      : unverified >= formula.stepsPerMinute
        ? `${unverified.toLocaleString("sv-SE")} steg utan sträcka räknas som vardagssteg när du öppnar Hem.`
        : earnedAny ? undefined : `Gå minst ${nextPassMinute(formula, { steps: 0, meters: 0 }).steps} steg framåt för att tjäna den första minuten.`;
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
                <span className="shrink-0 font-display font-bold tabular-nums text-reward">+{challenge.minutes} min</span>
              </li>
            ))}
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

          <section className="rounded-3xl border border-reward/30 bg-reward/10 p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-reward text-reward-foreground">
                <Footprints className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold">Gå eller spring</h2>
                <p className="text-sm text-muted-foreground">{describeSteps(formula)} · {describeKm(formula)}</p>
              </div>
            </div>
            <p className="mt-4 text-sm text-foreground">
              Ju längre passet pågår, desto mer ger varje steg: {describeExample(formula)}.
            </p>
            <Button variant="reward" onClick={handleStart} disabled={starting} className="mt-5 h-14 w-full font-display text-base font-bold">
              <Play className="h-5 w-5" />
              {starting ? "Startar…" : "Starta pass"}
            </Button>
            <p className="mt-3 text-center text-xs text-muted-foreground">
              Sträckan mäts med GPS, så passet räknas när du rör dig framåt. {describeDailyCap(formula)}; de läggs till när du öppnar Hem.
            </p>
          </section>

          <ChallengeList challenges={challenges} ready={challengesReady} loading={challengesLoading} pinned={pinned} onTogglePin={togglePin} />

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
          <TaskPicker level={playLevel} lockedLevel={lockedLevel} onLevelChange={changeTaskLevel} progress={taskProgress} boosted={boostedSubjects} onStart={setTaskSubject} />
        </TabsContent>
      </Tabs>
    </AppScreen>
  );
}
