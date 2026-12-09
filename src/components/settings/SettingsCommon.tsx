import { useEffect, useState } from "react";
import { Heart, HelpCircle, Loader2, LogOut, Shield, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { GameRunLogo } from "@/components/GameRunLogo";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Group, Row } from "@/components/settings/SettingsList";
import { useAuth } from "@/hooks/useAuth";
import { healthAccessHint, healthAppName } from "@/lib/platform";
import { useNavigate } from "@/lib/router-compat";
import { cn } from "@/lib/utils";
import { healthKitService } from "@/services/healthKit";

export const APP_VERSION = "1.0.0";

/** Who is signed in: a navy circle with the first letter, the name and a line under it. */
export function ProfileHeader({
  name,
  line,
  size = "lg",
}: {
  name: string;
  line: string;
  size?: "lg" | "md";
}) {
  return (
    <section className="flex items-center gap-4">
      <div
        aria-hidden="true"
        className={cn(
          "bg-primary-gradient flex shrink-0 items-center justify-center rounded-full font-display font-bold text-primary-foreground",
          size === "lg" ? "h-16 w-16 text-2xl" : "h-14 w-14 text-xl",
        )}
      >
        {name.charAt(0).toUpperCase()}
      </div>
      <div className="min-w-0">
        <p
          className={cn(
            "truncate font-display font-bold",
            size === "lg" ? "text-[22px]" : "text-xl",
          )}
        >
          {name}
        </p>
        <p className="truncate text-sm text-muted-foreground">{line}</p>
      </div>
    </section>
  );
}

/** Hjälp: privacy, help and the introduction again. */
export function HelpGroup() {
  const navigate = useNavigate();
  return (
    <Group title="Hjälp">
      <Row
        icon={<Shield className="h-5 w-5" />}
        title="Integritet"
        onClick={() => navigate("/privacy-policy")}
      />
      <Row
        icon={<HelpCircle className="h-5 w-5" />}
        title="Hjälp och support"
        onClick={() => navigate("/help-support")}
      />
      <Row
        icon={<Sparkles className="h-5 w-5" />}
        title="Visa introduktionen igen"
        onClick={() => navigate("/onboarding?igen=1")}
      />
    </Group>
  );
}

/** Logga ut. A child is asked first, since earning and unlocking stop until they sign in again. */
export function SignOutButton({ confirm }: { confirm: boolean }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const leave = async () => {
    setBusy(true);
    try {
      await signOut();
      navigate("/");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => (confirm ? setAsking(true) : void leave())}
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        ) : (
          <LogOut className="h-5 w-5" aria-hidden="true" />
        )}
        Logga ut
      </button>
      {confirm && (
        <AlertDialog open={asking} onOpenChange={setAsking}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Logga ut?</AlertDialogTitle>
              <AlertDialogDescription>
                Du behöver logga in igen för att tjäna och använda skärmtid. Låsta appar fortsätter
                vara låsta.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Avbryt</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => void leave()}
                className="bg-danger text-danger-foreground hover:bg-danger/90"
              >
                Logga ut
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}

export function AppFooter() {
  return (
    <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
      <GameRunLogo label={null} className="h-11 w-11" />
      <p>GameRun {APP_VERSION}</p>
    </div>
  );
}

const HEALTH_KEY = "healthkit_enabled";

/**
 * Hälsa (iPhone) or Health Connect (Android) as a status rather than a switch: GameRun counts no steps
 * without it. Tapping asks the phone again; the phone keeps the real permission, this row remembers the answer.
 */
export function HealthRow() {
  const available = healthKitService.isAvailable();
  const name = healthAppName();
  const [connected, setConnected] = useState(false);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    try {
      setConnected(available && localStorage.getItem(HEALTH_KEY) === "true");
    } catch {
      setConnected(false);
    }
  }, [available]);

  const connect = async () => {
    if (asking) return;
    setAsking(true);
    try {
      const granted = await healthKitService.requestAuthorization({ prompt: true });
      try {
        localStorage.setItem(HEALTH_KEY, granted ? "true" : "false");
      } catch {
        // Storage can be unavailable; the phone still remembers the permission.
      }
      setConnected(granted);
      if (granted)
        toast.success(`${name} är ansluten`, { description: "Dina steg och din distans hämtas." });
      else toast.error(`Ingen åtkomst till ${name}`, { description: healthAccessHint() });
    } catch {
      toast.error(`Kunde inte ansluta till ${name}`, {
        description: "Försök igen eller kontrollera telefonens inställningar.",
      });
    } finally {
      setAsking(false);
    }
  };

  const badge = !available ? null : connected ? (
    <span className="shrink-0 rounded-full bg-reward/10 px-2.5 py-0.5 text-xs font-bold text-reward">
      Ansluten
    </span>
  ) : (
    <span className="shrink-0 rounded-full bg-[#FFF4E0] px-2.5 py-0.5 text-xs font-bold text-[#8A5300]">
      Inte ansluten
    </span>
  );

  return (
    <Row
      icon={asking ? <Loader2 className="h-5 w-5 animate-spin" /> : <Heart className="h-5 w-5" />}
      title={name}
      description={
        !available
          ? "Bara i GameRun-appen på telefonen"
          : connected
            ? "Steg och distans hämtas"
            : "Tryck för att ansluta. Utan den räknas inga steg."
      }
      {...(badge ? { action: badge } : {})}
      {...(available ? { onClick: () => void connect() } : {})}
    />
  );
}
