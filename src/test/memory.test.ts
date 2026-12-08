import { describe, expect, it } from "vitest";
import {
  createTrial, difficultyFor, EXERCISE_INFO, exerciseForDay, MEMORY_EXERCISES, showDuration, startDifficulty,
  type MemoryTrial,
} from "@/lib/memory/exercises";
import { isBonusSequence, memoryMinutes } from "@/lib/memory/rewards";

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

  it("starts with three to remember and gets longer with every step", () => {
    expect(lengthOf(createTrial("farger", 0, seeded(1)))).toBe(3);
    for (const exercise of MEMORY_EXERCISES) {
      const easy = lengthOf(createTrial(exercise, 0, seeded(2)));
      const hard = lengthOf(createTrial(exercise, 6, seeded(2)));
      expect(hard, exercise).toBeGreaterThan(easy);
    }
  });
});

describe("difficulty", () => {
  it("starts easier for younger children and higher after good results", () => {
    expect(startDifficulty(8, 0)).toBe(0);
    expect(startDifficulty(11, 0)).toBe(1);
    expect(startDifficulty(15, 0)).toBe(2);
    expect(startDifficulty(null, 0)).toBe(1);
    expect(startDifficulty(8, 8)).toBe(2);
    expect(startDifficulty(15, 100)).toBe(6);
  });

  it("goes up one step per sequence in a play", () => {
    expect(difficultyFor(1, 1)).toBe(1);
    expect(difficultyFor(1, 4)).toBe(4);
    expect(difficultyFor(5, 30)).toBe(14);
  });
});

describe("memoryMinutes", () => {
  it("gives a minute per sequence and three more every fifth in a row", () => {
    expect(memoryMinutes(0, 1)).toBe(1);
    expect(memoryMinutes(0, 4)).toBe(4);
    expect(memoryMinutes(0, 5)).toBe(8);
    expect(memoryMinutes(0, 7)).toBe(10);
    expect(memoryMinutes(0, 10)).toBe(16);
    expect(isBonusSequence(5)).toBe(true);
    expect(isBonusSequence(6)).toBe(false);
  });

  it("gives minutes only above today's record", () => {
    expect(memoryMinutes(7, 7)).toBe(0);
    expect(memoryMinutes(7, 5)).toBe(0);
    expect(memoryMinutes(7, 8)).toBe(1);
    expect(memoryMinutes(7, 10)).toBe(6);
    expect(memoryMinutes(4, 5)).toBe(4);
  });
});
