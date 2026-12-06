import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MotionGlobalConfig } from "framer-motion";

const mocks = vi.hoisted(() => ({
  profile: { id: "child-1", role: "child", onboarding_complete: false } as { id: string; role: string; onboarding_complete: boolean },
  refresh: vi.fn(),
  eq: vi.fn(),
  update: vi.fn(),
  navigate: vi.fn(),
  allowSteps: vi.fn(),
  allowNotifications: vi.fn(),
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "ios", isNativePlatform: () => true } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ profile: mocks.profile, refreshProfile: mocks.refresh }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ update: (values: unknown) => { mocks.update(values); return { eq: mocks.eq }; } }) },
}));
vi.mock("@/lib/router-compat", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("@/services/healthKit", () => ({ healthKitService: { isAvailable: () => true, requestAuthorization: mocks.allowSteps } }));
vi.mock("@/services/localNotifications", () => ({
  notificationsAvailable: () => true,
  requestNotificationPermission: mocks.allowNotifications,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import Onboarding from "@/screens/Onboarding";
import { getNotificationSettings } from "@/lib/notifications";

MotionGlobalConfig.skipAnimations = true;

// A plain in-memory localStorage (this Node has none in tests).
const stored = new Map<string, string>();
beforeEach(() => {
  vi.clearAllMocks();
  mocks.profile = { id: "child-1", role: "child", onboarding_complete: false };
  mocks.eq.mockResolvedValue({ error: null });
  mocks.refresh.mockResolvedValue(undefined);
  stored.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
    clear: () => stored.clear(),
  });
});

const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
const next = () => fireEvent.click(screen.getByRole("button", { name: "Nästa" }));

describe("the child's introduction", () => {
  it("tells how GameRun works, then gets the phone ready and finishes once", async () => {
    render(<Onboarding />);
    await heading("Välkommen till GameRun!");
    expect(screen.getByRole("list", { name: "Steg 1 av 5" })).toBeInTheDocument();
    next();
    expect((await heading("Alla steg räknas")).parentElement).toHaveTextContent("GPS");
    next();
    await heading("Utmaningar och uppgifter");
    next();
    expect((await heading("Använd tiden")).parentElement).toHaveTextContent("48 timmar");
    next();
    await heading("Gör telefonen redo");

    mocks.allowSteps.mockResolvedValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Tillåt steg från Hälsa" }));
    const setup = screen.getByRole("list", { name: "Gör telefonen redo" });
    await waitFor(() => expect(within(setup).getAllByText("Klart")).toHaveLength(1));
    expect(mocks.allowSteps).toHaveBeenCalledWith({ prompt: true });
    expect(stored.get("healthkit_enabled")).toBe("true");

    mocks.allowNotifications.mockResolvedValue("denied");
    fireEvent.click(screen.getByRole("button", { name: "Tillåt notiser" }));
    expect(await within(setup).findByText("Avstängt. Du kan slå på dem i telefonens inställningar.")).toBeInTheDocument();
    // The first unlock will not ask again.
    expect(getNotificationSettings("child-1").asked).toBe(true);
    expect(setup).toHaveTextContent("Inställningar → Smartklocka");

    fireEvent.click(screen.getByRole("button", { name: "Kom igång" }));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/child"));
    expect(mocks.update).toHaveBeenCalledWith({ onboarding_complete: true });
    expect(mocks.eq).toHaveBeenCalledWith("id", "child-1");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("goes back a step", async () => {
    render(<Onboarding />);
    await heading("Välkommen till GameRun!");
    expect(screen.queryByRole("button", { name: "Tillbaka" })).not.toBeInTheDocument();
    next();
    await heading("Alla steg räknas");
    fireEvent.click(screen.getByRole("button", { name: "Tillbaka" }));
    await heading("Välkommen till GameRun!");
  });

  it("can be seen again from Inställningar without touching the profile", async () => {
    mocks.profile = { id: "child-1", role: "child", onboarding_complete: true };
    render(<Onboarding replay />);
    await heading("Välkommen till GameRun!");
    fireEvent.click(screen.getByRole("button", { name: "Stäng" }));
    expect(mocks.navigate).toHaveBeenCalledWith("/settings");
    expect(mocks.update).not.toHaveBeenCalled();
  });
});

describe("the parent's introduction", () => {
  it("explains pairing and rules, and ends by adding a child", async () => {
    mocks.profile = { id: "parent-1", role: "parent", onboarding_complete: false };
    render(<Onboarding />);
    await heading("Välkommen som förälder!");
    next();
    expect((await heading("Koppla ihop er")).parentElement).toHaveTextContent("Profil → Koppla förälder");
    next();
    expect((await heading("Du sätter reglerna")).parentElement).toHaveTextContent("skärmfri tid");
    next();
    await heading("Följ och peppa");
    expect(screen.queryByRole("list", { name: "Gör telefonen redo" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lägg till barn" }));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/parent/add-child"));
    expect(mocks.eq).toHaveBeenCalledWith("id", "parent-1");
  });

  it("can wait with adding a child", async () => {
    mocks.profile = { id: "parent-1", role: "parent", onboarding_complete: false };
    render(<Onboarding />);
    for (const title of ["Välkommen som förälder!", "Koppla ihop er", "Du sätter reglerna"]) {
      await heading(title);
      next();
    }
    await heading("Följ och peppa");
    fireEvent.click(screen.getByRole("button", { name: "Gör det senare" }));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/parent"));
  });
});
