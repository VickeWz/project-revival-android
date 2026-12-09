import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MovementSettings } from "@/lib/movement-formula";

const mocks = vi.hoisted(() => ({
  profile: { id: "child-1", role: "child", display_name: "Elsa" } as {
    id: string;
    role: string;
    display_name: string;
  },
  parents: [{ id: "p1", name: "Anna", avatar: null }] as {
    id: string;
    name: string;
    avatar: null;
  }[],
  settings: {
    birthYear: null,
    stepsPerMinute: null,
    minutesPerKm: null,
    dailyStepsMaxMinutes: null,
  } as MovementSettings,
  navigate: vi.fn(),
  signOut: vi.fn(),
  healthAvailable: true,
  requestAuthorization: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    profile: mocks.profile,
    user: { email: "elsa@exempel.se" },
    signOut: mocks.signOut,
    refreshProfile: vi.fn(),
  }),
}));
vi.mock("@/hooks/useParentLink", () => ({
  useParentLink: () => ({ parents: mocks.parents, loading: false }),
}));
vi.mock("@/hooks/useActivityGoal", () => ({
  useActivityGoal: () => ({
    dailyStepGoal: 8000,
    updateGoal: vi.fn(),
    loading: false,
    error: null,
  }),
}));
vi.mock("@/hooks/useMovementFormula", async () => {
  const { movementFormula } = await import("@/lib/movement-formula");
  return {
    useMovementFormula: () => ({
      settings: mocks.settings,
      formula: movementFormula(mocks.settings),
      loading: false,
      error: null,
      save: vi.fn(),
    }),
  };
});
vi.mock("@/lib/router-compat", () => ({
  useNavigate: () => mocks.navigate,
  useLocation: () => ({ pathname: "/profile", search: "" }),
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/services/healthKit", () => ({
  healthKitService: {
    isAvailable: () => mocks.healthAvailable,
    requestAuthorization: mocks.requestAuthorization,
  },
}));
vi.mock("@/components/settings/WatchSettings", () => ({ WatchRow: () => <li>Smartklocka</li> }));
vi.mock("@/components/settings/NotificationSettings", () => ({
  NotificationSettings: () => <section>Notiser</section>,
}));
vi.mock("@/components/PairingCode", () => ({ PairingCode: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => {
  const rows: Record<string, unknown[]> = {
    parent_child_links: [{ child_id: "c1" }, { child_id: "c2" }],
    profiles: [
      { id: "c2", display_name: "Olle" },
      { id: "c1", display_name: "Elsa" },
    ],
  };
  const query = (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const name of ["select", "eq", "in", "order"]) chain[name] = () => chain;
    chain["then"] = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: rows[table] ?? [], error: null }).then(resolve);
    return chain;
  };
  return { supabase: { from: query, auth: { updateUser: vi.fn() } } };
});

import Profile from "@/screens/Profile";
import Settings from "@/screens/Settings";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.profile = { id: "child-1", role: "child", display_name: "Elsa" };
  mocks.parents = [{ id: "p1", name: "Anna", avatar: null }];
  mocks.settings = {
    birthYear: null,
    stepsPerMinute: null,
    minutesPerKm: null,
    dailyStepsMaxMinutes: null,
  };
  mocks.healthAvailable = true;
  try {
    localStorage.clear();
  } catch {
    // jsdom storage
  }
});
afterEach(cleanup);

it("gives the child one page: how they earn, steps, parent, account and help", () => {
  render(<Profile />);
  expect(screen.getByText("Barnkonto · kopplad till Anna")).toBeInTheDocument();
  expect(screen.getByText(/30 min promenad ≈/)).toBeInTheDocument();
  expect(screen.getByText(/Nivå Normal, efter din ålder/)).toBeInTheDocument();
  for (const title of ["Mina steg", "Förälder", "Konto", "Hjälp"])
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Dagligt stegmål/ })).toHaveTextContent("8 000 steg");
  expect(screen.getByRole("button", { name: /E-post/ })).toHaveTextContent("elsa@exempel.se");
  expect(screen.queryByRole("button", { name: "Inställningar" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Radera mitt konto" })).toBeInTheDocument();
});

it("says who chose the level when a parent made it easier", async () => {
  const { birthYearForAge, settingsForLevel } = await import("@/lib/movement-formula");
  mocks.settings = settingsForLevel(
    {
      birthYear: birthYearForAge(10),
      stepsPerMinute: null,
      minutesPerKm: null,
      dailyStepsMaxMinutes: null,
    },
    "easier",
  );
  render(<Profile />);
  expect(screen.getByText(/Nivå Lättare, vald av Anna/)).toBeInTheDocument();
});

it("shows Hälsa as a status and connects it on a tap", async () => {
  mocks.requestAuthorization.mockResolvedValue(true);
  render(<Profile />);
  const health = screen.getByRole("button", { name: /Hälsa/ });
  expect(health).toHaveTextContent("Inte ansluten");
  fireEvent.click(health);
  await waitFor(() => expect(health).toHaveTextContent("Ansluten"));
  expect(health).not.toHaveTextContent("Inte ansluten");
  expect(localStorage.getItem("healthkit_enabled")).toBe("true");
});

it("asks the child before signing out", async () => {
  render(<Profile />);
  fireEvent.click(screen.getByRole("button", { name: "Logga ut" }));
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog).toHaveTextContent("Låsta appar fortsätter vara låsta");
  fireEvent.click(within(dialog).getByRole("button", { name: "Logga ut" }));
  await waitFor(() => expect(mocks.signOut).toHaveBeenCalled());
  expect(mocks.navigate).toHaveBeenCalledWith("/");
});

it("shows a child the Profil page at /settings too", () => {
  render(<Settings />);
  expect(screen.getByText(/30 min promenad ≈/)).toBeInTheDocument();
});

it("gives the parent the account, the children and delete", async () => {
  mocks.profile = { id: "parent-1", role: "parent", display_name: "Anna" };
  render(<Settings />);
  expect(screen.getByText("Förälder · elsa@exempel.se")).toBeInTheDocument();
  const elsa = await screen.findByRole("button", { name: /Elsa/ });
  expect(
    screen.getAllByRole("button", { name: /Elsa|Olle/ }).map((button) => button.textContent),
  ).toEqual(["EElsa", "OOlle"]);
  fireEvent.click(elsa);
  expect(mocks.navigate).toHaveBeenCalledWith("/parent?barn=c1");
  fireEvent.click(screen.getByRole("button", { name: "Lägg till barn" }));
  expect(mocks.navigate).toHaveBeenCalledWith("/parent/add-child");
  fireEvent.click(screen.getByRole("button", { name: "Logga ut" }));
  await waitFor(() => expect(mocks.signOut).toHaveBeenCalled());
  expect(screen.getByRole("button", { name: "Radera mitt konto" })).toBeInTheDocument();
});
