import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  birthYearForAge,
  exampleWalkMinutes,
  levelNumbers,
  movementFormula,
  movementLevel,
  settingsForLevel,
  type MovementSettings,
} from "@/lib/movement-formula";

const mocks = vi.hoisted(() => ({
  state: { settings: null as unknown, loading: false, error: null as unknown },
  save: vi.fn(),
  success: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: vi.fn() } }));
vi.mock("@/hooks/useMovementFormula", () => ({
  useMovementFormula: () => {
    const settings = mocks.state.settings as MovementSettings;
    return {
      settings,
      formula: movementFormula(settings),
      loading: mocks.state.loading,
      error: mocks.state.error,
      save: mocks.save,
    };
  },
}));

import { MovementLevelCard } from "@/components/parent/MovementLevelCard";

const tenYears = (numbers: Partial<MovementSettings> = {}): MovementSettings => ({
  birthYear: birthYearForAge(10),
  stepsPerMinute: null,
  minutesPerKm: null,
  dailyStepsMaxMinutes: 90,
  ...numbers,
});

describe("movement levels", () => {
  it("makes Lättare give more and Svårare less than Normal for a 30-minute walk", () => {
    for (const age of [8, 10, 12, 15, 18]) {
      const base = {
        birthYear: birthYearForAge(age),
        stepsPerMinute: null,
        minutesPerKm: null,
        dailyStepsMaxMinutes: null,
      };
      const walk = (level: "easier" | "normal" | "harder") =>
        exampleWalkMinutes(movementFormula(settingsForLevel(base, level)), 30);
      expect(walk("easier")).toBeGreaterThan(walk("normal"));
      expect(walk("normal")).toBeGreaterThan(walk("harder"));
    }
  });

  it("recognises the saved level and keeps the birth year and the cap", () => {
    const normal = tenYears();
    expect(movementLevel(normal)).toBe("normal");
    const easier = settingsForLevel(normal, "easier");
    expect(easier).toEqual({ ...normal, ...levelNumbers("easier", 10) });
    expect(movementLevel(easier)).toBe("easier");
    expect(movementLevel(settingsForLevel(normal, "harder"))).toBe("harder");
    expect(movementLevel(tenYears({ stepsPerMinute: 300, minutesPerKm: 4 }))).toBe("custom");
    expect(settingsForLevel(easier, "normal")).toEqual(normal);
  });
});

describe("MovementLevelCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state = { settings: tenYears(), loading: false, error: null };
    mocks.save.mockImplementation(async (next: MovementSettings) => next);
  });
  afterEach(cleanup);

  it("shows the three levels with Normal chosen and saves Lättare", async () => {
    render(<MovementLevelCard childId="child-1" childName="Elsa" />);
    expect(screen.getByRole("radio", { name: /Normal/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/Normal följer Elsas ålder, 10 år/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Lättare/ }));
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith(settingsForLevel(tenYears(), "easier")),
    );
    expect(mocks.success).toHaveBeenCalledWith("Rörelse: Lättare", {
      description: "Gäller för Elsa från nu.",
    });
  });

  it("says when the parent has chosen own numbers and opens Anpassa själv", () => {
    mocks.state.settings = tenYears({ stepsPerMinute: 300, minutesPerKm: 4 });
    render(<MovementLevelCard childId="child-1" childName="Elsa" />);
    expect(
      screen.getAllByRole("radio").every((radio) => radio.getAttribute("aria-checked") === "false"),
    ).toBe(true);
    expect(screen.getByText(/Du har valt egna siffror/)).toBeInTheDocument();
    const more = screen.getByRole("button", { name: /Anpassa själv/ });
    fireEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
  });

  it("cannot change the level before the settings are read", () => {
    mocks.state.loading = true;
    render(<MovementLevelCard childId="child-1" childName="Elsa" />);
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
  });
});
