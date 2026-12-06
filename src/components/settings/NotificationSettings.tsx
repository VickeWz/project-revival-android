import { useEffect, useState } from "react";
import { Bell, Footprints, Hourglass } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Group, Row } from "@/components/settings/SettingsList";
import {
  EXPIRY_WARNING_HOURS, MOVE_REMINDER_HOUR, UNLOCK_WARNING_MINUTES, useNotificationSettings, type NotificationPrefs,
} from "@/lib/notifications";
import {
  notificationPermission, notificationsAvailable, requestNotificationPermission, type NotificationPermission,
} from "@/services/localNotifications";

const KINDS: ReadonlyArray<{ key: keyof NotificationPrefs; icon: typeof Bell; title: string; description: string }> = [
  { key: "unlockEnding", icon: Bell, title: "Skärmtiden snart slut", description: `${UNLOCK_WARNING_MINUTES} minuter innan och när den tar slut` },
  { key: "expiring", icon: Hourglass, title: "Tid som går ut", description: `${EXPIRY_WARNING_HOURS} timmar innan minuter går ut` },
  { key: "moveReminder", icon: Footprints, title: "Påminnelse att röra på dig", description: `Kl. ${MOVE_REMINDER_HOUR} de dagar du inte har gjort ett pass` },
];

/**
 * The child's switches for GameRun's notifications on this phone. Turning one on asks the phone for
 * permission when it has not been given; when the phone says no, the child is told where to turn it on.
 */
export function NotificationSettings({ profileId }: { profileId: string | undefined }) {
  const { settings, update } = useNotificationSettings(profileId);
  const available = notificationsAvailable();
  const [permission, setPermission] = useState<NotificationPermission>(available ? "prompt" : "unavailable");

  // Read again when the child comes back from the phone's settings.
  useEffect(() => {
    if (!available) return;
    const read = () => {
      if (document.visibilityState === "visible") void notificationPermission().then(setPermission);
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [available]);

  const toggle = async (key: keyof NotificationPrefs, on: boolean) => {
    update({ [key]: on });
    if (!on || permission === "granted") return;
    const result = await requestNotificationPermission();
    setPermission(result);
    if (result === "denied") toast.error("Notiser är avstängda för GameRun", { description: "Slå på dem i telefonens inställningar." });
  };

  return (
    <Group title="Notiser">
      {KINDS.map(({ key, icon: Icon, title, description }) => (
        <Row
          key={key}
          icon={<Icon className="h-5 w-5" />}
          title={title}
          description={description}
          action={
            <Switch
              aria-label={title}
              checked={available && settings[key]}
              onCheckedChange={(on) => void toggle(key, on)}
              disabled={!available}
            />
          }
        />
      ))}
      {(!available || permission === "denied") && (
        <li role="status" className="px-4 py-3 text-sm text-muted-foreground">
          {available ? "Notiser är avstängda för GameRun i telefonens inställningar." : "Notiser finns bara i GameRun-appen på telefonen."}
        </li>
      )}
    </Group>
  );
}
