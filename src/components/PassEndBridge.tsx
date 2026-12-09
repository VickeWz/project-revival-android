import { useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useLocation, useNavigate } from "@/lib/router-compat";
import { loadActivePass } from "@/lib/active-pass";
import { keepPassLive, onPassEndRequested } from "@/services/passLive";

/**
 * "Avsluta pass" on the lock screen opened GameRun on another screen (or GameRun had been closed):
 * open the pass screen, which continues the pass and ends it (`?avsluta=<id>`). On the pass screen
 * itself the screen's own listener ends it. When GameRun starts it also tells the phone which pass
 * runs, so the lock screen keeps that one and drops any other (`keepPassLive`).
 */
export function PassEndBridge() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const path = useRef(location.pathname);
  path.current = location.pathname;
  const child = profile?.role === "child";

  useEffect(() => {
    if (!child || !profile?.id) return;
    void keepPassLive(loadActivePass(profile.id)?.id ?? null);
  }, [child, profile?.id]);

  useEffect(() => {
    if (!child) return;
    return onPassEndRequested((id) => {
      if (!id || path.current === "/pass") return;
      navigate(`/pass?del=rorelse&avsluta=${encodeURIComponent(id)}`);
    });
  }, [child, navigate]);

  return null;
}
