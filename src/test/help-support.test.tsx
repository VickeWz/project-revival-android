import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ role: "parent" as "parent" | "child", navigate: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ profile: { id: "p1", role: mocks.role } }) }));
vi.mock("@/lib/router-compat", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("@/components/BottomNav", () => ({ BottomNav: () => null }));

import HelpSupport from "@/screens/HelpSupport";
import PrivacyPolicy from "@/screens/PrivacyPolicy";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.role = "parent";
});
afterEach(cleanup);

it("shows the parents' questions first to a parent and opens an answer", () => {
  render(<HelpSupport />);
  expect(screen.getByRole("tab", { name: "För föräldrar" })).toHaveAttribute("aria-selected", "true");
  fireEvent.click(screen.getByRole("button", { name: "Hur kopplar jag mitt barns konto?" }));
  expect(screen.getByText(/Barnet öppnar Profil → Koppla förälder/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Hur låser jag upp mina appar?" })).not.toBeInTheDocument();
});

it("shows the children's questions first to a child", () => {
  mocks.role = "child";
  render(<HelpSupport />);
  expect(screen.getByRole("tab", { name: "För barn" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("button", { name: "Varför gav passet ingen tid?" })).toBeInTheDocument();
});

it("links from an answer and from the page to Integritet", () => {
  render(<HelpSupport />);
  fireEvent.click(screen.getByRole("button", { name: "Vad sparas om mitt barn?" }));
  fireEvent.click(screen.getByRole("button", { name: "Läs mer om integritet" }));
  expect(mocks.navigate).toHaveBeenLastCalledWith("/privacy-policy");
  fireEvent.click(screen.getByRole("button", { name: /Integritet/ }));
  expect(mocks.navigate).toHaveBeenCalledTimes(2);
});

it("shows privacy as a short summary with details under Läs mer", () => {
  render(<PrivacyPolicy />);
  const summary = screen.getByRole("region", { name: "I korthet" });
  expect(summary.querySelectorAll("li")).toHaveLength(5);
  expect(screen.getByText("GPS bara under pass")).toBeInTheDocument();
  // The details are folded away until opened.
  expect(screen.queryByText(/lämnar den aldrig/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Låset på barnets telefon/ }));
  expect(screen.getByText(/lämnar den aldrig/)).toBeVisible();
  for (const title of ["Uppgifter som sparas", "Vem ser vad", "AI-sammanfattning", "Så skyddas uppgifterna", "Dina val"]) {
    expect(screen.getByRole("button", { name: new RegExp(title) })).toBeInTheDocument();
  }
  fireEvent.click(screen.getByRole("button", { name: "Inställningar" }));
  expect(mocks.navigate).toHaveBeenCalledWith("/settings");
});
