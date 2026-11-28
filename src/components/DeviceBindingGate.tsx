import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { bindChildDevice, deviceBlockedMessage } from "@/lib/device-binding";
import { screenTimeAvailable, screenTimePlugin } from "@/services/screenTime";

/**
 * In the GameRun app on a phone: binds a signed-in child account to this phone once per app run,
 * and signs the child out with an explanation when the account belongs to another phone (or this
 * phone to another child). Renders nothing.
 */
export function DeviceBindingGate() {
  const { profile, signOut } = useAuth();
  const bound = useRef<string | null>(null);
  const signOutRef = useRef(signOut);
  signOutRef.current = signOut;

  useEffect(() => {
    const childId = profile?.role === "child" ? profile.id : undefined;
    if (!childId || bound.current === childId || !screenTimeAvailable()) return;
    let cancelled = false;
    void (async () => {
      try {
        const { deviceId } = await screenTimePlugin.status();
        const platform = Capacitor.getPlatform() === "android" ? "android" : "ios";
        const status = await bindChildDevice(deviceId, platform);
        if (cancelled) return;
        const blocked = deviceBlockedMessage(status);
        if (blocked) {
          toast.error("Kan inte logga in på den här telefonen", { description: blocked, duration: 12000 });
          await signOutRef.current();
          return;
        }
        bound.current = childId;
      } catch (error) {
        // Offline or a hiccup: try again at the next start. The server still refuses unlocks elsewhere.
        console.warn("Kunde inte koppla kontot till telefonen:", error);
      }
    })();
    return () => { cancelled = true; };
  }, [profile?.id, profile?.role]);

  return null;
}
