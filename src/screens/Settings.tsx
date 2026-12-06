import { useEffect, useState } from "react";
import { GameRunLogo } from "@/components/GameRunLogo";
import { Clock, Heart, HelpCircle, LogOut, Shield, Sparkles, Target, User } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { AppScreen } from "@/components/layout/AppScreen";
import { ThemeChoice } from "@/components/ThemeChoice";
import { ActivityGoalModal } from "@/components/settings/ActivityGoalModal";
import { NotificationSettings } from "@/components/settings/NotificationSettings";
import { Group, Row } from "@/components/settings/SettingsList";
import { WatchRow } from "@/components/settings/WatchSettings";
import { useAuth } from "@/hooks/useAuth";
import { useActivityGoal } from "@/hooks/useActivityGoal";
import { useMovementFormula } from "@/hooks/useMovementFormula";
import { describeKm, describeSteps } from "@/lib/movement-formula";
import { useNavigate } from "@/lib/router-compat";
import { healthKitService } from "@/services/healthKit";
import { healthAccessHint, healthAppName } from "@/lib/platform";

/**
 * Health permission stays on the phone; the step goal is shared through the child's profile.
 */
export default function Settings() {
  const navigate = useNavigate();
  const { profile, signOut } = useAuth();
  const isChild = profile?.role === "child";
  const { dailyStepGoal, updateGoal, loading: goalLoading, error: goalError } = useActivityGoal();
  const { formula } = useMovementFormula();
  const [healthKitEnabled, setHealthKitEnabled] = useState(false);
  const [isHealthKitAvailable] = useState(healthKitService.isAvailable());
  const [goalModalOpen, setGoalModalOpen] = useState(false);

  useEffect(() => {
    if (isHealthKitAvailable) setHealthKitEnabled(localStorage.getItem("healthkit_enabled") === "true");
  }, [isHealthKitAvailable]);

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  const handleHealthKitToggle = async (enabled: boolean) => {
    if (!enabled) {
      setHealthKitEnabled(false);
      localStorage.setItem("healthkit_enabled", "false");
      toast.success(`${healthAppName()} är avstängt`);
      return;
    }
    try {
      if (await healthKitService.requestAuthorization({ prompt: true })) {
        setHealthKitEnabled(true);
        localStorage.setItem("healthkit_enabled", "true");
        toast.success(`Åtkomst till ${healthAppName()} begärd!`, { description: "Dina steg kan nu hämtas." });
      } else {
        toast.error(`Ingen åtkomst till ${healthAppName()}`, { description: healthAccessHint() });
      }
    } catch {
      toast.error(`Kunde inte ansluta till ${healthAppName()}`, { description: "Försök igen eller kontrollera telefonens inställningar." });
    }
  };

  return (
    <AppScreen
      nav={isChild}
      back={{ label: isChild ? "Profil" : "Översikt", onClick: () => navigate(isChild ? "/profile" : "/parent") }}
      title="Inställningar"
    >
      {isChild ? (
        <Group title="Hälsa och aktivitet">
          <Row
            icon={<Heart className="h-5 w-5" />}
            title={healthAppName()}
            description={isHealthKitAvailable ? "Hämta steg och distans" : "Endast i GameRun-appen på telefonen"}
            action={
              <Switch
                aria-label={healthAppName()}
                checked={healthKitEnabled}
                onCheckedChange={(enabled) => void handleHealthKitToggle(enabled)}
                disabled={!isHealthKitAvailable}
              />
            }
          />
          <WatchRow profileId={profile?.id} />
          <Row
            icon={<Target className="h-5 w-5" />}
            title="Dagligt stegmål"
            description={goalLoading ? "Laddar…" : goalError ? "Kunde inte hämta stegmålet" : `${dailyStepGoal.toLocaleString("sv-SE")} steg`}
            {...(!goalLoading && !goalError ? { onClick: () => setGoalModalOpen(true) } : {})}
          />
          <Row icon={<Clock className="h-5 w-5" />} title="Skärmtid från rörelse" description={`${describeSteps(formula)} · ${describeKm(formula)} · längre pass ger mer per steg`} />
        </Group>
      ) : (
        <Group title="Konto">
          <Row icon={<User className="h-5 w-5" />} title="Namn" description={profile?.display_name ?? ""} />
        </Group>
      )}

      {isChild && <NotificationSettings profileId={profile?.id} />}

      <ThemeChoice />

      <Group title="Support">
        <Row icon={<Shield className="h-5 w-5" />} title="Integritet" onClick={() => navigate("/privacy-policy")} />
        <Row icon={<HelpCircle className="h-5 w-5" />} title="Hjälp och support" onClick={() => navigate("/help-support")} />
        <Row icon={<Sparkles className="h-5 w-5" />} title="Visa introduktionen igen" onClick={() => navigate("/onboarding?igen=1")} />
      </Group>

      <button
        type="button"
        onClick={() => void handleSignOut()}
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card font-semibold text-destructive transition-colors hover:bg-destructive/10"
      >
        <LogOut className="h-5 w-5" aria-hidden="true" />
        Logga ut
      </button>
      <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
        <GameRunLogo label={null} className="h-11 w-11" />
        <p>GameRun v1.0.0</p>
      </div>

      {isChild && (
        <ActivityGoalModal
          open={goalModalOpen}
          onOpenChange={setGoalModalOpen}
          currentGoal={dailyStepGoal}
          onSave={updateGoal}
        />
      )}
    </AppScreen>
  );
}
