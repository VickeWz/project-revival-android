import { int, pick, sample, shuffle, type Rng } from "@/lib/tasks/questions";

/**
 * Minnesträning (IQ-träning): eight kinds of memory exercise, one a day for everyone, in this order.
 * A play is a run of sequences that gets one step harder after each one the child gets right, and
 * ends at the first mistake. Every id must be one save_memory_round accepts in the database (it also
 * accepts "ljud" and "kombinationer", which the family chose to leave out).
 */
export const MEMORY_EXERCISES = [
  "farger",
  "siffror",
  "monster",
  "ord",
  "positioner",
  "objekt",
  "riktningar",
  "saknas",
] as const;
export type MemoryExercise = (typeof MEMORY_EXERCISES)[number];

export const isMemoryExercise = (value: unknown): value is MemoryExercise =>
  typeof value === "string" && (MEMORY_EXERCISES as readonly string[]).includes(value);

/** Each exercise's name and what to do, said so a child gets it. */
export const EXERCISE_INFO: Record<MemoryExercise, { title: string; instruction: string }> = {
  farger: { title: "Färgsekvenser", instruction: "Färgerna blinkar en i taget. Tryck sedan på dem i samma ordning." },
  siffror: { title: "Sifferminne", instruction: "Titta på siffrorna. När de försvinner skriver du dem i samma ordning." },
  monster: { title: "Mönsterminne", instruction: "Några rutor fylls i. Kom ihåg mönstret och fyll i samma rutor." },
  ord: { title: "Ordminne", instruction: "Läs orden och kom ihåg dem. Välj sedan alla ord du såg." },
  positioner: { title: "Positionsminne", instruction: "Rutor lyser upp en i taget. Tryck på samma rutor i samma ordning." },
  objekt: { title: "Objektminne", instruction: "Titta på sakerna en kort stund. Välj sedan alla saker du såg." },
  riktningar: { title: "Riktningsminne", instruction: "Pilarna visas en i taget. Tryck på pilarna i samma ordning." },
  saknas: { title: "Vad saknas?", instruction: "Titta på sakerna. En av dem försvinner. Vilken?" },
};

/** Today's exercise ("2026-12-08", Stockholm date): the same for every child, a new one each day. */
export function exerciseForDay(day: string): MemoryExercise {
  const [year, month, date] = day.split("-").map(Number);
  const days = Math.floor(Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1) / 86_400_000);
  return MEMORY_EXERCISES[((days % MEMORY_EXERCISES.length) + MEMORY_EXERCISES.length) % MEMORY_EXERCISES.length]!;
}

export const stockholmDay = (now = new Date()) => now.toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });

/** Every play starts with this many things to remember, and gets one more after every right sequence. */
export const START_ITEMS = 2;
const MAX_DIFFICULTY = 15;

/** How hard sequence number `sequence` (1, 2, …) of a play is: 0 for the first, then one step up per sequence. */
export const difficultyFor = (sequence: number) => Math.min(MAX_DIFFICULTY, Math.max(0, Math.floor(sequence) - 1));

/** How many things there are to remember at a difficulty (before each exercise's own cap). */
export const itemsFor = (difficulty: number) => START_ITEMS + Math.max(0, Math.min(MAX_DIFFICULTY, Math.floor(difficulty)));

/** Something to remember: a colour, word, picture or arrow. */
export interface MemoryToken {
  id: string;
  label: string;
  /** A colour to paint it in (colours). */
  color?: string;
  /** A picture by name (objects, arrows); MemorySession draws it. */
  icon?: string;
}

export type MemoryTrial =
  /** Repeat the tokens in order on the pads; they light up one at a time. */
  | { type: "order"; tokens: MemoryToken[]; pads: MemoryToken[]; showMs: number }
  /** Type the digits in order. */
  | { type: "digits"; digits: string; showMs: number }
  /** Cells of a size × size grid: tap the same ones (in the same order when `ordered`). */
  | { type: "grid"; size: number; cells: number[]; ordered: boolean; showMs: number }
  /** Pick every token that was shown among the options. */
  | { type: "pick"; tokens: MemoryToken[]; options: MemoryToken[]; showMs: number }
  /** The tokens come back without one: pick the missing one. */
  | { type: "missing"; tokens: MemoryToken[]; remaining: MemoryToken[]; missing: MemoryToken; options: MemoryToken[]; showMs: number };

