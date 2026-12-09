import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChallengeList } from "@/components/challenges/ChallengeList";
import {
  CHALLENGES_SHOWN, DEFAULT_CHALLENGES, claimTimeLeft, orderForList, parseChallenges, parseClaims, withoutProgress,
  type ChallengeProgress,
} from "@/lib/movement-challenges";

afterEach(cleanup);

const all = (changes: Record<string, Partial<ChallengeProgress>> = {}): ChallengeProgress[] =>
  withoutProgress(DEFAULT_CHALLENGES).map((challenge) => ({ ...challenge, periodStart: challenge.period === "day" ? "2026-12-08" : "2026-12-07", ...changes[challenge.id] }));

describe("claiming challenges", () => {
  it("reads whether a done challenge is claimed or can be claimed", () => {
    const [row] = parseChallenges([{
      id: "dag-1km", title: "Dagens kilometer", period: "day", kind: "distance", target: 1000, reward_minutes: 5, progress: 1200,
      rewarded: true, period_start: "2026-12-08", claimed: false, claimable: true, claim_expires_at: "2026-12-10T10:00:00Z",
    }]);
    expect(row).toMatchObject({ periodStart: "2026-12-08", claimable: true, claimed: false, claimExpiresAt: "2026-12-10T10:00:00Z" });
    // A database before prompt 13 has none of these: nothing can be claimed.
    const [old] = parseChallenges([{ id: "dag-1km", title: "Dagens kilometer", period: "day", kind: "distance", target: 1000, rewarded: true }]);
    expect(old).toMatchObject({ claimable: false, claimed: false, claimExpiresAt: null });
  });

  it("reads the claims list and skips broken rows", () => {
    const claims = parseClaims([
      { id: "dag-2km", title: "Två kilometer i dag", period: "day", period_start: "2026-12-07", minutes: 10, expires_at: "2026-12-09T18:00:00Z" },
      { id: "x", title: "Saknar tid", period: "day", period_start: "2026-12-07", minutes: 10 },
    ]);
    expect(claims).toEqual([{ id: "dag-2km", title: "Två kilometer i dag", period: "day", periodStart: "2026-12-07", minutes: 10, expiresAt: "2026-12-09T18:00:00Z" }]);
  });

  it("puts challenges to claim first and done ones last", () => {
    const week = all({
      "vecka-5km": { rewarded: true, claimed: true, progress: 5000 },
      "langpass-10km": { rewarded: true, claimable: true, progress: 10000 },
    }).filter((challenge) => challenge.period === "week");
    const ordered = orderForList(week).map((challenge) => challenge.id);
    expect(ordered[0]).toBe("langpass-10km");
    expect(ordered[ordered.length - 1]).toBe("vecka-5km");
    expect(ordered[1]).toBe("vecka-10km");
  });

  it("puts pinned challenges first, the latest pinned on top", () => {
    const week = all({ "langpass-10km": { rewarded: true, claimable: true, progress: 10000 } }).filter((challenge) => challenge.period === "week");
    const others = week.filter((challenge) => challenge.id !== "langpass-10km");
    const last = others[others.length - 1]!.id;
    const second = others[others.length - 2]!.id;
    const ordered = orderForList(week, [second, last]).map((challenge) => challenge.id);
    expect(ordered.slice(0, 3)).toEqual([last, second, "langpass-10km"]);
  });

  it("says how long is left to claim", () => {
    const now = Date.parse("2026-12-08T12:00:00Z");
    expect(claimTimeLeft("2026-12-10T11:00:00Z", now)).toBe("47 h kvar att hämta");
    expect(claimTimeLeft("2026-12-08T12:30:00Z", now)).toBe("Mindre än en timme kvar att hämta");
    expect(claimTimeLeft(null, now)).toBeNull();
  });
});

