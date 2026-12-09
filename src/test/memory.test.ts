import { describe, expect, it } from "vitest";
import {
  BUILDS_ON_PREVIOUS, createTrial, difficultyFor, EXERCISE_INFO, exerciseForDay, itemsFor, MEMORY_EXERCISES, showDuration, START_ITEMS,
  type MemoryTrial,
} from "@/lib/memory/exercises";
import { isEasyAttempt, memoryPlayMinutes, memoryRules, memorySequenceMinutes } from "@/lib/memory/rewards";

function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1_103_515_245 + 12_345) % 2_147_483_648;
    return value / 2_147_483_648;
  };
}

const unique = (values: readonly string[]) => new Set(values).size === values.length;

function lengthOf(trial: MemoryTrial): number {
  switch (trial.type) {
    case "order": return trial.tokens.length;
    case "digits": return trial.digits.length;
    case "grid": return trial.cells.length;
    case "pick": return trial.tokens.length;
    case "missing": return trial.tokens.length;
  }
}

describe("the day's exercise", () => {
  it("has eight kinds, each with a name and child-friendly instructions", () => {
    expect(MEMORY_EXERCISES).toHaveLength(8);
    // The family left these out; the database still accepts them.
    expect(MEMORY_EXERCISES).not.toContain("ljud");
    expect(MEMORY_EXERCISES).not.toContain("kombinationer");
    expect(unique([...MEMORY_EXERCISES])).toBe(true);
    for (const exercise of MEMORY_EXERCISES) {
      expect(EXERCISE_INFO[exercise].title.length).toBeGreaterThan(0);
      expect(EXERCISE_INFO[exercise].instruction.length).toBeGreaterThan(20);
    }
  });

  it("changes every day and comes back after eight days", () => {
    const days = Array.from({ length: 8 }, (_, i) => new Date(Date.UTC(2026, 11, 8 + i)).toISOString().slice(0, 10));
    const exercises = days.map(exerciseForDay);
    expect(unique(exercises)).toBe(true);
    expect(exerciseForDay("2026-12-16")).toBe(exerciseForDay("2026-12-08"));
    expect(exerciseForDay("2026-12-08")).toBe(exerciseForDay("2026-12-08"));
  });
});

describe("createTrial", () => {
  it("makes a valid sequence for every exercise at every difficulty", () => {
    const rng = seeded(11);
    for (const exercise of MEMORY_EXERCISES) {
      for (let d = 0; d <= 14; d++) {
        const trial = createTrial(exercise, d, rng);
        expect(showDuration(trial), `${exercise} ${d}`).toBeGreaterThan(0);
        if (trial.type === "order") {
          const pads = trial.pads.map((pad) => pad.id);
          expect(unique(pads)).toBe(true);
          trial.tokens.forEach((token, i) => {
            expect(pads).toContain(token.id);
            if (i > 0) expect(token.id).not.toBe(trial.tokens[i - 1]!.id);
          });
        } else if (trial.type === "digits") {
          expect(trial.digits).toMatch(/^\d+$/);
        } else if (trial.type === "grid") {
          trial.cells.forEach((cell) => expect(cell).toBeLessThan(trial.size * trial.size));
          if (!trial.ordered) expect(unique(trial.cells.map(String))).toBe(true);
        } else if (trial.type === "pick") {
          const options = trial.options.map((option) => option.id);
          expect(unique(options)).toBe(true);
          trial.tokens.forEach((token) => expect(options).toContain(token.id));
          expect(options.length).toBeGreaterThan(trial.tokens.length);
        } else {
          const options = trial.options.map((option) => option.id);
          expect(options).toHaveLength(4);
          expect(unique(options)).toBe(true);
          expect(options).toContain(trial.missing.id);
          expect(trial.remaining.map((token) => token.id)).not.toContain(trial.missing.id);
          expect(trial.remaining).toHaveLength(trial.tokens.length - 1);
        }
      }
    }
  });

  it("starts with two to remember in every exercise and gets longer with every step", () => {
    expect(START_ITEMS).toBe(2);
    for (const exercise of MEMORY_EXERCISES) {
      const easy = lengthOf(createTrial(exercise, 0, seeded(2)));
      expect(easy, exercise).toBe(2);
      expect(lengthOf(createTrial(exercise, 1, seeded(2))), exercise).toBe(3);
      const hard = lengthOf(createTrial(exercise, 6, seeded(2)));
      expect(hard, exercise).toBeGreaterThan(easy);
    }
  });
});

