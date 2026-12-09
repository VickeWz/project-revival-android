import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LockScreenView, type LockScreenRequest } from "@/components/lock/LockScreenView";

const request = (values: Partial<LockScreenRequest> = {}): LockScreenRequest => ({
  parentName: "Anna",
  loading: false,
  pending: null,
  sending: false,
  send: vi.fn().mockResolvedValue(true),
  ...values,
});

afterEach(cleanup);

it("says which app is locked, shows the time left and offers the two ways forward", () => {
  const go = vi.fn();
  render(<LockScreenView message={{ reason: "locked", title: "TikTok är låst", text: "Lås upp på Hem." }} balance={45} request={request()} onGoToGameRun={go} />);
  expect(screen.getByRole("heading", { name: "TikTok är låst" })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Skärmtid kvar" })).toHaveTextContent("45 min");
  fireEvent.click(screen.getByRole("button", { name: "Gå till GameRun" }));
  expect(go).toHaveBeenCalled();
  // The app's own light look, not the old dark wallpaper.
  expect(document.querySelector(".dark")).toBeNull();
});

it("leaves out the time left where it cannot open the app", () => {
  render(<LockScreenView message={{ reason: "limit", title: "Tidsgräns för YouTube", text: "Gränsen börjar om i morgon." }} balance={45} request={request()} onGoToGameRun={vi.fn()} />);
  expect(screen.queryByRole("region", { name: "Skärmtid kvar" })).not.toBeInTheDocument();
});

it("asks a parent for more time in a sheet", async () => {
  const send = vi.fn().mockResolvedValue(true);
  render(<LockScreenView message={{ reason: "locked", title: "TikTok är låst", text: "" }} balance={0} request={request({ send })} onGoToGameRun={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Be om mer skärmtid" }));
  expect(screen.getByRole("dialog", { name: "Be om mer skärmtid" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "15 minuter" }));
  fireEvent.click(screen.getByRole("button", { name: "Skicka förfrågan om 15 min" }));
  expect(await screen.findByText("Skickat!")).toBeInTheDocument();
  expect(send).toHaveBeenCalledWith(15);
});

it("shows a request that waits for an answer instead of the button", () => {
  render(<LockScreenView message={{ reason: "locked", title: "TikTok är låst", text: "" }} balance={5} request={request({ pending: 10 })} onGoToGameRun={vi.fn()} />);
  expect(screen.getByRole("status")).toHaveTextContent("Väntar på svar om 10 min");
  expect(screen.queryByRole("button", { name: "Be om mer skärmtid" })).not.toBeInTheDocument();
});