/** Time a token is lit, and the pause after it, when tokens are shown one at a time. */
export const FLASH_MS = 650;
export const FLASH_GAP_MS = 300;

const COLORS: MemoryToken[] = [
  { id: "rod", label: "Röd", color: "#E5484D" },
  { id: "bla", label: "Blå", color: "#2F80ED" },
  { id: "gron", label: "Grön", color: "#2FA66A" },
  { id: "gul", label: "Gul", color: "#F2C94C" },
  { id: "lila", label: "Lila", color: "#8E6CEF" },
  { id: "orange", label: "Orange", color: "#F2994A" },
];

const ARROWS: MemoryToken[] = [
  { id: "upp", label: "Upp", icon: "arrow-up" },
  { id: "hoger", label: "Höger", icon: "arrow-right" },
  { id: "ner", label: "Ner", icon: "arrow-down" },
  { id: "vanster", label: "Vänster", icon: "arrow-left" },
  { id: "upp-hoger", label: "Snett upp åt höger", icon: "arrow-up-right" },
  { id: "ner-hoger", label: "Snett ner åt höger", icon: "arrow-down-right" },
  { id: "ner-vanster", label: "Snett ner åt vänster", icon: "arrow-down-left" },
  { id: "upp-vanster", label: "Snett upp åt vänster", icon: "arrow-up-left" },
];

const OBJECTS: MemoryToken[] = [
  ["sol", "Sol", "sun"], ["mane", "Måne", "moon"], ["stjarna", "Stjärna", "star"], ["hjarta", "Hjärta", "heart"],
  ["bil", "Bil", "car"], ["hus", "Hus", "house"], ["gran", "Gran", "tree"], ["fisk", "Fisk", "fish"],
  ["fagel", "Fågel", "bird"], ["apple", "Äpple", "apple"], ["cykel", "Cykel", "bike"], ["moln", "Moln", "cloud"],
  ["paraply", "Paraply", "umbrella"], ["nyckel", "Nyckel", "key"], ["ringklocka", "Ringklocka", "bell"], ["not", "Not", "music"],
  ["blomma", "Blomma", "flower"], ["paket", "Paket", "gift"], ["raket", "Raket", "rocket"], ["ankare", "Ankare", "anchor"],
  ["flygplan", "Flygplan", "plane"], ["katt", "Katt", "cat"], ["hund", "Hund", "dog"], ["pokal", "Pokal", "trophy"],
].map(([id, label, icon]) => ({ id: id!, label: label!, icon: icon! }));

const WORDS = [
  "hund", "katt", "sol", "båt", "bok", "glass", "boll", "äpple", "stol", "fisk", "hus", "bil", "träd", "moln", "snö", "sko",
  "mössa", "lampa", "säng", "kaka", "tåg", "stjärna", "blomma", "nyckel", "klocka", "penna", "väska", "banan", "häst", "fågel",
  "sjö", "berg", "skog", "regn", "ost", "mjölk", "tröja", "cykel", "buss", "gitarr", "trumma", "ballong", "raket", "robot",
  "drake", "pirat", "skatt", "tält",
].map((word) => ({ id: `ord-${word}`, label: word }));

/**
 * A run of `length` tokens from `pool`, never the same one twice in a row. With `start` (the previous
 * sequence's tokens, all in the pool) the run keeps them and only adds new ones at the end.
 */
function run(rng: Rng, pool: readonly MemoryToken[], length: number, start: readonly MemoryToken[] = []): MemoryToken[] {
  const ids = new Set(pool.map((token) => token.id));
  const tokens: MemoryToken[] = start.length < length && start.every((token) => ids.has(token.id)) ? [...start] : [];
  while (tokens.length < length) {
    const next = pick(rng, pool);
    if (pool.length > 1 && next.id === tokens[tokens.length - 1]?.id) continue;
    tokens.push(next);
  }
  return tokens;
}

/** A cell of a size × size grid in a bigger grid, in the same row and column. */
const regrid = (cell: number, from: number, to: number) => Math.floor(cell / from) * to + (cell % from);