describe("sequences that build on the one before", () => {
  const ids = (trial: MemoryTrial) =>
    trial.type === "order" ? trial.tokens.map((token) => token.id) : trial.type === "grid" ? trial.cells : [];

  it("keeps the colours and arrows and adds one at the end", () => {
    for (const exercise of ["farger", "riktningar"] as const) {
      const rng = seeded(7);
      let previous = createTrial(exercise, 0, rng);
      for (let difficulty = 1; difficulty <= 8; difficulty++) {
        const next = createTrial(exercise, difficulty, rng, previous);
        const before = ids(previous);
        expect(ids(next).slice(0, before.length), exercise).toEqual(before);
        expect(ids(next), exercise).toHaveLength(before.length + 1);
        previous = next;
      }
    }
  });

  it("keeps Positionsminne's squares in order, also when the grid grows", () => {
    const rng = seeded(3);
    let previous = createTrial("positioner", 0, rng);
    for (let difficulty = 1; difficulty <= 9; difficulty++) {
      const next = createTrial("positioner", difficulty, rng, previous);
      if (previous.type !== "grid" || next.type !== "grid") throw new Error("not a grid");
      const from = previous.size;
      const moved = previous.cells.map((cell) => Math.floor(cell / from) * next.size + (cell % from));
      expect(next.cells.slice(0, moved.length)).toEqual(moved);
      expect(next.cells).toHaveLength(moved.length + 1);
      expect(next.cells[moved.length]).not.toBe(moved[moved.length - 1]);
      previous = next;
    }
  });

  it("keeps Mönsterminne's pattern and fills one more square", () => {
    const rng = seeded(5);
    let previous = createTrial("monster", 0, rng);
    for (let difficulty = 1; difficulty <= 9; difficulty++) {
      const next = createTrial("monster", difficulty, rng, previous);
      if (previous.type !== "grid" || next.type !== "grid") throw new Error("not a grid");
      const from = previous.size;
      const moved = previous.cells.map((cell) => Math.floor(cell / from) * next.size + (cell % from));
      for (const cell of moved) expect(next.cells).toContain(cell);
      expect(next.cells).toHaveLength(moved.length + 1);
      expect(new Set(next.cells).size).toBe(next.cells.length);
      previous = next;
    }
  });

  it("starts over in the other exercises and without a previous sequence", () => {
    expect([...BUILDS_ON_PREVIOUS].sort()).toEqual(["farger", "monster", "positioner", "riktningar"]);
    const first = createTrial("siffror", 0, seeded(1));
    const next = createTrial("siffror", 1, seeded(9), first);
    if (first.type !== "digits" || next.type !== "digits") throw new Error("not digits");
    expect(next.digits.startsWith(first.digits)).toBe(false);
    expect(lengthOf(createTrial("farger", 3, seeded(4), null))).toBe(5);
  });
});

describe("difficulty", () => {
  it("is the same easy start for everyone, then one step up per sequence in a play", () => {
    expect(difficultyFor(1)).toBe(0);
    expect(difficultyFor(2)).toBe(1);
    expect(difficultyFor(4)).toBe(3);
    expect(difficultyFor(40)).toBe(15);
    expect(itemsFor(difficultyFor(1))).toBe(2);
    expect(itemsFor(difficultyFor(5))).toBe(6);
  });
});

describe("memoryPlayMinutes", () => {
  it("gives 1 minute per right sequence in the day's first three attempts, whatever the record", () => {
    for (const attempt of [1, 2, 3]) {
      expect(isEasyAttempt(attempt)).toBe(true);
      expect(memoryPlayMinutes(attempt, 0, 0)).toBe(0);
      expect(memoryPlayMinutes(attempt, 0, 1)).toBe(1);
      expect(memoryPlayMinutes(attempt, 9, 5)).toBe(5);
      expect(memorySequenceMinutes(attempt, 9, 5)).toBe(1);
    }
  });

  it("from the fourth attempt gives 3 minutes per sequence over today's record, and nothing up to it", () => {
    expect(isEasyAttempt(4)).toBe(false);
    expect(memoryPlayMinutes(4, 7, 5)).toBe(0);
    expect(memoryPlayMinutes(4, 7, 7)).toBe(0);
    expect(memoryPlayMinutes(4, 7, 8)).toBe(3);
    expect(memoryPlayMinutes(9, 7, 10)).toBe(9);
    expect(memoryPlayMinutes(4, 0, 2)).toBe(6);
    expect(memorySequenceMinutes(4, 7, 7)).toBe(0);
    expect(memorySequenceMinutes(4, 7, 8)).toBe(3);
  });

  it("says what an attempt gives", () => {
    expect(memoryRules(2, 4)).toBe("Försök 2 av 3 idag: 1 min per rätt sekvens.");
    expect(memoryRules(4, 6)).toBe("Slå dagens rekord på 6 i rad: 3 min för varje sekvens över rekordet.");
    expect(memoryRules(4, 0)).toBe("Klara en sekvens för att sätta dagens rekord: 3 min per sekvens.");
  });
});
