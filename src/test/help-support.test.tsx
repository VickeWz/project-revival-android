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

it("lists what the privacy page covers without empty rows", () => {
  render(<PrivacyPolicy />);
  for (const heading of ["Det här använder GameRun", "Vem ser vad", "Låset på barnets telefon", "AI-sammanfattning", "Så skyddas uppgifterna", "Dina val"]) {
    expect(screen.getByRole("region", { name: heading })).toBeInTheDocument();
  }
  for (const item of screen.getAllByRole("listitem")) expect(item.textContent?.trim()).not.toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Inställningar" }));
  expect(mocks.navigate).toHaveBeenCalledWith("/settings");
});
