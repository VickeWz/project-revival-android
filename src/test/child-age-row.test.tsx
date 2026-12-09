import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { birthYearForAge, movementFormula, type MovementSettings } from "@/lib/movement-formula";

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
    return { settings, formula: movementFormula(settings), loading: mocks.state.loading, error: mocks.state.error, save: mocks.save };
  },
}));

import { ChildAgeRow } from "@/components/parent/ChildAgeRow";

const renderRow = () => render(<ul><ChildAgeRow childId="child-1" childName="Elsa" /></ul>);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state = {
    settings: { birthYear: birthYearForAge(10), stepsPerMinute: 300, minutesPerKm: 4, dailyStepsMaxMinutes: 90 },
    loading: false,
    error: null,
  };
  mocks.save.mockImplementation(async (next: MovementSettings) => next);
});
afterEach(cleanup);

it("shows the child's age and lets the parent change it, keeping their own formula numbers", async () => {
  renderRow();
  expect(screen.getByText("10 år")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Ålder/ }));
  expect(await screen.findByRole("dialog", { name: "Hur gammal är Elsa?" })).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "10 år" })).toHaveAttribute("aria-checked", "true");
  expect(screen.getAllByRole("radio")).toHaveLength(16);
  expect(screen.getByRole("radio", { name: "20+ år" })).toHaveTextContent("20+");

  fireEvent.click(screen.getByRole("radio", { name: "12 år" }));
  await waitFor(() =>
    expect(mocks.save).toHaveBeenCalledWith({ birthYear: birthYearForAge(12), stepsPerMinute: 300, minutesPerKm: 4, dailyStepsMaxMinutes: 90 }),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(mocks.success).toHaveBeenCalledWith("Elsa räknas som 12 år", { description: "Gäller steg och pass från nu." });
});

it("offers 20+ and shows anyone 20 or older as 20+", async () => {
  renderRow();
  fireEvent.click(screen.getByRole("button", { name: /Ålder/ }));
  fireEvent.click(await screen.findByRole("radio", { name: "20+ år" }));
  await waitFor(() =>
    expect(mocks.save).toHaveBeenCalledWith({ birthYear: birthYearForAge(20), stepsPerMinute: 300, minutesPerKm: 4, dailyStepsMaxMinutes: 90 }),
  );
  expect(mocks.success).toHaveBeenCalledWith("Elsa räknas som 20+ år", { description: "Gäller steg och pass från nu." });
  cleanup();

  mocks.state.settings = { birthYear: birthYearForAge(23), stepsPerMinute: null, minutesPerKm: null, dailyStepsMaxMinutes: null };
  renderRow();
  expect(screen.getByText("20+ år")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Ålder/ }));
  expect(await screen.findByRole("radio", { name: "20+ år" })).toHaveAttribute("aria-checked", "true");
});

it("says when no age is saved", () => {
  mocks.state.settings = { birthYear: null, stepsPerMinute: null, minutesPerKm: null, dailyStepsMaxMinutes: null };
  renderRow();
  expect(screen.getByText("Inte angiven")).toBeInTheDocument();
});

it("cannot be changed before the settings are read, so the parent's numbers are never overwritten", () => {
  mocks.state.loading = true;
  renderRow();
  expect(screen.getByRole("button", { name: /Ålder/ })).toBeDisabled();
  cleanup();
  mocks.state.loading = false;
  mocks.state.error = new Error("offline");
  renderRow();
  expect(screen.getByText("Kunde inte hämta åldern")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Ålder/ })).toBeDisabled();
});

it("keeps the dialog open with a message when saving fails", async () => {
  mocks.save.mockRejectedValue({ code: "PGRST202" });
  renderRow();
  fireEvent.click(screen.getByRole("button", { name: /Ålder/ }));
  fireEvent.click(await screen.findByRole("radio", { name: "9 år" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Rörelseformeln är inte aktiverad i databasen än.");
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "10 år" })).toHaveAttribute("aria-checked", "true");
});
