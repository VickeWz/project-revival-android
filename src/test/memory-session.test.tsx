import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTrial, showDuration } from "@/lib/memory/exercises";

const mocks = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock("@/lib/memory/rewards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/memory/rewards")>()),
  saveMemoryRound: mocks.save,
}));

import { MemorySession } from "@/components/memory/MemorySession";
import { MemoryNotReadyError } from "@/lib/memory/rewards";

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
function expectedDigits(seed: number, count: number, start = 0) {
  const rng = seeded(seed);
  return Array.from({ length: count }, (_, i) => {
    const trial = createTrial("siffror", start + i, rng);
    if (trial.type !== "digits") throw new Error("not digits");
    return trial;
  });
}

const typeDigits = (digits: string) => {
  for (const digit of digits) fireEvent.click(screen.getByRole("button", { name: digit }));
};

const renderSession = (recordBefore = 0, onSaved = vi.fn()) =>
  render(<MemorySession exercise="siffror" start={0} recordBefore={recordBefore} onExit={vi.fn()} onSaved={onSaved} rng={seeded(5)} />);

beforeEach(() => {
  vi.useFakeTimers();
  mocks.save.mockReset();
  mocks.save.mockImplementation(async ({ sequences }: { sequences: number }) => ({
    sequences, earnedMinutes: sequences, addedMinutes: 1, todayMinutes: sequences, record: sequences, balance: 40 + sequences,
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("shows the digits, takes the answer, saves each right sequence and ends at the first mistake", async () => {
  const onSaved = vi.fn();
  const [first, second] = expectedDigits(5, 2);
  renderSession(0, onSaved);
  expect(screen.getByRole("heading", { name: "Sifferminne" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Starta" }));

  // Shown for a while, then hidden for the answer.
  await advance(400);
  expect(screen.getByLabelText("Siffror att komma ihåg")).toHaveTextContent(first!.digits);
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
  expect(screen.getByLabelText("Siffror att komma ihåg").textContent).toHaveLength(second!.digits.length);
  await advance(showDuration(second!));
  const wrong = second!.digits.replace(/^./, (digit) => String((Number(digit) + 1) % 10));
  typeDigits(wrong);
  await advance(0);
  await advance(100);
  expect(screen.getByText("1 i rad · Sifferminne")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Försök igen" })).toBeInTheDocument();
  expect(mocks.save).toHaveBeenCalledTimes(1);
});

it("gives no minutes for sequences up to today's record", async () => {
  // The database gives nothing up to the record; the session shows what it says.
  mocks.save.mockResolvedValue({ sequences: 1, earnedMinutes: 0, addedMinutes: 0, todayMinutes: 9, record: 3, balance: 40 });
  const [first] = expectedDigits(5, 1);
  renderSession(3);
  expect(screen.getByText("Dagens rekord: 3 i rad. Klara fler för att få mer tid.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Starta" }));
  await advance(400 + showDuration(first!));
  typeDigits(first!.digits);
  await advance(0);
  expect(screen.getByRole("status")).toHaveTextContent(/^Rätt!$/);
  expect(screen.getByLabelText("Intjänat i den här omgången")).toHaveTextContent("+0 min");
});

it("can be played before the database has it, and says it gives no screen time yet", async () => {
  mocks.save.mockRejectedValue(new MemoryNotReadyError());
  const [first] = expectedDigits(5, 1);
  renderSession();
  fireEvent.click(screen.getByRole("button", { name: "Starta" }));
  await advance(400 + showDuration(first!));
  typeDigits(first!.digits);
  await advance(0);
  expect(screen.getByText("Minnesträningen ger inte skärmtid förrän den är aktiverad.")).toBeInTheDocument();
});
