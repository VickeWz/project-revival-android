import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "@/lib/router-compat";
import { describeDowntime, type DowntimeRow } from "@/lib/device-rules";
import { useActivityGoal } from "@/hooks/useActivityGoal";
import { ActivityGoalModal } from "@/components/settings/ActivityGoalModal";
import { format, subDays } from "date-fns";
import { sv } from "date-fns/locale";
import { ChevronRight, CirclePlus, Loader2, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { AppScreen } from "@/components/layout/AppScreen";
import { Initial } from "@/components/Initial";
import { UnlockStatus } from "@/components/parent/UnlockStatus";
import { DeviceChangeCode } from "@/components/parent/DeviceChangeCode";
import { DailyScreenTimeCard } from "@/components/parent/DailyScreenTimeCard";
import { MovementLevelCard } from "@/components/parent/MovementLevelCard";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useMovementFormula } from "@/hooks/useMovementFormula";
import { MOVEMENT_LEVEL_NAMES, movementLevel } from "@/lib/movement-formula";
import {
  formatDailyLevel,
  loadScreenTimeSettings,
  type ScreenTimeSettings,
} from "@/lib/daily-screen-time";
import { loadChildDevice, type ChildDevice } from "@/lib/device-binding";
import { LEVELS, SUBJECTS, type Level, type Subject } from "@/lib/tasks/questions";
import { DeleteAccount } from "@/components/settings/DeleteAccount";
import { genitive } from "@/lib/account";
import { ChildAgeRow } from "@/components/parent/ChildAgeRow";
import { TaskBoostCard } from "@/components/parent/TaskBoostCard";
import { ChildDeviceRow } from "@/components/parent/ChildDeviceRow";
import { formatPassDistance } from "@/lib/pass-metrics";
import { cn } from "@/lib/utils";
import { localDay, useChildWeek, type LinkedChild } from "@/hooks/useParentOverview";

interface ChildDetailProps {
  child: LinkedChild;
  refreshKey: number;
  onBack: () => void;
  onGive: () => void;
  onRemove: () => void;
  /** After the parent deleted the child's account. */
  onDeleted: () => void;
}

