import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { untypedRpc } from "@/lib/untyped-db";

/** The word a parent types to confirm that an account is deleted for good. */
export const DELETE_WORD = "RADERA";
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_NAME_LENGTH = 40;

export const deleteResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("deleted") }),
  /** A child linked to a parent needs the parent's code (the same one as for locked apps). */
  z.object({ status: z.literal("code_required") }),
  z.object({ status: z.literal("invalid"), attemptsRemaining: z.number().int().min(0).max(4) }),
  z.object({ status: z.literal("blocked"), blockedUntil: z.string() }),
]);
export type DeleteResult = z.infer<typeof deleteResultSchema>;

/** Deletes the signed-in account for good (Lovable prompt 14, `delete_my_account`). */
export async function deleteMyAccount(code?: string): Promise<DeleteResult> {
  const { data, error } = await untypedRpc("delete_my_account", { p_code: code?.trim() || null });
  if (error) throw error;
  return deleteResultSchema.parse(data);
}

/** A parent deletes a linked child's account for good (`delete_child_account`). */
export async function deleteChildAccount(childId: string): Promise<void> {
  const { error } = await untypedRpc("delete_child_account", { p_child_id: childId });
  if (error) throw error;
}

/** A name to save, or null when it is empty or too long. */
export function cleanName(name: string): string | null {
  const clean = name.replace(/\s+/g, " ").trim();
  return clean.length > 0 && clean.length <= MAX_NAME_LENGTH ? clean : null;
}

export async function saveDisplayName(profileId: string, name: string): Promise<void> {
  const clean = cleanName(name);
  if (!clean) throw new Error("Ogiltigt namn");
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: clean })
    .eq("id", profileId);
  if (error) throw error;
}

/** Why a new password cannot be used, or null when it can. */
export function passwordProblem(password: string, repeat: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH)
    return `Lösenordet behöver minst ${MIN_PASSWORD_LENGTH} tecken.`;
  if (password !== repeat) return "Lösenorden är inte lika.";
  return null;
}

export async function changePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/** Supabase sends a link to the new address; the address changes when it is opened. */
export async function changeEmail(email: string): Promise<void> {
  const { error } = await supabase.auth.updateUser(
    { email: email.trim() },
    { emailRedirectTo: window.location.origin },
  );
  if (error) throw error;
}

/** "Elsa" → "Elsas", "Elias" → "Elias". */
export const genitive = (name: string) => (/[sxz]$/i.test(name) ? name : `${name}s`);
