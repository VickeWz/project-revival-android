import { z } from "zod";
import { missingInDatabase } from "@/lib/daily-screen-time";
import { untypedFrom, untypedRpc } from "@/lib/untyped-db";

/**
 * One child account per phone, and one phone per child account (child_devices). The child's app binds
 * the account to its phone at every start (bind_child_device); another phone is refused and signed out,
 * and redeem_screen_time only unlocks the bound phone. A parent moves the account with release_child_device.
 * Parent accounts are never bound.
 */
export type BindStatus = "ok" | "other_device" | "device_taken" | "not_child" | "unavailable";

const bindSchema = z.object({ status: z.enum(["ok", "other_device", "device_taken", "not_child"]) });

/** Binds the signed-in child to this phone. "unavailable": the database has no binding yet. */
export async function bindChildDevice(deviceId: string, platform: "ios" | "android"): Promise<BindStatus> {
  const { data, error } = await untypedRpc("bind_child_device", { p_device_id: deviceId, p_platform: platform });
  if (error) {
    if (missingInDatabase(error)) return "unavailable";
    throw error;
  }
  return bindSchema.parse(data).status;
}

/** Why the child cannot use this phone, for the sign-in screen. */
export function deviceBlockedMessage(status: BindStatus): string | null {
  if (status === "other_device") return "Ditt konto används redan på en annan telefon. Be en förälder trycka på Flytta under Telefon på din sida.";
  if (status === "device_taken") return "Den här telefonen används redan av ett annat barnkonto. Logga in med det kontot, eller be en förälder flytta det.";
  return null;
}

export interface ChildDevice {
  platform: "ios" | "android";
  boundAt: string;
  lastSeenAt: string;
}

/** For the parent: the phone a child is bound to, or null (none yet, or no binding in the database). */
export async function loadChildDevice(childId: string): Promise<ChildDevice | null> {
  const { data, error } = await untypedFrom("child_devices").select("*").eq("child_id", childId).maybeSingle();
  if (error || !data) return null;
  const row = data as { platform: "ios" | "android"; bound_at: string; last_seen_at: string };
  return { platform: row.platform, boundAt: row.bound_at, lastSeenAt: row.last_seen_at };
}

/** For the parent: frees the account so it can be used on a new phone. */
export async function releaseChildDevice(childId: string): Promise<void> {
  const { error } = await untypedRpc("release_child_device", { p_child_id: childId });
  if (error) throw error;
}
