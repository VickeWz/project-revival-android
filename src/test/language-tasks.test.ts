import { describe, expect, it } from "vitest";
import { ENGLISH } from "@/lib/tasks/engelska";
import { SWEDISH } from "@/lib/tasks/svenska";
import type { Level, Rng, TaskQuestion } from "@/lib/tasks/questions";

/** A seeded random generator, so a failing question can be found again. */
function seeded(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const levels: Level[] = [1, 2, 3];
const subjects = { svenska: SWEDISH, engelska: ENGLISH };

/** Every question each level of a subject asks in 400 tries per question type. */
function questions(subject: keyof typeof subjects, level: Level): TaskQuestion[] {
  const rng = seeded(level * 1000 + subject.length);
  return subjects[subject][level].flatMap((generate) => Array.from({ length: 400 }, () => generate(rng)));
}

describe("language questions", () => {
  it.each(Object.keys(subjects).flatMap((subject) => levels.map((level) => [subject as keyof typeof subjects, level] as const)))(
    "%s level %i always has one right answer among different options",
    (subject, level) => {
      for (const question of questions(subject, level)) {
        expect(question.prompt.trim()).not.toBe("");
        expect(question.options.length).toBeGreaterThanOrEqual(2);
        expect(new Set(question.options).size).toBe(question.options.length);
        expect(question.answer).toBeGreaterThanOrEqual(0);
        expect(question.options[question.answer]?.trim()).toBeTruthy();
      }
    },
  );

  it("asks the new Swedish question types", () => {
    const easy = questions("svenska", 1).map((q) => q.prompt);
    expect(easy.some((p) => p.startsWith("Vilket ord rimmar på"))).toBe(true);
    expect(easy.some((p) => p.startsWith("Heter det ”en” eller ”ett”"))).toBe(true);
    expect(easy).toContain("Vilket ord passar inte in?");
    expect(easy).toContain("Vilken mening är rätt skriven?");
    expect(easy.some((p) => p.endsWith(", två ___."))).toBe(true);
    const medium = questions("svenska", 2).map((q) => q.prompt);
    expect(medium.some((p) => p.startsWith("Vad betyder förkortningen"))).toBe(true);
    expect(medium.some((p) => p.includes("Igår ___"))).toBe(true);
    const hard = questions("svenska", 3).map((q) => q.prompt);
    expect(hard.some((p) => p.startsWith("Vilket ord är subjekt"))).toBe(true);
    expect(hard.some((p) => p.startsWith("Vilket ord är predikat"))).toBe(true);
  });

  it("asks the new English question types", () => {
    const easy = questions("engelska", 1).map((q) => q.prompt);
    expect(easy.some((p) => p.includes("I ___ ten years old."))).toBe(true);
    expect(easy.some((p) => p.includes("I have ___ apple."))).toBe(true);
    const medium = questions("engelska", 2).map((q) => q.prompt);
    expect(medium.some((p) => p.startsWith("Vilket frågeord passar?"))).toBe(true);
    expect(medium.some((p) => p.includes("One child, two ___."))).toBe(true);
    expect(medium).toContain("Vilket engelskt ord är rätt stavat?");
    const hard = questions("engelska", 3).map((q) => q.prompt);
    expect(hard.some((p) => p.includes("How ___ money"))).toBe(true);
    expect(hard.some((p) => p.includes("”give up”"))).toBe(true);
  });

  it("writes the right sentence with a capital letter and a full stop", () => {
    for (const question of questions("svenska", 1).filter((q) => q.prompt === "Vilken mening är rätt skriven?")) {
      const right = question.options[question.answer]!;
      expect(right).toMatch(/^[A-ZÅÄÖ].*\.$/);
      expect(right).not.toMatch(/(Måndag|Lördag|Juli|December)/);
      expect(question.options.filter((option) => option !== right).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("writes compound words as one word", () => {
    const compounds = questions("svenska", 2).filter((q) => q.options.some((option) => option.includes("-")));
    expect(compounds.length).toBeGreaterThan(0);
    for (const question of compounds) expect(question.options[question.answer]).toMatch(/^[a-zåäö]+$/);
  });
});
