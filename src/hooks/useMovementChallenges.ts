import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { missingInDatabase } from "@/lib/daily-screen-time";
import { untypedRpc } from "@/lib/untyped-db";
import { DEFAULT_CHALLENGES, parseChallenges, withoutProgress, type ChallengeProgress } from "@/lib/movement-challenges";

export interface ChallengesState {
  challenges: ChallengeProgress[];
  /** false before the database has challenges (Lovable prompt 7): the list is shown without progress. */
  ready: boolean;
}

/** The signed-in child's challenges with today's and this week's progress. */
export async function loadMovementChallenges(): Promise<ChallengesState> {
  const { data, error } = await untypedRpc("movement_challenges_today", {});
  if (error) {
    if (missingInDatabase(error)) return { challenges: withoutProgress(DEFAULT_CHALLENGES), ready: false };
    throw error;
  }
  return { challenges: parseChallenges(data), ready: true };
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
    loading: isChild && query.isPending,
    error: query.error,
    refresh: () => void query.refetch(),
  };
}