/** The previous sequence's cells in a grid of `size`, when it was a grid of the same kind. */
function previousCells(previous: MemoryTrial | null | undefined, ordered: boolean, size: number): number[] {
  if (previous?.type !== "grid" || previous.ordered !== ordered || previous.size > size) return [];
  return previous.cells.map((cell) => regrid(cell, previous.size, size));
}

/**
 * Exercises where every sequence builds on the one before: the same colours, arrows, squares or pattern
 * again with one more added, instead of a new one each time.
 */
export const BUILDS_ON_PREVIOUS: readonly MemoryExercise[] = ["farger", "positioner", "riktningar", "monster"];

/**
 * One sequence of an exercise at a difficulty (0 = the easiest, START_ITEMS things to remember). With
 * `previous` (the sequence just answered right in the same play), Färgsekvenser, Riktningsminne,
 * Positionsminne and Mönsterminne keep it and add to it (BUILDS_ON_PREVIOUS); the others start over.
 */
export function createTrial(exercise: MemoryExercise, difficulty: number, rng: Rng = Math.random, previous: MemoryTrial | null = null): MemoryTrial {
  const n = itemsFor(difficulty);
  const before = previous?.type === "order" ? previous.tokens : [];
  switch (exercise) {
    case "farger": {
      const pads = COLORS.slice(0, n < 7 ? 4 : 6);
      return { type: "order", tokens: run(rng, pads, n, before), pads, showMs: 0 };
    }
    case "siffror": {
      const length = Math.min(12, n);
      const digits = Array.from({ length }, () => String(int(rng, 0, 9))).join("");
      return { type: "digits", digits, showMs: 1200 + 700 * length };
    }
    case "monster": {
      const size = n < 6 ? 3 : n < 10 ? 4 : 5;
      const count = Math.min(n, size * size - 2);
      const kept = previousCells(previous, false, size);
      const cells = (kept.length > 0 && kept.length < count
        ? [...kept, ...sample(rng, Array.from({ length: size * size }, (_, i) => i).filter((cell) => !kept.includes(cell)), count - kept.length)]
        : sample(rng, Array.from({ length: size * size }, (_, i) => i), count)
      ).sort((a, b) => a - b);
      return { type: "grid", size, cells, ordered: false, showMs: 1500 + 450 * count };
    }
    case "ord": {
      const count = Math.min(n, 10);
      const tokens = sample(rng, WORDS, count);
      const options = shuffle(rng, [...tokens, ...sample(rng, WORDS, Math.min(count, 16 - count), tokens)]);
      return { type: "pick", tokens, options, showMs: 1500 + 1100 * count };
    }
    case "positioner": {
      const size = n < 8 ? 3 : 4;
      const kept = previousCells(previous, true, size);
      const cells: number[] = kept.length < n ? kept : [];
      while (cells.length < n) {
        const cell = int(rng, 0, size * size - 1);
        if (cell !== cells[cells.length - 1]) cells.push(cell);
      }
      return { type: "grid", size, cells, ordered: true, showMs: 0 };
    }
    case "objekt": {
      const count = Math.min(n, 10);
      const tokens = sample(rng, OBJECTS, count);
      const options = shuffle(rng, [...tokens, ...sample(rng, OBJECTS, Math.min(count, 16 - count), tokens)]);
      return { type: "pick", tokens, options, showMs: 1500 + 1000 * count };
    }
    case "riktningar": {
      const pads = ARROWS.slice(0, n < 8 ? 4 : 8);
      return { type: "order", tokens: run(rng, pads, n, before), pads, showMs: 0 };
    }
    case "saknas": {
      const count = Math.min(n, 12);
      const tokens = sample(rng, OBJECTS, count);
      const missing = pick(rng, tokens);
      const remaining = shuffle(rng, tokens.filter((token) => token.id !== missing.id));
      const options = shuffle(rng, [missing, ...sample(rng, OBJECTS, 3, tokens)]);
      return { type: "missing", tokens, remaining, missing, options, showMs: 1500 + 900 * count };
    }
  }
}

/** How long the trial is shown before the child answers. */
export function showDuration(trial: MemoryTrial): number {
  if (trial.type === "order") return trial.tokens.length * (FLASH_MS + FLASH_GAP_MS);
  if (trial.type === "grid" && trial.ordered) return trial.cells.length * (FLASH_MS + FLASH_GAP_MS);
  return trial.showMs;
}
