import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { untypedFrom, untypedRpc } from "@/lib/untyped-db";
import {
  EMPTY_MOVEMENT_SETTINGS,
  movementFormula,
  parseMovementSettings,
  type MovementSettings,
} from "@/lib/movement-formula";

/** The parent's settings for a child (daily_screen_time_settings; the child reads its own row). */
export async function loadMovementSettings(childId: string): Promise<MovementSettings> {
  // "*" so that a database without the new columns (before Lovable prompt 7) still answers.
  const { data, error } = await untypedFrom("daily_screen_time_settings").select("*").eq("child_id", childId).maybeSingle();
  if (error) throw error;
  return parseMovementSettings(data);
}

/** Parents only. Every field is saved as given; null means "by age" or the default cap. */
export async function saveMovementSettings(childId: string, settings: MovementSettings): Promise<MovementSettings> {
  const { data, error } = await untypedRpc("set_movement_formula", {
    p_child_id: childId,
    p_birth_year: settings.birthYear,
    p_steps_per_minute: settings.stepsPerMinute,
    p_minutes_per_km: settings.minutesPerKm,
    p_daily_steps_max_minutes: settings.dailyStepsMaxMinutes,
  });
  if (error) throw error;
  return parseMovementSettings(data);
}

const queryKey = (profileId: string | undefined) => ["movement-formula", profileId];

/**
 * The child's movement formula: the signed-in child's own, or the given child's for a parent.
 * Until the settings have loaded (or when they cannot be read) it is the standard for an unknown age.
 */
export function useMovementFormula(childId?: string) {
  const { profile } = useAuth();
  const profileId = childId ?? (profile?.role === "child" ? profile.id : undefined);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKey(profileId),
    enabled: Boolean(profileId),
    staleTime: 60_000,
    queryFn: () => loadMovementSettings(profileId as string),
  });
  const settings = query.data ?? EMPTY_MOVEMENT_SETTINGS;
  const save = async (next: MovementSettings) => {
    if (!profileId) throw new Error("Barnkonto saknas");
    const saved = await saveMovementSettings(profileId, next);
    queryClient.setQueryData(queryKey(profileId), saved);
    return saved;
  };
  return {
    settings,
    formula: movementFormula(settings),
    loading: Boolean(profileId) && query.isPending,
    error: query.error,
    save,
  };
}
