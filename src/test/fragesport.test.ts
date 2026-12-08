import { beforeEach, describe, expect, it } from "vitest";
import { createQuizRound, quizEntries, quizSize } from "@/lib/tasks/fragesport";
import { levelForAge, type Level } from "@/lib/tasks/questions";
import { createTaskRound } from "@/lib/tasks/rewards";

const LEVELS: Level[] = [1, 2, 3];

/** A seeded random source, so rounds are the same every run. */
function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1_103_515_245 + 12_345) % 2_147_483_648;
    return value / 2_147_483_648;
  };
}

beforeEach(() => localStorage.clear());

describe("the quiz library", () => {
  it("has many questions on every level, each asked once and with four different answers", () => {
    const allPrompts = LEVELS.flatMap((level) => quizEntries(level).map((entry) => entry[1]));
    expect(new Set(allPrompts).size).toBe(allPrompts.length);
    for (const level of LEVELS) {
      expect(quizSize(level)).toBeGreaterThanOrEqual(80);
      for (const [topic, prompt, ...answers] of quizEntries(level)) {
        expect(topic).toMatch(/^(Biologi|Historia|Geografi|Matematik|Naturvetenskap|Allmänbildning)$/);
        expect(prompt).toMatch(/\?$/);
        expect(new Set(answers).size, prompt).toBe(4);
      }
    }
  });

  it("covers every topic on every level", () => {
    for (const level of LEVELS) {
      const topics = new Set(quizEntries(level).map((entry) => entry[0]));
      expect(topics.size, `level ${level}`).toBe(6);
    }
  });
});

describe("createQuizRound", () => {
  it("gives five questions with four answers, the right one among them", () => {
    const round = createQuizRound(2, 5, seeded(1));
    expect(round).toHaveLength(5);
    for (const question of round) {
      const entry = quizEntries(2).find((item) => item[1] === question.prompt)!;
      expect(question.options).toHaveLength(4);
      expect(question.options[question.answer]).toBe(entry[2]);
    }
  });

  it("asks no question again until the whole level has been asked", () => {
    const rng = seeded(7);
    const rounds = Math.floor(quizSize(1) / 5);
    const asked: string[] = [];
    for (let i = 0; i < rounds; i++) asked.push(...createQuizRound(1, 5, rng).map((question) => question.prompt));
    expect(new Set(asked).size).toBe(asked.length);
    // Then it starts over, but not with the round just played.
    const last = asked.slice(-5);
    const next = createQuizRound(1, 5, rng).map((question) => question.prompt);
    expect(next.filter((prompt) => last.includes(prompt))).toEqual([]);
  });

  it("is a task round of the subject Frågesport", () => {
    expect(createTaskRound("fragesport", 3, seeded(3))).toHaveLength(5);
  });
});

describe("levelForAge", () => {
  it("picks the level written for the child's school years", () => {
    expect(levelForAge(8)).toBe(1);
    expect(levelForAge(10)).toBe(1);
    expect(levelForAge(11)).toBe(2);
    expect(levelForAge(13)).toBe(2);
    expect(levelForAge(14)).toBe(3);
    expect(levelForAge(null)).toBe(2);
  });
});