/** One child for the parent: balance and giving time, today, the last seven days and the rules. */
export function ChildDetail({
  child,
  refreshKey,
  onBack,
  onGive,
  onRemove,
  onDeleted,
}: ChildDetailProps) {
  const {
    dailyStepGoal,
    updateGoal,
    loading: goalLoading,
    error: goalError,
  } = useActivityGoal(child.id);
  const [goalOpen, setGoalOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const navigate = useNavigate();
  const { profile } = useAuth();
  // This parent's own downtime schedule and limits for the child (RLS shows only their own rows).
  const [rules, setRules] = useState<{ downtime: DowntimeRow | null; limits: number }>({
    downtime: null,
    limits: 0,
  });
  useEffect(() => {
    if (!profile?.id) return;
    let cancelled = false;
    void Promise.all([
      supabase
        .from("downtime_schedules")
        .select("start_time, end_time, days_enabled, is_enabled")
        .eq("parent_id", profile.id)
        .eq("child_id", child.id)
        .maybeSingle(),
      supabase
        .from("app_limits")
        .select("id", { count: "exact", head: true })
        .eq("parent_id", profile.id)
        .eq("child_id", child.id)
        .eq("is_enabled", true)
        // "Alltid öppna" and "Aldrig öppna" live in the same table but are not limits.
        .not("category", "in", '("allow","block")'),
    ]).then(([downtime, limits]) => {
      if (!cancelled) setRules({ downtime: downtime.data ?? null, limits: limits.count ?? 0 });
    });
    return () => {
      cancelled = true;
    };
  }, [profile?.id, child.id, refreshKey]);
  const [tab, setTab] = useState<Tab>(() => lastTab.get(child.id) ?? "idag");
  const chooseTab = (next: Tab) => {
    lastTab.set(child.id, next);
    setTab(next);
  };
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [settingsKey, setSettingsKey] = useState(0);
  const closeSheet = () => {
    setSheet(null);
    setSettingsKey((key) => key + 1);
  };
  // What the Regler tab shows: the screen-time settings (undefined while loading, null when missing) and the phone.
  const [screen, setScreen] = useState<ScreenTimeSettings | null | undefined>(undefined);
  const [device, setDevice] = useState<ChildDevice | null | undefined>(undefined);
  const { settings: movementSettings, loading: movementLoading } = useMovementFormula(child.id);
  const level = movementLevel(movementSettings);
  const isIphone = device?.platform === "ios";
  useEffect(() => {
    let cancelled = false;
    loadScreenTimeSettings(child.id)
      .then((found) => {
        if (!cancelled) setScreen(found);
      })
      .catch(() => {
        if (!cancelled) setScreen(null);
      });
    void loadChildDevice(child.id).then((found) => {
      if (!cancelled) setDevice(found);
    });
    return () => {
      cancelled = true;
    };
  }, [child.id, refreshKey, settingsKey]);
  const { days, loading } = useChildWeek(child.id, refreshKey);
  const today = localDay(new Date());
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = subDays(new Date(), 6 - index);
    const key = localDay(date);
    return {
      key,
      label: index === 6 ? "idag" : format(date, "EEE", { locale: sv }).replace(".", ""),
      earned: days.find((day) => day.day === key)?.earned ?? 0,
    };
  });
  const maxEarned = Math.max(1, ...week.map((day) => day.earned));
  const weekTotal = week.reduce((sum, day) => sum + day.earned, 0);

  return (
    <AppScreen
      nav={false}
      back={{ label: "Översikt", onClick: onBack }}
      title={
        <span className="flex items-center gap-3">
          <Initial name={child.name} />
          <span className="truncate">{child.name}</span>
        </span>
      }
    >
      <div
        role="tablist"
        aria-label={child.name}
        className="grid grid-cols-2 gap-1 rounded-[14px] bg-muted p-1"
      >
        {(["idag", "regler"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`child-tab-${value}`}
            aria-selected={tab === value}
            aria-controls={`child-panel-${value}`}
            onClick={() => chooseTab(value)}
            className={cn(
              "h-10 rounded-[10px] text-[15px] font-semibold transition-colors",
              tab === value ? "bg-card text-primary shadow-sm" : "text-muted-foreground",
            )}
          >
            {value === "idag" ? "Idag" : "Regler"}
          </button>
        ))}
      </div>

      {tab === "idag" ? (
        <div
          id="child-panel-idag"
          role="tabpanel"
          aria-labelledby="child-tab-idag"
          className="space-y-6"
        >
          <section aria-labelledby="child-balance" className="card-metal space-y-4 rounded-3xl p-5">
            <div>
              <h2 id="child-balance" className="text-sm font-semibold text-muted-foreground">
                Skärmtid kvar
              </h2>
              <p className="mt-1 font-display text-5xl font-bold tabular-nums text-primary">
                {child.balance}
                <span className="ml-2 text-xl font-semibold text-muted-foreground">min</span>
              </p>
            </div>
            <UnlockStatus expiresAt={child.unlockExpiresAt} />
            <Button className="h-12 w-full text-base" onClick={onGive}>
              <CirclePlus className="h-5 w-5" aria-hidden="true" />
              Ge extra tid
            </Button>
          </section>

          <section aria-labelledby="child-today" className="space-y-2.5">
            <h2 id="child-today" className="font-display text-lg font-semibold">
              Så har dagen gått
            </h2>
            <dl className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl border border-border bg-muted/70 px-3.5 py-3">
                <dt className="text-xs text-muted-foreground">Steg</dt>
                <dd className="mt-0.5 font-display text-lg font-bold tabular-nums">
                  {child.dailySteps === null
                    ? "Inte delat än"
                    : child.dailySteps.toLocaleString("sv-SE")}
                </dd>
              </div>
              <div className="rounded-2xl border border-border bg-muted/70 px-3.5 py-3">
                <dt className="text-xs text-muted-foreground">Intjänat</dt>
                <dd className="mt-0.5 font-display text-lg font-bold tabular-nums text-reward">
                  +{child.earnedToday} min
                </dd>
              </div>
            </dl>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card text-[15px]">
              <li className="flex items-center justify-between gap-3 px-4 py-3">
                <span>Rörelse och utmaningar</span>
                <span className="font-semibold tabular-nums text-reward">
                  +{child.movementMinutesToday} min
                </span>
              </li>
              <li className="flex items-center justify-between gap-3 px-4 py-3">
                <span>Uppgifter och IQ-träning</span>
                <span className="font-semibold tabular-nums text-reward">
                  +{child.taskMinutesToday} min
                </span>
              </li>
            </ul>
          </section>

          <section aria-labelledby="child-week" className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="child-week" className="font-display text-lg font-semibold">
                Veckan
              </h2>
              <p className="text-sm text-muted-foreground">
                <span className="font-semibold text-reward">+{weekTotal} min</span> intjänat
              </p>
            </div>
            {loading ? (
              <div className="flex justify-center rounded-3xl border border-border bg-card py-12">
                <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Laddar" />
              </div>
            ) : (
              <ol
                aria-label="Intjänade minuter per dag"
                className="grid grid-cols-7 items-end gap-1.5 rounded-3xl border border-border bg-card px-3 pb-3 pt-4"
              >
                {week.map((day) => (
                  <li key={day.key} className="flex h-32 flex-col items-center justify-end gap-1">
                    <span
                      className={cn(
                        "text-xs font-bold tabular-nums",
                        day.earned > 0 ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {day.earned}
                      <span className="sr-only"> min, {day.label}</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "w-full max-w-[30px] rounded-lg",
                        day.earned > 0 ? "progress-fill-vertical" : "bg-border",
                      )}
                      style={{
                        height:
                          day.earned > 0
                            ? Math.max(8, Math.round((day.earned / maxEarned) * 88))
                            : 4,
                      }}
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        "text-xs text-muted-foreground",
                        day.key === today && "font-bold text-foreground",
                      )}
                    >
                      {day.label}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {!loading && days.length > 0 && (
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {days.map((day) => (
                  <li key={day.day} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold">
                        {day.day === today
                          ? "Idag"
                          : new Date(`${day.day}T12:00:00`).toLocaleDateString("sv-SE", {
                              day: "numeric",
                              month: "short",
                            })}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {day.steps.toLocaleString("sv-SE")} steg ·{" "}
                        {formatPassDistance(day.distance)}
                      </p>
                    </div>
                    <p className="font-display font-bold tabular-nums text-reward">
                      +{day.earned} min
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : (
        <div
          id="child-panel-regler"
          role="tabpanel"
          aria-labelledby="child-tab-regler"
          className="space-y-5"
        >
          <p className="flex items-center gap-2 rounded-2xl border border-border bg-muted/70 px-3.5 py-2.5 text-[13px] text-muted-foreground">
            <Smartphone className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            {device === undefined
              ? "Hämtar telefonen…"
              : device === null
                ? `${child.name} har inte loggat in på någon telefon än`
                : `${genitive(child.name)} ${device.platform === "android" ? "Android-telefon" : "iPhone"} · senast aktiv ${formatSeen(device.lastSeenAt)}`}
          </p>

          <RuleGroup title="Skärmtid">
            <RuleRow
              title="Grundtid"
              value={
                screen === undefined
                  ? "Laddar…"
                  : screen === null
                    ? "Inte aktiverad"
                    : screen.base === 0
                      ? "Ingen grundtid"
                      : `${formatDailyLevel(screen.base)} varje morgon`
              }
              status="on"
              onClick={() => setSheet("daily")}
            />
            <RuleRow
              title="Max per dag"
              value={
                screen === undefined
                  ? "Laddar…"
                  : screen === null
                    ? "Inte aktiverad"
                    : screen.max === null
                      ? "Ingen gräns"
                      : `${formatDailyLevel(screen.max)}, allt räknat`
              }
              status="on"
              onClick={() => setSheet("daily")}
            />
            <RuleRow
              title="Skärmfri tid"
              value={describeDowntime(rules.downtime, Date.now())}
              status={rules.downtime?.is_enabled ? (isIphone ? "iphone" : "on") : undefined}
              onClick={() => navigate(`/parent/downtime?childId=${child.id}`)}
            />
          </RuleGroup>

          <RuleGroup title="Tjäna tid">
            <RuleRow
              title="Rörelse"
              value={
                movementLoading
                  ? "Laddar…"
                  : level === "normal"
                    ? "Normal, efter ålder"
                    : MOVEMENT_LEVEL_NAMES[level]
              }
              status="on"
              onClick={() => setSheet("movement")}
            />
            <RuleRow
              title="Uppgifter"
              value={
                screen
                  ? describeTasks(screen.taskLevel, screen.boosted, child.name)
                  : screen === null
                    ? "Inte aktiverad"
                    : "Laddar…"
              }
              status="on"
              onClick={() => setSheet("tasks")}
            />
            <RuleRow
              title="Dagligt stegmål"
              value={
                goalLoading
                  ? "Laddar…"
                  : goalError
                    ? "Kunde inte hämta stegmålet"
                    : `${dailyStepGoal.toLocaleString("sv-SE")} steg`
              }
              disabled={goalLoading || Boolean(goalError)}
              onClick={() => setGoalOpen(true)}
            />
          </RuleGroup>

          <RuleGroup title="Appar">
            <RuleRow
              title="Appgränser"
              value={
                rules.limits === 0
                  ? "Inga gränser"
                  : `${rules.limits} ${rules.limits === 1 ? "gräns" : "gränser"}`
              }
              status={rules.limits > 0 ? "on" : undefined}
              onClick={() => navigate(`/parent/app-limits?childId=${child.id}`)}
            />
            <RuleRow
              title="Alltid och aldrig öppna"
              value={
                isIphone ? "Väljs bara på Android" : "Appar som aldrig låses eller aldrig öppnas"
              }
              status={isIphone ? "iphone" : undefined}
              onClick={() => navigate(`/parent/app-limits?childId=${child.id}`)}
            />
            <RuleRow
              title="Låsta appar på telefonen"
              value="Ändras med en kod från dig"
              action="Visa kod"
              onClick={() => setCodeOpen(true)}
            />
          </RuleGroup>

          <section aria-labelledby="rules-child" className="space-y-2">
            <h2
              id="rules-child"
              className="ml-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              {child.name}
            </h2>
            <ul className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-card">
              <ChildAgeRow childId={child.id} childName={child.name} />
              <ChildDeviceRow childId={child.id} childName={child.name} />
            </ul>
          </section>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                className="h-12 w-full text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                Koppla bort {child.name}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Koppla bort {child.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  {child.name} försvinner från din översikt. Ni kan koppla ihop kontona igen senare.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Avbryt</AlertDialogCancel>
                <AlertDialogAction
                  onClick={onRemove}
                  className="bg-danger text-danger-foreground hover:bg-danger/90"
                >
                  Koppla bort
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <DeleteAccount
            target={{ kind: "linkedChild", childId: child.id, childName: child.name }}
            onDeleted={onDeleted}
          />
        </div>
      )}

      <Drawer
        open={sheet !== null}
        onOpenChange={(open) => {
          if (!open) closeSheet();
        }}
      >
        <DrawerContent className="max-h-[90vh]">
          <DrawerHeader className="sr-only">
            <DrawerTitle>
              {sheet === "daily"
                ? "Skärmtid varje dag"
                : sheet === "movement"
                  ? "Rörelse"
                  : "Uppgifter"}
            </DrawerTitle>
            <DrawerDescription>Inställningar för {child.name}</DrawerDescription>
          </DrawerHeader>
          <div className="overflow-y-auto px-5 pb-8 pt-2">
            {sheet === "daily" && <DailyScreenTimeCard childId={child.id} childName={child.name} />}
            {sheet === "movement" && (
              <MovementLevelCard childId={child.id} childName={child.name} />
            )}
            {sheet === "tasks" && <TaskBoostCard childId={child.id} childName={child.name} />}
          </div>
        </DrawerContent>
      </Drawer>
      <ActivityGoalModal
        open={goalOpen}
        onOpenChange={setGoalOpen}
        currentGoal={dailyStepGoal}
        onSave={updateGoal}
      />
      <DeviceChangeCode
        childId={child.id}
        phone={`${genitive(child.name)} ${device?.platform === "android" ? "telefon" : "iPhone"}`}
        open={codeOpen}
        onOpenChange={setCodeOpen}
      />
    </AppScreen>
  );
}

type Sheet = "daily" | "movement" | "tasks";
type Tab = "idag" | "regler";
// The tab each child was left on, so coming back from Skärmfri tid or Appgränser opens Regler again.
const lastTab = new Map<string, Tab>();

function describeTasks(level: Level | null, boosted: readonly Subject[], name: string): string {
  const levelText = level === null ? `${name} väljer nivå` : `Nivå ${LEVELS[level].title}`;
  if (boosted.length === 0) return levelText;
  const names = boosted.map((subject) => SUBJECTS[subject]?.title ?? subject);
  return `${levelText} · ${names.join(", ")} ger 2x`;
}

function formatSeen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "okänt";
  const sameDay = localDay(date) === localDay(new Date());
  return sameDay
    ? date.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("sv-SE", { day: "numeric", month: "short" });
}

function RuleGroup({ title, children }: { title: string; children: ReactNode }) {
  const id = `rules-${title.toLowerCase().replace(/[^a-zåäö]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2
        id={id}
        className="ml-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
      >
        {title}
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-card">
        {children}
      </ul>
    </section>
  );
}

/** One rule: what is set, whether it works on the child's phone, and a tap to change it. */
function RuleRow({
  title,
  value,
  status,
  action,
  disabled = false,
  onClick,
}: {
  title: string;
  value: string;
  /** "on": it applies on the child's phone; "iphone": it does not work on an iPhone yet. */
  status?: "on" | "iphone" | undefined;
  /** A word instead of the arrow ("Visa kod"). */
  action?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 disabled:opacity-60"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-muted-foreground">{value}</span>
        </span>
        {status === "on" && (
          <span className="shrink-0 rounded-full bg-reward/10 px-2.5 py-0.5 text-xs font-bold text-reward">
            Gäller
          </span>
        )}
        {status === "iphone" && (
          <span className="shrink-0 rounded-full bg-[#FFF4E0] px-2.5 py-0.5 text-xs font-bold text-[#8A5300]">
            Inte på iPhone än
          </span>
        )}
        {action ? (
          <span className="shrink-0 text-[15px] font-semibold text-primary">{action}</span>
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
      </button>
    </li>
  );
}
