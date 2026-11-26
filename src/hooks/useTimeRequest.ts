import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useParentLink } from "@/hooks/useParentLink";
import { supabase } from "@/integrations/supabase/client";
import { REQUEST_CHOICES } from "@/lib/lock-screen";

const CHECK_INTERVAL_MS = 15_000;

/**
 * Asking a parent for more screen time (screen_time_requests): who gets the request, whether one is
 * already waiting for an answer, and sending a new one. Used by the lock screen and by Hem.
 */
export function useTimeRequest() {
  const { profile } = useAuth();
  const { parent, loading } = useParentLink();
  /** Minutes of the request waiting for an answer, or null. */
  const [pending, setPending] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const childId = profile?.id;

  const check = useCallback(async () => {
    if (!childId || document.visibilityState === "hidden") return;
    const { data } = await supabase
      .from("screen_time_requests")
      .select("requested_minutes")
      .eq("child_id", childId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    setPending(data ? data.requested_minutes : null);
  }, [childId]);

  // A parent answers in their own app, so look again now and then.
  useEffect(() => {
    if (!childId) return;
    void check();
    const timer = setInterval(() => void check(), CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [childId, check]);

  const send = async (minutes: number) => {
    if (!childId || !parent?.id || sending) return false;
    if (!(REQUEST_CHOICES as readonly number[]).includes(minutes)) {
      toast.error(`Välj ${REQUEST_CHOICES.join(", ")} minuter`);
      return false;
    }
    setSending(true);
    try {
      const { error } = await supabase.from("screen_time_requests").insert({
        child_id: childId,
        parent_id: parent.id,
        requested_minutes: minutes,
        status: "pending",
      });
      if (error) throw error;
      setPending(minutes);
      return true;
    } catch (error) {
      console.error("Error sending request:", error);
      toast.error("Kunde inte skicka förfrågan");
      return false;
    } finally {
      setSending(false);
    }
  };

  return { parent, loading, pending, sending, send };
}
