import { useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useLocation, useNavigate } from "@/lib/router-compat";
import { onPassEndRequested } from "@/services/passLive";

/**
 * "Avsluta pass" on the lock screen opened GameRun on another screen (or GameRun had been closed):
 * open the pass screen, which continues the pass and ends it (`?avsluta=<id>`). On the pass screen
 * itself the screen's own listener ends it.
 */
export function PassEndBridge() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const path = useRef(location.pathname);
  path.current = location.pathname;
  const child = profile?.role === "child";

  useEffect(() => {
    if (!child) return;
    return onPassEndRequested((id) => {
      if (!id || path.current === "/pass") return;
      navigate(`/pass?del=rorelse&avsluta=${encodeURIComponent(id)}`);
    });
  }, [child, navigate]);

  return null;
}
