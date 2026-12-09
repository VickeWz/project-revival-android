import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTrial, showDuration, type MemoryTrial } from "@/lib/memory/exercises";

const mocks = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock("@/lib/memory/rewards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/memory/rewards")>()),
  saveMemoryRound: mocks.save,
}));

import { MemorySession } from "@/components/memory/MemorySession";
import { memoryPlayMinutes, MemoryNotReadyError } from "@/lib/memory/rewards";

/** The same random numbers every time, so the test knows the digits shown. */
function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1_103_515_245 + 12_345) % 2_147_483_648;
    return value / 2_147_483_648;
  };
}

const advance = async (ms: number) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
    await Promise.resolve();
  });
};

/** The digits of the next sequences, worked out with the same random numbers as the session. */
function expectedDigits(seed: number, count: number) {
  const rng = seeded(seed);
  return Array.from({ length: count }, (_, i) => {
    const trial = createTrial("siffror", i, rng);
    if (trial.type !== "digits") throw new Error("not digits");
    return trial as MemoryTrial & { type: "digits" };
  });
}

const typeDigits = (digits: string) => {
  for (const digit of digits) fireEvent.click(screen.getByRole("button", { name: digit }));
};

const renderSession = ({ recordBefore = 0, attemptsBefore = 0, onSaved = vi.fn(), onAttempt = vi.fn() } = {}) =>
  render(
    <MemorySession
      exercise="siffror"
      recordBefore={recordBefore}
      attemptsBefore={attemptsBefore}
      onExit={vi.fn()}
      onAttempt={onAttempt}
      onSaved={onSaved}
      rng={seeded(5)}
    />,
  );

/** A database that follows the rules (Lovable prompt 16) for a play that is attempt `attempt` with `record` before it. */
const followRules = (attempt: number, record: number) =>
  mocks.save.mockImplementation(async ({ sequences }: { sequences: number }) => {
    const earned = memoryPlayMinutes(attempt, record, sequences);
    return {
      sequences, earnedMinutes: earned, addedMinutes: 0, todayMinutes: earned, record: Math.max(record, sequences), balance: 40 + earned,
      attempt, recordBefore: record, plays: attempt,
    };
  });

/** Plays the next sequence right. */
const playRight = async (trial: MemoryTrial & { type: "digits" }) => {
  await advance(400 + showDuration(trial));
  typeDigits(trial.digits);
  await advance(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  mocks.save.mockReset();
  followRules(1, 0);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("starts with two digits, saves each right sequence, gets longer and ends at the first mistake", async () => {
  const onSaved = vi.fn();
  const onAttempt = vi.fn();
  const [first, second] = expectedDigits(5, 2);
  expect(first!.digits).toHaveLength(2);
  renderSession({ onSaved, onAttempt });
  expect(screen.getByRole("heading", { name: "Sifferminne" })).toBeInTheDocument();
  expect(screen.getByText("Försök 1 av 3 idag: 1 min per rätt sekvens.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Starta" }));
  // The attempt counts from the start.
  expect(onAttempt).toHaveBeenCalledTimes(1);

  // Shown for a while, then hidden for the answer.
  await advance(400);
  expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ exercise: "siffror", sequences: 0 }));
  expect(screen.getByLabelText("Siffror att komma ihåg")).toHaveTextContent(first!.digits);
  expect(screen.getByText(/Sekvens 1 · försök 1 av 3/)).toBeInTheDocument();
  await advance(showDuration(first!));
  expect(screen.getByRole("status")).toHaveTextContent("Din tur!");
  typeDigits(first!.digits);
  await advance(0);
  expect(screen.getByRole("status")).toHaveTextContent("Rätt! +1 min");
  expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ exercise: "siffror", sequences: 1 }));
  expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ record: 1 }));

  // The next sequence is one digit longer; a wrong answer ends the play.
  await advance(900);
  await advance(400);
  expect(screen.getByLabelText("Siffror att komma ihåg").textContent).toHaveLength(3);
  await advance(showDuration(second!));
  const wrong = second!.digits.replace(/^./, (digit) => String((Number(digit) + 1) % 10));
  typeDigits(wrong);
  await advance(0);
  await advance(100);
  expect(screen.getByText("1 i rad · Sifferminne")).toBeInTheDocument();
  expect(screen.getByText("Nästa försök: Försök 2 av 3 idag: 1 min per rätt sekvens.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Försök igen" })).toBeInTheDocument();
  expect(mocks.save).toHaveBeenCalledTimes(2);
});

