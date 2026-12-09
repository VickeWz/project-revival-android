import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  pathname: "/child",
  endRequested: undefined as undefined | ((id: string | undefined) => void),
  keep: vi.fn(),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ profile: { id: "child-1", role: "child" } }) }));
vi.mock("@/lib/router-compat", () => ({
  useNavigate: () => mocks.navigate,
  useLocation: () => ({ pathname: mocks.pathname, search: "" }),
}));
vi.mock("@/services/passLive", () => ({
  keepPassLive: mocks.keep,
  onPassEndRequested: (callback: (id: string | undefined) => void) => {
    mocks.endRequested = callback;
    return () => {
      mocks.endRequested = undefined;
    };
  },
}));

import { ActivePassBanner } from "@/components/home/ActivePassBanner";
import { PassEndBridge } from "@/components/PassEndBridge";
import { MAX_PASS_AGE_MS, clearActivePass, loadActivePass, saveActivePass } from "@/lib/active-pass";

const ID = "44444444-4444-4444-8444-444444444444";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.pathname = "/child";
});
afterEach(cleanup);

describe("the lock screen when GameRun starts", () => {
  it("keeps the running pass there", () => {
    saveActivePass("child-1", { id: ID, startedAt: Date.now() - 60_000 });
    render(<PassEndBridge />);
    expect(mocks.keep).toHaveBeenCalledWith(ID);
  });

  it("removes a pass that no longer runs", () => {
    render(<PassEndBridge />);
    expect(mocks.keep).toHaveBeenCalledWith(null);
  });
});

describe("the running pass on the phone", () => {
  it("is saved per account and read back", () => {
    saveActivePass("child-1", { id: ID, startedAt: 1_000 });
    expect(loadActivePass("child-1", 2_000)).toEqual({ id: ID, startedAt: 1_000 });
    expect(loadActivePass("child-2", 2_000)).toBeNull();
    clearActivePass("child-1");
    expect(loadActivePass("child-1", 2_000)).toBeNull();
  });

  it("ignores what is broken, in the future or too old", () => {
    localStorage.setItem("gamerun.activePass.child-1", "{not json");
    expect(loadActivePass("child-1")).toBeNull();
    saveActivePass("child-1", { id: "nope", startedAt: 1 });
    expect(loadActivePass("child-1", 2)).toBeNull();
    saveActivePass("child-1", { id: ID, startedAt: 10_000_000 });
    expect(loadActivePass("child-1", 1_000)).toBeNull();
    expect(loadActivePass("child-1", 10_000_000 + MAX_PASS_AGE_MS + 1)).toBeNull();
  });
});

it("shows a running pass on Hem and leads back to it", () => {
  saveActivePass("child-1", { id: ID, startedAt: Date.now() - 125_000 });
  render(<ActivePassBanner />);
  const banner = screen.getByRole("button", { name: /Pass pågår · 2:0\d/ });
  fireEvent.click(banner);
  expect(mocks.navigate).toHaveBeenCalledWith("/pass?del=rorelse");
});

it("shows nothing on Hem without a running pass", () => {
  const { container } = render(<ActivePassBanner />);
  expect(container).toBeEmptyDOMElement();
});

it("opens the pass screen to end the pass when Avsluta pass on the lock screen was tapped elsewhere", () => {
  render(<PassEndBridge />);
  mocks.endRequested?.(ID);
  expect(mocks.navigate).toHaveBeenCalledWith(`/pass?del=rorelse&avsluta=${ID}`);
});

it("leaves it to the pass screen when it is open", () => {
  mocks.pathname = "/pass";
  render(<PassEndBridge />);
  mocks.endRequested?.(ID);
  expect(mocks.navigate).not.toHaveBeenCalled();
});
