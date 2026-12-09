import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import {
  Anchor, Apple, ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUp, ArrowUpLeft, ArrowUpRight,
  Bell, Bike, Bird, BrainCircuit, Car, Cat, Cloud, Delete, Dog, Fish, Flower2, Gift, Heart, Home, Key, Loader2,
  Moon, Music, Plane, Rocket, Star, Sun, TreePine, Trophy, Umbrella, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { RewardScreen } from "@/components/RewardScreen";
import { cn } from "@/lib/utils";
import {
  createTrial, difficultyFor, EXERCISE_INFO, FLASH_GAP_MS, FLASH_MS, showDuration,
  type MemoryExercise, type MemoryToken, type MemoryTrial,
} from "@/lib/memory/exercises";
import {
  isEasyAttempt, MEMORY_EASY_ATTEMPTS, MEMORY_RECORD_MINUTES, memoryPlayMinutes, memoryRules, memorySequenceMinutes,
  MemoryNotReadyError, saveMemoryRound, type MemorySaveResult,
} from "@/lib/memory/rewards";
import type { Rng } from "@/lib/tasks/questions";

const ICONS: Record<string, ComponentType<{ className?: string; strokeWidth?: number }>> = {
  sun: Sun, moon: Moon, star: Star, heart: Heart, car: Car, house: Home, tree: TreePine, fish: Fish, bird: Bird,
  apple: Apple, bike: Bike, cloud: Cloud, umbrella: Umbrella, key: Key, bell: Bell, music: Music, flower: Flower2,
  gift: Gift, rocket: Rocket, anchor: Anchor, plane: Plane, cat: Cat, dog: Dog, trophy: Trophy, "arrow-up": ArrowUp, "arrow-right": ArrowRight, "arrow-down": ArrowDown,
  "arrow-left": ArrowLeft, "arrow-up-right": ArrowUpRight, "arrow-down-right": ArrowDownRight,
  "arrow-down-left": ArrowDownLeft, "arrow-up-left": ArrowUpLeft,
};

/** Wait before a sequence is shown, and how long "Rätt!" stays before the next one. */
const LEAD_MS = 700;
const RIGHT_MS = 900;

type Phase = "intro" | "show" | "answer" | "right" | "over";
type SaveState = "idle" | "saving" | "error" | "unavailable";

/** A token as the child sees it: a colour, a picture or a word, with its name. */
function TokenFace({ token, lit = false, large = false }: { token: MemoryToken; lit?: boolean; large?: boolean }) {
  const Icon = token.icon ? ICONS[token.icon] : undefined;
  return (
    <span className="flex flex-col items-center justify-center gap-1.5">
      {Icon ? (
        <Icon className={large ? "h-10 w-10" : "h-8 w-8"} strokeWidth={2} />
      ) : token.color ? (
        <span
          aria-hidden="true"
          className={cn("block rounded-full border border-black/10 transition-transform", large ? "h-14 w-14" : "h-11 w-11", lit && "scale-110")}
          style={{ backgroundColor: token.color }}
        />
      ) : null}
      {/* Arrows speak for themselves (the button still has the name); everything else shows its name. */}
      {!token.icon?.startsWith("arrow-") && (
        <span className={cn("text-sm font-semibold", !Icon && !token.color && "text-lg")}>{token.label}</span>
      )}
    </span>
  );
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((value) => b.includes(value));

/**
 * One visit to Minnesträning in focus mode: the day's exercise, played as runs of sequences that get
 * harder after every right answer and end at the first mistake. Every right sequence is saved at once
 * (save_memory_round), so closing the app keeps the minutes. Every play starts with two things to
 * remember. The day's first three attempts give minutes for every right sequence, later attempts only
 * for sequences above today's record (memoryPlayMinutes).
 */
export function MemorySession({ exercise, recordBefore, attemptsBefore, onExit, onAttempt, onSaved, rng = Math.random }: {
  exercise: MemoryExercise;
  /** The most sequences in one play today before this visit. */
  recordBefore: number;
  /** Attempts started today before this visit. */
  attemptsBefore: number;
  onExit: () => void;
  /** An attempt started (it counts towards today's three, also if the first sequence goes wrong). */
  onAttempt?: () => void;
  onSaved: (result: MemorySaveResult) => void;
  rng?: Rng;
}) {
  const info = EXERCISE_INFO[exercise];
  const [phase, setPhase] = useState<Phase>("intro");
  const [trial, setTrial] = useState<MemoryTrial | null>(null);
  const [sequences, setSequences] = useState(0);
  const [step, setStep] = useState<number | null>(null);
  const [visible, setVisible] = useState(false);
  const [entered, setEntered] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [tapped, setTapped] = useState<string | null>(null);
  const [record, setRecord] = useState(recordBefore);
  const [playRecord, setPlayRecord] = useState(recordBefore);
  const [attempts, setAttempts] = useState(attemptsBefore);
  const [attempt, setAttempt] = useState(attemptsBefore + 1);
  const [saved, setSaved] = useState<MemorySaveResult | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const playRef = useRef<{ id: string; startedAt: Date } | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());

  // The sequence just answered right: Färgsekvenser, Riktningsminne, Positionsminne and Mönsterminne
  // build the next one on it (createTrial), and a new play starts over.
  const lastTrial = useRef<MemoryTrial | null>(null);

  const nextTrial = useCallback((sequence: number) => {
    const next = createTrial(exercise, difficultyFor(sequence), rng, sequence > 1 ? lastTrial.current : null);
    lastTrial.current = next;
    setTrial(next);
    setEntered([]);
    setTyped("");
    setChosen([]);
    setStep(null);
    setVisible(false);
    setPhase("show");
  }, [exercise, rng]);

  // Saves run one after another, each with the count the play had reached; the database keeps the
  // highest, so a late or repeated save changes nothing.
  // A save with 0 registers the attempt when it starts; it runs quietly, since the first right
  // sequence registers it too if this one fails.
  const save = useCallback((count: number) => {
    const play = playRef.current;
    if (!play || count < 0) return;
    const quiet = count === 0;
    if (!quiet) setSaveState("saving");
    saving.current = saving.current.then(async () => {
      try {
        const result = await saveMemoryRound({ id: play.id, exercise, sequences: count, startedAt: play.startedAt });
        if (playRef.current?.id !== play.id) return;
        setSaved(result);
        setRecord((value) => Math.max(value, result.record));
        const { attempt: serverAttempt, recordBefore: serverRecord, plays } = result;
        if (typeof serverAttempt === "number") setAttempt(serverAttempt);
        if (typeof serverRecord === "number") setPlayRecord(serverRecord);
        if (typeof plays === "number") setAttempts((value) => Math.max(value, plays));
        if (!quiet) setSaveState("idle");
        onSaved(result);
      } catch (error) {
        if (playRef.current?.id !== play.id || quiet) return;
        setSaveState(error instanceof MemoryNotReadyError ? "unavailable" : "error");
      }
    });
  }, [exercise, onSaved]);

  const begin = () => {
    const next = attempts + 1;
    playRef.current = { id: crypto.randomUUID(), startedAt: new Date() };
    setAttempts(next);
    setAttempt(next);
    setPlayRecord(Math.max(record, saved?.record ?? 0));
    setSequences(0);
    setSaved(null);
    setSaveState("idle");
    onAttempt?.();
    save(0);
    nextTrial(1);
  };

  // Showing a sequence: one token or square at a time, or everything at once.
  useEffect(() => {
    if (phase !== "show" || !trial) return;
    const timers: number[] = [];
    const later = (ms: number, run: () => void) => timers.push(window.setTimeout(run, ms));
    const items = trial.type === "order" ? trial.tokens.length
      : trial.type === "grid" && trial.ordered ? trial.cells.length : 0;
    if (items > 0) {
      for (let i = 0; i < items; i++) {
        later(LEAD_MS + i * (FLASH_MS + FLASH_GAP_MS), () => setStep(i));
        later(LEAD_MS + i * (FLASH_MS + FLASH_GAP_MS) + FLASH_MS, () => setStep(null));
      }
      later(LEAD_MS + showDuration(trial), () => setPhase("answer"));
    } else {
      later(LEAD_MS / 2, () => setVisible(true));
      later(LEAD_MS / 2 + showDuration(trial), () => { setVisible(false); setPhase("answer"); });
    }
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [phase, trial]);

  useEffect(() => {
    if (phase !== "right") return;
    const timer = window.setTimeout(() => nextTrial(sequences + 1), RIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [phase, sequences, nextTrial]);

  const succeed = () => {
    const count = sequences + 1;
    setSequences(count);
    setPhase("right");
    save(count);
  };
  const fail = () => setPhase("over");

  const flashTap = (id: string) => {
    setTapped(id);
    window.setTimeout(() => setTapped((value) => (value === id ? null : value)), 180);
  };

  const tapPad = (token: MemoryToken) => {
    if (phase !== "answer" || trial?.type !== "order") return;
    flashTap(token.id);
    const expected = trial.tokens[entered.length];
    if (token.id !== expected?.id) { fail(); return; }
    const next = [...entered, token.id];
    setEntered(next);
    if (next.length === trial.tokens.length) succeed();
  };

  const tapCell = (cell: number) => {
    if (phase !== "answer" || trial?.type !== "grid") return;
    const id = String(cell);
    if (!trial.ordered) {
      setChosen((value) => (value.includes(id) ? value.filter((v) => v !== id) : [...value, id]));
      return;
    }
    flashTap(id);
    if (trial.cells[entered.length] !== cell) { fail(); return; }
    const next = [...entered, id];
    setEntered(next);
    if (next.length === trial.cells.length) succeed();
  };

  const typeDigit = (digit: string) => {
    if (phase !== "answer" || trial?.type !== "digits") return;
    const next = typed + digit;
    setTyped(next);
    if (next.length < trial.digits.length) return;
    if (next === trial.digits) succeed();
    else fail();
  };

  const toggle = (id: string) => {
    if (phase !== "answer") return;
    setChosen((value) => (value.includes(id) ? value.filter((v) => v !== id) : [...value, id]));
  };

  const submit = () => {
    if (phase !== "answer" || !trial) return;
    if (trial.type === "grid" && !trial.ordered) {
      if (sameSet(chosen, trial.cells.map(String))) succeed(); else fail();
    } else if (trial.type === "pick") {
      if (sameSet(chosen, trial.tokens.map((token) => token.id))) succeed(); else fail();
    }
  };

  const pickMissing = (token: MemoryToken) => {
    if (phase !== "answer" || trial?.type !== "missing") return;
    if (token.id === trial.missing.id) succeed(); else fail();
  };

  const estimate = memoryPlayMinutes(attempt, playRecord, sequences);
  const earned = saved && saved.sequences === sequences ? saved.earnedMinutes : estimate;
  // What the next attempt gives, with the record as it stands after this one.
  const nextRules = memoryRules(attempts + 1, record);

  if (phase === "intro") {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pb-10 header-safe">
          <button type="button" onClick={onExit} className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground" aria-label="Tillbaka">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="mt-6 flex flex-1 flex-col items-center text-center">
            <span className="icon-tile flex h-16 w-16 items-center justify-center rounded-3xl">
              <BrainCircuit className="h-8 w-8" aria-hidden="true" />
            </span>
            <p className="mt-5 text-sm font-semibold text-muted-foreground">Dagens minnesövning</p>
            <h1 className="mt-1 font-display text-3xl font-bold">{info.title}</h1>
            <p className="mt-3 max-w-sm text-base text-foreground">{info.instruction}</p>
            <p className="mt-6 text-sm font-semibold text-foreground">{nextRules}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Du börjar med 2 saker att komma ihåg och får en till för varje rätt sekvens.
            </p>
            {record > 0 && <p className="mt-2 text-sm text-muted-foreground">Dagens rekord: {record} i rad.</p>}
          </div>
          <Button className="h-14 w-full text-base" onClick={begin}>Starta</Button>
        </div>
      </div>
    );
  }

  if (phase === "over") {
    const retry = { label: "Försök igen", onClick: begin };
    const done = { label: "Klar", onClick: onExit };
    const newRecord = !isEasyAttempt(attempt) && sequences > playRecord;
    const note = `Nästa försök: ${nextRules}`;
    if (sequences > 0 && saved && saved.sequences === sequences && saveState === "idle") {
      return (
        <RewardScreen
          title={newRecord ? "Nytt rekord!" : sequences >= 5 ? "Starkt minne!" : "Bra jobbat!"}
          minutes={saved.earnedMinutes}
          details={`${sequences} i rad · ${info.title}`}
          note={note}
          balance={saved.balance}
          primary={retry}
          secondary={done}
        />
      );
    }
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-5 text-center">
        {saveState === "saving" ? (
          <>
            <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
            <p role="status" className="font-semibold">Sparar…</p>
          </>
        ) : (
          <>
            <p role="status" className="font-display text-2xl font-bold">
              {sequences > 0 ? `Du klarade ${sequences} i rad!` : "Inte den här gången"}
            </p>
            {saveState === "unavailable" ? (
              <p role="alert" className="max-w-sm text-sm text-muted-foreground">Minnesträningen ger inte skärmtid förrän den är aktiverad.</p>
            ) : saveState === "error" ? (
              <>
                <p role="alert" className="max-w-sm text-sm text-muted-foreground">Resultatet kunde inte sparas just nu. Försök igen. Du får inte minuterna dubbelt.</p>
                <Button className="h-14 w-full max-w-sm text-base" onClick={() => save(sequences)}>Spara igen</Button>
              </>
            ) : (
              <p className="max-w-sm text-sm text-muted-foreground">{sequences > 0 ? note : "Titta noga och försök igen."}</p>
            )}
            <Button variant={saveState === "error" ? "outline" : "default"} className="h-14 w-full max-w-sm text-base" onClick={retry.onClick}>{retry.label}</Button>
            <Button variant="ghost" className="h-12 w-full max-w-sm" onClick={done.onClick}>{done.label}</Button>
          </>
        )}
      </div>
    );
  }

  if (!trial) return null;
  const showing = phase === "show";
  const current = phase === "right" ? sequences : sequences + 1;
  const gained = memorySequenceMinutes(attempt, playRecord, sequences);
  const easy = isEasyAttempt(attempt);
  const status = phase === "right"
    ? `Rätt!${gained > 0 ? ` +${gained} min` : ""}`
    : showing ? "Titta noga…" : "Din tur!";

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="mx-auto flex w-full max-w-lg items-center justify-between gap-3 px-5 header-safe">
        <button type="button" onClick={onExit} className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground" aria-label="Avsluta minnesträningen">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
        <p className="font-display text-base font-bold">{info.title}</p>
        <p className="min-w-11 text-right font-display text-base font-bold tabular-nums text-reward" aria-label="Intjänat i den här omgången">+{earned} min</p>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pb-10">
        <div className="mt-4 text-center">
          <p className="text-sm font-semibold text-muted-foreground">
            Sekvens {current}
            {easy
              ? ` · försök ${attempt} av ${MEMORY_EASY_ATTEMPTS}`
              : current > playRecord ? ` · nytt rekord, ${MEMORY_RECORD_MINUTES} min` : ` · rekord ${playRecord}`}
          </p>
          <p role="status" aria-live="polite" className={cn("mt-1 font-display text-2xl font-bold", phase === "right" && "text-reward")}>{status}</p>
        </div>

        <div className="mt-6 flex flex-1 flex-col justify-center">
          {trial.type === "order" && (
            <div className={cn("grid gap-3", trial.pads.length > 6 ? "grid-cols-4" : trial.pads.length > 4 ? "grid-cols-3" : "grid-cols-2")}>
              {trial.pads.map((pad) => {
                const lit = (showing && step !== null && trial.tokens[step]?.id === pad.id) || tapped === pad.id;
                return (
                  <button
                    key={pad.id}
                    type="button"
                    onClick={() => tapPad(pad)}
                    disabled={phase !== "answer"}
                    aria-label={pad.label}
                    className={cn(
                      "flex min-h-24 items-center justify-center rounded-3xl border-2 bg-card p-3 transition-all disabled:cursor-default",
                      lit ? "scale-105 border-progress shadow-lg shadow-progress/30" : "border-border",
                    )}
                  >
                    <TokenFace token={pad} lit={lit} />
                  </button>
                );
              })}
            </div>
          )}

          {trial.type === "digits" && (
            showing ? (
              <p className="text-center font-display text-5xl font-bold tracking-[0.2em] tabular-nums" aria-label="Siffror att komma ihåg">
                {visible ? trial.digits : " "}
              </p>
            ) : (
              <div className="space-y-5">
                <p className="text-center font-display text-4xl font-bold tracking-[0.2em] tabular-nums" aria-label="Det du har skrivit">
                  {typed.padEnd(trial.digits.length, "·")}
                </p>
                <div className="grid grid-cols-3 gap-3">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                    <Button key={digit} variant="outline" className="h-16 text-2xl font-bold" onClick={() => typeDigit(digit)} disabled={phase !== "answer"}>{digit}</Button>
                  ))}
                  <span aria-hidden="true" />
                  <Button variant="outline" className="h-16 text-2xl font-bold" onClick={() => typeDigit("0")} disabled={phase !== "answer"}>0</Button>
                  <Button variant="ghost" className="h-16" aria-label="Sudda" onClick={() => setTyped((value) => value.slice(0, -1))} disabled={phase !== "answer" || typed.length === 0}>
                    <Delete className="h-6 w-6" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )
          )}

          {trial.type === "grid" && (
            <div className="space-y-5">
              <div className="mx-auto grid w-full max-w-sm gap-2" style={{ gridTemplateColumns: `repeat(${trial.size}, minmax(0, 1fr))` }}>
                {Array.from({ length: trial.size * trial.size }, (_, cell) => {
                  const shown = showing && (trial.ordered ? step !== null && trial.cells[step] === cell : visible && trial.cells.includes(cell));
                  const selected = !showing && (chosen.includes(String(cell)) || tapped === String(cell));
                  return (
                    <button
                      key={cell}
                      type="button"
                      onClick={() => tapCell(cell)}
                      disabled={phase !== "answer"}
                      aria-label={`Ruta ${Math.floor(cell / trial.size) + 1}:${(cell % trial.size) + 1}`}
                      aria-pressed={trial.ordered ? undefined : selected}
                      className={cn(
                        "aspect-square rounded-2xl border-2 transition-colors disabled:cursor-default",
                        shown || selected ? "progress-fill border-progress" : "border-border bg-card",
                      )}
                    />
                  );
                })}
              </div>
              {!trial.ordered && phase === "answer" && (
                <Button className="h-14 w-full text-base" onClick={submit} disabled={chosen.length === 0}>Klar</Button>
              )}
            </div>
          )}

          {trial.type === "pick" && (
            showing ? (
              <ul className="grid grid-cols-2 gap-3" aria-label="Kom ihåg de här">
                {visible && trial.tokens.map((token) => (
                  <li key={token.id} className="flex min-h-16 items-center justify-center rounded-2xl border border-border bg-card p-3">
                    <TokenFace token={token} />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-5">
                <p className="text-center text-sm text-muted-foreground">Välj {trial.tokens.length} stycken · {chosen.length} valda</p>
                <div className="grid grid-cols-3 gap-2.5">
                  {trial.options.map((token) => {
                    const on = chosen.includes(token.id);
                    return (
                      <button
                        key={token.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(token.id)}
                        disabled={phase !== "answer"}
                        className={cn("flex min-h-16 items-center justify-center rounded-2xl border-2 bg-card p-2", on ? "border-progress bg-progress/10" : "border-border")}
                      >
                        <TokenFace token={token} />
                      </button>
                    );
                  })}
                </div>
                <Button className="h-14 w-full text-base" onClick={submit} disabled={phase !== "answer" || chosen.length === 0}>Klar</Button>
              </div>
            )
          )}

          {trial.type === "missing" && (
            showing ? (
              <ul className="grid grid-cols-3 gap-3" aria-label="Kom ihåg de här">
                {visible && trial.tokens.map((token) => (
                  <li key={token.id} className="flex min-h-20 items-center justify-center rounded-2xl border border-border bg-card p-2">
                    <TokenFace token={token} />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-6">
                <ul className="grid grid-cols-4 gap-2" aria-label="Det här är kvar">
                  {trial.remaining.map((token) => (
                    <li key={token.id} className="flex min-h-16 items-center justify-center rounded-2xl bg-muted p-1.5 text-muted-foreground">
                      <TokenFace token={token} />
                    </li>
                  ))}
                </ul>
                <div>
                  <p className="mb-3 text-center font-semibold">Vilken saknas?</p>
                  <div className="grid grid-cols-2 gap-3">
                    {trial.options.map((token) => (
                      <button
                        key={token.id}
                        type="button"
                        onClick={() => pickMissing(token)}
                        disabled={phase !== "answer"}
                        className="flex min-h-20 items-center justify-center rounded-2xl border-2 border-border bg-card p-3"
                      >
                        <TokenFace token={token} />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )
          )}
        </div>

        {saveState === "unavailable" && (
          <p className="mt-4 text-center text-xs text-muted-foreground">Minnesträningen ger inte skärmtid förrän den är aktiverad.</p>
        )}
      </main>
    </div>
  );
}
