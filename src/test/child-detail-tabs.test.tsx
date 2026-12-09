import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LinkedChild } from "@/hooks/useParentOverview";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  device: null as unknown,
  downtime: null as unknown,
  limits: 0,
}));

// downtime_schedules answers with maybeSingle, app_limits with a count; every filter returns the same chain.
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const query: Record<string, unknown> = {};
    for (const name of ["select", "eq", "gte", "lte", "not", "order", "in"])
      query[name] = () => query;
    query["maybeSingle"] = async () => ({
      data: table === "downtime_schedules" ? mocks.downtime : null,
      error: null,
    });
    query["then"] = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({
        data: [],
        count: table === "app_limits" ? mocks.limits : 0,
        error: null,
      }).then(resolve);
    return query;
  };
  return { supabase: { from: chain, rpc: vi.fn() } };
});
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ profile: { id: "parent-1", role: "parent" } }),
}));
vi.mock("@/lib/router-compat", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("@/hooks/useActivityGoal", () => ({
  useActivityGoal: () => ({
    dailyStepGoal: 8000,
    updateGoal: vi.fn(),
    loading: false,
    error: null,
  }),
}));
vi.mock("@/hooks/useParentOverview", async (original) => ({
  ...(await original<typeof import("@/hooks/useParentOverview")>()),
  useChildWeek: () => ({ days: [], loading: false }),
}));
vi.mock("@/hooks/useMovementFormula", async () => {
  const { movementFormula } = await import("@/lib/movement-formula");
  const settings = {
    birthYear: null,
    stepsPerMinute: null,
    minutesPerKm: null,
    dailyStepsMaxMinutes: null,
  };
  return {
    useMovementFormula: () => ({
      settings,
      formula: movementFormula(settings),
      loading: false,
      error: null,
      save: vi.fn(),
    }),
  };
});
vi.mock("@/lib/daily-screen-time", async (original) => ({
  ...(await original<typeof import("@/lib/daily-screen-time")>()),
  loadScreenTimeSettings: async () => ({ max: 120, boosted: [], taskLevel: null }),
}));
vi.mock("@/lib/device-binding", async (original) => ({
  ...(await original<typeof import("@/lib/device-binding")>()),
  loadChildDevice: async () => mocks.device,
}));
vi.mock("@/components/parent/ChildAgeRow", () => ({ ChildAgeRow: () => <li>Ålder</li> }));
vi.mock("@/components/parent/ChildDeviceRow", () => ({ ChildDeviceRow: () => <li>Telefon</li> }));
vi.mock("@/components/parent/DeviceChangeCode", () => ({ DeviceChangeCode: () => null }));
vi.mock("@/components/parent/MovementLevelCard", () => ({
  MovementLevelCard: () => <p>Rörelsenivåer</p>,
}));

import { ChildDetail } from "@/screens/parent/ChildDetail";

const child: LinkedChild = {
  id: "child-1",
  name: "Elsa",
  balance: 45,
  stepsToday: 6200,
  dailySteps: 6200,
  earnedToday: 81,
  movementMinutesToday: 56,
  taskMinutesToday: 25,
  unlockExpiresAt: null,
};

const renderDetail = (id = child.id) =>
  render(
    <ChildDetail
      child={{ ...child, id }}
      refreshKey={0}
      onBack={vi.fn()}
      onGive={vi.fn()}
      onRemove={vi.fn()}
      onDeleted={vi.fn()}
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.device = {
    platform: "ios",
    boundAt: "2026-12-01T10:00:00Z",
    lastSeenAt: new Date().toISOString(),
  };
  mocks.downtime = {
    start_time: "20:00",
    end_time: "07:00",
    days_enabled: [0, 1, 2, 3, 4, 5, 6],
    is_enabled: true,
  };
  mocks.limits = 2;
});
afterEach(cleanup);

it("opens on Idag with the balance and how the day went", () => {
  renderDetail("child-idag");
  expect(screen.getByRole("tab", { name: "Idag" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("Skärmtid kvar")).toBeInTheDocument();
  expect(screen.getByText("Så har dagen gått")).toBeInTheDocument();
  expect(screen.getByText("+56 min")).toBeInTheDocument();
  expect(screen.getByText("+25 min")).toBeInTheDocument();
  expect(screen.queryByText("Grundtid")).not.toBeInTheDocument();
});

it("shows the rules with whether each applies on the child's iPhone", async () => {
  renderDetail("child-iphone");
  fireEvent.click(screen.getByRole("tab", { name: "Regler" }));
  expect(await screen.findByText(/Elsas iPhone · senast aktiv/)).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /Skärmfri tid/ })).toHaveTextContent(
      "Inte på iPhone än",
    ),
  );
  expect(screen.queryByRole("button", { name: /Grundtid/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Max intjänad tid per dag/ })).toHaveTextContent("2 timmar");
  expect(screen.getByRole("button", { name: /Appgränser/ })).toHaveTextContent("2 gränser");
  expect(screen.getByRole("button", { name: /Alltid och aldrig öppna/ })).toHaveTextContent(
    "Inte på iPhone än",
  );
  expect(screen.getByRole("button", { name: /Rörelse/ })).toHaveTextContent("Normal, efter ålder");

  fireEvent.click(screen.getByRole("button", { name: /Skärmfri tid/ }));
  expect(mocks.navigate).toHaveBeenCalledWith("/parent/downtime?childId=child-iphone");
});

it("says the downtime applies on an Android phone and opens Rörelse in a sheet", async () => {
  mocks.device = {
    platform: "android",
    boundAt: "2026-12-01T10:00:00Z",
    lastSeenAt: new Date().toISOString(),
  };
  renderDetail("child-android");
  fireEvent.click(screen.getByRole("tab", { name: "Regler" }));
  expect(await screen.findByText(/Elsas Android-telefon/)).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /Skärmfri tid/ })).toHaveTextContent("Gäller"),
  );
  expect(screen.getByRole("button", { name: /Alltid och aldrig öppna/ })).not.toHaveTextContent(
    "Inte på iPhone",
  );

  fireEvent.click(screen.getByRole("button", { name: /Rörelse/ }));
  expect(await screen.findByText("Rörelsenivåer")).toBeInTheDocument();
});

it("comes back to Regler after visiting a rule page", () => {
  renderDetail("child-back");
  fireEvent.click(screen.getByRole("tab", { name: "Regler" }));
  cleanup();
  renderDetail("child-back");
  expect(screen.getByRole("tab", { name: "Regler" })).toHaveAttribute("aria-selected", "true");
});
