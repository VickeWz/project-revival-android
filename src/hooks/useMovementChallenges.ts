import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { missingInDatabase } from "@/lib/daily-screen-time";
import { untypedRpc } from "@/lib/untyped-db";
import {
  DEFAULT_CHALLENGES, parseChallenges, parseClaims, withoutProgress, type ChallengeClaim, type ChallengeProgress,
} from "@/lib/movement-challenges";

export interface ChallengesState {
  challenges: ChallengeProgress[];
  /** false before the database has challenges (Lovable prompt 7): the list is shown without progress. */
  ready: boolean;
  /** Done challenges waiting for Hämta, this period's and earlier ones (Lovable prompt 13). */
  claims: ChallengeClaim[];
  /** false before Lovable prompt 13: a pass still gives a challenge's minutes at once and nothing is claimed. */
  claimsReady: boolean;
}

/** The signed-in child's challenges with today's and this week's progress, and what is ready to claim. */
export async function loadMovementChallenges(): Promise<ChallengesState> {
  const [today, claims] = await Promise.all([
    untypedRpc("movement_challenges_today", {}),
    untypedRpc("movement_challenge_claims", {}),
  ]);
  if (today.error) {
    if (missingInDatabase(today.error)) return { challenges: withoutProgress(DEFAULT_CHALLENGES), ready: false, claims: [], claimsReady: false };
    throw today.error;
  }
  if (claims.error && !missingInDatabase(claims.error)) throw claims.error;
  return {
    challenges: parseChallenges(today.data),
    ready: true,
    claims: claims.error ? [] : parseClaims(claims.data),
    claimsReady: !claims.error,
  };
}

export interface ClaimResult {
  /** The challenge's reward. */
  minutes: number;
  /** What reached the balance: less than minutes when the parent's max per day is reached, 0 if already claimed. */
  added: number;
  /** It had been claimed before (a repeated tap). */
  already: boolean;
  balance: number;
}

/** The challenge's time ran out (48 hours after it was done). */
export class ClaimExpiredError extends Error {}

/** Hämta: gives a done challenge's minutes once (claim_movement_challenge, Lovable prompt 13). */
export async function claimMovementChallenge(claim: { id: string; periodStart: string }): Promise<ClaimResult> {
  const { data, error } = await untypedRpc("claim_movement_challenge", { p_challenge_id: claim.id, p_period_start: claim.periodStart });
  if (error) {
    if (/Claim expired/i.test(error.message ?? "")) throw new ClaimExpiredError(error.message);
    throw error;
  }
  const row = (data && typeof data === "object" ? data : {}) as { minutes?: unknown; added?: unknown; already?: unknown; balance?: unknown };
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0);
  return { minutes: number(row.minutes), added: number(row.added), already: row.already === true, balance: number(row.balance) };
}

export function useMovementChallenges() {
  const { profile } = useAuth();
  const isChild = profile?.role === "child";
  const query = useQuery({
    queryKey: ["movement-challenges", profile?.id],
    enabled: isChild,
    staleTime: 30_000,
    queryFn: loadMovementChallenges,
  });
  return {
    challenges: query.data?.challenges ?? [],
    ready: query.data?.ready ?? false,
    claims: query.data?.claims ?? [],
    claimsReady: query.data?.claimsReady ?? false,
    loading: isChild && query.isPending,
    error: query.error,
    refresh: () => void query.refetch(),
  };
}
