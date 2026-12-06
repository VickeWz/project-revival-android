import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Smartphone, Watch } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle,
} from "@/components/ui/drawer";
import { Row } from "@/components/settings/SettingsList";
import { healthAppName, isAndroid } from "@/lib/platform";
import { cn } from "@/lib/utils";
import {
  SOURCE_DAYS, describeLastSync, priorityTip, rememberWatch, savedWatch, watchGuides, type StepSource,
} from "@/lib/wearables";
import { healthKitService } from "@/services/healthKit";
import { readStepSources, stepSourcesAvailable } from "@/services/wearables";

type Found = { state: "idle" } | { state: "looking" } | { state: "unreadable" } | { state: "read"; sources: StepSource[] };

/**
 * Inställningar → Smartklocka: a row naming the watch found last, and a drawer that looks in Hälsa or
 * Health Connect for watches that saved steps this week and says how to connect each kind of watch.
 */
export function WatchRow({ profileId }: { profileId: string | undefined }) {
  const [open, setOpen] = useState(false);
  const [watch, setWatch] = useState(() => savedWatch(profileId));
  useEffect(() => setWatch(savedWatch(profileId)), [profileId]);

  return (
    <>
      <Row
        icon={<Watch className="h-5 w-5" />}
        title="Smartklocka"
        description={watch ? `${watch} · stegen räknas` : "Lägg till en klocka som räknar steg"}
        onClick={() => setOpen(true)}
      />
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent className="border-border bg-card">
          <div className="mx-auto max-h-[85vh] w-full max-w-lg overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {open && <WatchPanel profileId={profileId} onFound={setWatch} />}
            <DrawerClose asChild>
              <Button className="mt-5 h-12 w-full">Klar</Button>
            </DrawerClose>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}

/** The drawer's contents; it looks for watches as soon as it opens. */
export function WatchPanel({ profileId, onFound }: { profileId: string | undefined; onFound?: (watch: string | null) => void }) {
  const health = healthAppName();
  const phone = isAndroid() ? "android" : "ios";
  const guides = watchGuides(phone);
  const [guide, setGuide] = useState(guides[0]!.id);
  const [found, setFound] = useState<Found>({ state: "idle" });
  const available = stepSourcesAvailable();
  const onFoundRef = useRef(onFound);
  useEffect(() => {
    onFoundRef.current = onFound;
  });

  const look = useCallback(async () => {
    setFound({ state: "looking" });
    const sources = await readStepSources();
    if (!sources) {
      setFound({ state: "unreadable" });
      return;
    }
    setFound({ state: "read", sources });
    onFoundRef.current?.(rememberWatch(profileId, sources));
  }, [profileId]);

  useEffect(() => {
    if (available) void look();
  }, [available, look]);

  const allow = async () => {
    await healthKitService.requestAuthorization({ prompt: true });
    await look();
  };

  const watches = found.state === "read" ? found.sources.filter((source) => source.isWatch) : [];
  const others = found.state === "read" ? found.sources.filter((source) => !source.isWatch) : [];
  const shown = guides.find((item) => item.id === guide) ?? guides[0]!;

  return (
    <div className="space-y-6">
      <DrawerHeader className="px-0 text-left">
        <DrawerTitle className="font-display text-xl">Smartklocka</DrawerTitle>
        <DrawerDescription>
          Har du en klocka som räknar steg? När klockans app sparar stegen i {health} räknar GameRun dem också. {health} slår
          ihop telefonens och klockans steg, så inget räknas två gånger.
        </DrawerDescription>
      </DrawerHeader>

      <section aria-labelledby="watch-found-heading" className="space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <h3 id="watch-found-heading" className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
            Hittade i {health}
          </h3>
          {available && (
            <Button variant="ghost" size="sm" className="h-9 gap-1 px-2 text-primary" disabled={found.state === "looking"} onClick={() => void look()}>
              <RefreshCw className={cn("h-4 w-4", found.state === "looking" && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
              Leta igen
            </Button>
          )}
        </div>
        <div aria-live="polite">
          {!available ? (
            <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              Klockor letas upp i GameRun-appen på telefonen.
            </p>
          ) : found.state === "idle" || found.state === "looking" ? (
            <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">Letar efter klockor…</p>
          ) : found.state === "unreadable" || found.sources.length === 0 ? (
            // iPhone: Hälsa never says no, it just shows no steps.
            <div className="rounded-2xl border border-dashed border-border p-4 text-sm">
              <p className="text-muted-foreground">
                {found.state === "unreadable"
                  ? `GameRun får inte läsa steg i ${health} än.`
                  : `Hittade inga steg alls i ${health} den senaste veckan. Kontrollera att GameRun får läsa steg.`}
              </p>
              <Button variant="outline" className="mt-3 h-11 bg-card" onClick={() => void allow()}>
                Tillåt {health}
              </Button>
            </div>
          ) : (
            <ul aria-label="Källor för steg" className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-background">
              {watches.length === 0 && (
                <li className="px-4 py-3 text-sm text-muted-foreground">
                  Ingen klocka har sparat steg i {health} de senaste {SOURCE_DAYS} dagarna.
                </li>
              )}
              {[...watches, ...others].map((source) => (
                <SourceRow key={source.id} source={source} />
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="watch-guide-heading" className="space-y-2.5">
        <h3 id="watch-guide-heading" className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          Så kopplar du klockan
        </h3>
        <div role="group" aria-label="Vilken klocka?" className="flex flex-wrap gap-2">
          {guides.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.id === shown.id}
              onClick={() => setGuide(item.id)}
              className={cn(
                "min-h-10 rounded-full border px-3.5 text-sm font-semibold transition-colors",
                item.id === shown.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted",
              )}
            >
              {item.name}
            </button>
          ))}
        </div>
        <ol aria-label={`Så kopplar du ${shown.name}`} className="space-y-2 rounded-2xl border border-border bg-background p-4 text-sm">
          {shown.steps.map((step, index) => (
            <li key={step} className="flex gap-3">
              <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">
                {index + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted-foreground">Menyerna kan heta lite olika i olika versioner av apparna.</p>
      </section>

      <div className="space-y-2 text-sm text-muted-foreground">
        <p>{priorityTip(phone)}</p>
        <p>
          Ta med telefonen när du gör ett pass. Sträckan mäts med telefonens GPS, och utan den räknas passets steg som vanliga
          steg.
        </p>
      </div>
    </div>
  );
}

function SourceRow({ source }: { source: StepSource }) {
  const Icon = source.isWatch ? Watch : Smartphone;
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span
        aria-hidden="true"
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
          source.isWatch ? "bg-reward/15 text-reward" : "bg-muted text-muted-foreground",
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{source.name}</span>
        <span className="block text-xs text-muted-foreground">
          {source.stepsToday.toLocaleString("sv-SE")} steg i dag · {describeLastSync(source.lastAt)}
        </span>
      </span>
      {source.isWatch && <span className="shrink-0 rounded-full bg-reward px-2.5 py-1 text-xs font-bold text-reward-foreground">Klocka</span>}
    </li>
  );
}
