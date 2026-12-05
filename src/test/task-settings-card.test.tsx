import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ load: vi.fn(), setLevel: vi.fn(), setBoosts: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock("@/lib/daily-screen-time", () => ({
  loadScreenTimeSettings: mocks.load,
  setTaskLevel: mocks.setLevel,
  setTaskBoosts: mocks.setBoosts,
  missingInDatabase: (error: { code?: string } | null) => error?.code === "PGRST202",
}));

import { TaskBoostCard } from "@/components/parent/TaskBoostCard";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.load.mockResolvedValue({ base: 0, max: null, boosted: [], taskLevel: null });
  mocks.setLevel.mockResolvedValue(undefined);
  mocks.setBoosts.mockResolvedValue(undefined);
});
afterEach(cleanup);

it("lets the parent lock the tasks to one level and unlock them again", async () => {
  render(<TaskBoostCard childId="child-1" childName="Elsa" />);
  const choose = await screen.findByRole("radio", { name: "Barnet väljer" });
  await waitFor(() => expect(choose).toHaveAttribute("aria-checked", "true"));
  fireEvent.click(screen.getByRole("radio", { name: "Mellan, åk 5–7" }));
  await waitFor(() => expect(mocks.setLevel).toHaveBeenCalledWith("child-1", 2));
  await waitFor(() => expect(screen.getByRole("radio", { name: "Mellan, åk 5–7" })).toHaveAttribute("aria-checked", "true"));
  fireEvent.click(screen.getByRole("radio", { name: "Barnet väljer" }));
  await waitFor(() => expect(mocks.setLevel).toHaveBeenLastCalledWith("child-1", null));
});

it("shows the saved level and keeps it when saving fails", async () => {
  mocks.load.mockResolvedValue({ base: 0, max: null, boosted: ["matte"], taskLevel: 3 });
  mocks.setLevel.mockRejectedValue({ code: "PGRST202" });
  render(<TaskBoostCard childId="child-1" childName="Elsa" />);
  await waitFor(() => expect(screen.getByRole("radio", { name: "Svår, åk 8 och uppåt" })).toHaveAttribute("aria-checked", "true"));
  expect(screen.getByRole("switch", { name: "Boosta Matte" })).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "Lätt, åk 2–4" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Att låsa nivån är inte aktiverat i databasen än.");
  expect(screen.getByRole("radio", { name: "Svår, åk 8 och uppåt" })).toHaveAttribute("aria-checked", "true");
});