describe("ChallengeList", () => {
  it("moves a challenge pinned under Visa alla to the top, and keeps it shown when the list is closed", () => {
    const challenges = all();
    const { rerender } = render(<ChallengeList challenges={challenges} ready pinned={[]} onTogglePin={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Visa alla 11" }));
    const week = () => within(screen.getByRole("list", { name: "Den här veckan" })).getAllByRole("listitem");
    const bottom = week()[week().length - 1]!;
    const bottomTitle = within(bottom).getByRole("button", { name: /Fäst/ }).getAttribute("aria-label");
    const id = challenges.filter((challenge) => challenge.period === "week").find((challenge) => bottomTitle?.includes(challenge.title))!.id;
    rerender(<ChallengeList challenges={challenges} ready pinned={[id]} onTogglePin={() => {}} />);
    expect(week()[0]).toHaveTextContent(challenges.find((challenge) => challenge.id === id)!.title);
    fireEvent.click(screen.getByRole("button", { name: "Visa färre" }));
    expect(week()).toHaveLength(CHALLENGES_SHOWN);
    expect(week()[0]).toHaveTextContent(challenges.find((challenge) => challenge.id === id)!.title);
  });

  it("shows a few per period and the rest behind Visa alla", () => {
    render(<ChallengeList challenges={all()} ready />);
    const week = screen.getByRole("list", { name: "Den här veckan" });
    expect(within(week).getAllByRole("listitem")).toHaveLength(CHALLENGES_SHOWN);
    fireEvent.click(screen.getByRole("button", { name: "Visa alla 11" }));
    expect(within(screen.getByRole("list", { name: "Den här veckan" })).getAllByRole("listitem")).toHaveLength(11);
    fireEvent.click(screen.getByRole("button", { name: "Visa färre" }));
    expect(within(screen.getByRole("list", { name: "Den här veckan" })).getAllByRole("listitem")).toHaveLength(CHALLENGES_SHOWN);
    expect(screen.getByRole("button", { name: "Visa alla 4" })).toBeInTheDocument();
  });

  it("claims a done challenge with Hämta, also one from yesterday", () => {
    const onClaim = vi.fn();
    render(
      <ChallengeList
        challenges={all({ "dag-3km": { rewarded: true, claimable: true, progress: 3000, claimExpiresAt: new Date(Date.now() + 40 * 3_600_000).toISOString() } })}
        ready
        claimsReady
        claims={[
          { id: "dag-3km", title: "Tre kilometer i dag", period: "day", periodStart: "2026-12-08", minutes: 15, expiresAt: new Date(Date.now() + 40 * 3_600_000).toISOString() },
          { id: "dag-2km", title: "Två kilometer i dag", period: "day", periodStart: "2026-12-07", minutes: 10, expiresAt: new Date(Date.now() + 5 * 3_600_000).toISOString() },
        ]}
        onClaim={onClaim}
      />,
    );
    // Today's done challenge comes first in its group, with its own button.
    const today = screen.getByRole("list", { name: "I dag" });
    expect(within(today).getAllByRole("listitem")[0]).toHaveTextContent("Tre kilometer i dag");
    fireEvent.click(screen.getByRole("button", { name: "Hämta 15 minuter för Tre kilometer i dag" }));
    expect(onClaim).toHaveBeenLastCalledWith(expect.objectContaining({ id: "dag-3km", periodStart: "2026-12-08" }));
    // Yesterday's is listed above under Att hämta.
    const earlier = screen.getByRole("list", { name: "Att hämta" });
    expect(within(earlier).getByText("Två kilometer i dag")).toBeInTheDocument();
    fireEvent.click(within(earlier).getByRole("button", { name: "Hämta 10 minuter för Två kilometer i dag" }));
    expect(onClaim).toHaveBeenLastCalledWith(expect.objectContaining({ id: "dag-2km", periodStart: "2026-12-07" }));
  });

  it("marks claimed and run-out challenges, and keeps the old look before the database has Hämta", () => {
    const { unmount } = render(
      <ChallengeList
        challenges={all({ "dag-1km": { rewarded: true, claimed: true, progress: 1000 }, "dag-2km": { rewarded: true, progress: 2000 } })}
        ready
        claimsReady
        onClaim={vi.fn()}
      />,
    );
    // Done ones are last, so the second one is behind Visa alla.
    fireEvent.click(screen.getByRole("button", { name: "Visa alla 4" }));
    expect(screen.getByText("Hämtad")).toBeInTheDocument();
    expect(screen.getByText("Gick ut")).toBeInTheDocument();
    unmount();
    render(<ChallengeList challenges={all({ "dag-1km": { rewarded: true, progress: 1000 } })} ready />);
    fireEvent.click(screen.getByRole("button", { name: "Visa alla 4" }));
    expect(screen.queryByRole("button", { name: /Hämta/ })).toBeNull();
    expect(screen.getByText("Klar")).toBeInTheDocument();
  });
});