it("pays every right sequence in the third attempt, even below today's record", async () => {
  followRules(3, 5);
  const [first] = expectedDigits(5, 1);
  renderSession({ recordBefore: 5, attemptsBefore: 2 });
  expect(screen.getByText("Försök 3 av 3 idag: 1 min per rätt sekvens.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Starta" }));
  await playRight(first!);
  expect(screen.getByRole("status")).toHaveTextContent("Rätt! +1 min");
});

it("after three attempts gives nothing up to today's record", async () => {
  followRules(4, 3);
  const [first] = expectedDigits(5, 1);
  renderSession({ recordBefore: 3, attemptsBefore: 3 });
  expect(screen.getByText("Slå dagens rekord på 3 i rad: 3 min för varje sekvens över rekordet.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Starta" }));
  await advance(400);
  expect(screen.getByText(/Sekvens 1 · rekord 3/)).toBeInTheDocument();
  await playRight(first!);
  expect(screen.getByRole("status")).toHaveTextContent(/^Rätt!$/);
  expect(screen.getByLabelText("Intjänat i den här omgången")).toHaveTextContent("+0 min");
});

it("after three attempts gives 3 minutes for each sequence over today's record", async () => {
  followRules(4, 1);
  const [first, second] = expectedDigits(5, 2);
  renderSession({ recordBefore: 1, attemptsBefore: 3 });
  fireEvent.click(screen.getByRole("button", { name: "Starta" }));
  await playRight(first!);
  expect(screen.getByRole("status")).toHaveTextContent(/^Rätt!$/);
  await advance(900);
  await advance(400);
  expect(screen.getByText(/Sekvens 2 · nytt rekord, 3 min/)).toBeInTheDocument();
  await advance(showDuration(second!));
  typeDigits(second!.digits);
  await advance(0);
  expect(screen.getByRole("status")).toHaveTextContent("Rätt! +3 min");
  expect(screen.getByLabelText("Intjänat i den här omgången")).toHaveTextContent("+3 min");
});

it("counts an attempt that fails at once, so the next one follows the record rule", async () => {
  followRules(3, 0);
  const onAttempt = vi.fn();
  const [first] = expectedDigits(5, 1);
  renderSession({ attemptsBefore: 2, onAttempt });
  fireEvent.click(screen.getByRole("button", { name: "Starta" }));
  await advance(400 + showDuration(first!));
  typeDigits(first!.digits.replace(/^./, (digit) => String((Number(digit) + 1) % 10)));
  await advance(0);
  await advance(100);
  expect(onAttempt).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Inte den här gången")).toBeInTheDocument();
  expect(screen.getByText("Titta noga och försök igen.")).toBeInTheDocument();
  // The next attempt is the fourth.
  followRules(4, 0);
  fireEvent.click(screen.getByRole("button", { name: "Försök igen" }));
  await advance(400);
  expect(screen.getByText(/Sekvens 1 · nytt rekord, 3 min/)).toBeInTheDocument();
});

it("can be played before the database has it, and says it gives no screen time yet", async () => {
  mocks.save.mockRejectedValue(new MemoryNotReadyError());
  const [first] = expectedDigits(5, 1);
  renderSession();
  fireEvent.click(screen.getByRole("button", { name: "Starta" }));
  await playRight(first!);
  expect(screen.getByText("Minnesträningen ger inte skärmtid förrän den är aktiverad.")).toBeInTheDocument();
});
