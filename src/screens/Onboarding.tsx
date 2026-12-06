import { useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Activity, ArrowLeft, ArrowRight, Bell, Check, CheckCircle2, Footprints, Heart, Link2, LockOpen, SlidersHorizontal,
  Sparkles, Trophy, Users, Watch,
} from "lucide-react";
import { toast } from "sonner";
import { GameRunLogo } from "@/components/GameRunLogo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { updateNotificationSettings } from "@/lib/notifications";
import { healthAccessHint, healthAppName } from "@/lib/platform";
import { useNavigate } from "@/lib/router-compat";
import { cn } from "@/lib/utils";
import { healthKitService } from "@/services/healthKit";
import { notificationsAvailable, requestNotificationPermission } from "@/services/localNotifications";

interface Step {
  icon: ReactNode;
  title: string;
  description: string;
  color: string;
  /** The child's last step: allow steps and notifications on this phone. */
  setup?: boolean;
}

const childSteps = (): Step[] => [
  {
    icon: <Sparkles className="h-8 w-8" />,
    title: "Välkommen till GameRun!",
    description: "Här blir rörelse till skärmtid. Ju mer du rör dig, desto mer tid får du.",
    color: "gradient-activity",
  },
  {
    icon: <Footprints className="h-8 w-8" />,
    title: "Alla steg räknas",
    description:
      "Stegen du tar under dagen ger skärmtid. Starta ett pass när du går, joggar eller springer: telefonens GPS mäter sträckan, och ju längre passet är, desto mer tid får du per steg.",
    color: "gradient-hero",
  },
  {
    icon: <Trophy className="h-8 w-8" />,
    title: "Utmaningar och uppgifter",
    description: "Klara utmaningar under Tjäna för extra minuter, eller svara på frågor i matte, svenska och engelska.",
    color: "gradient-reward",
  },
  {
    icon: <LockOpen className="h-8 w-8" />,
    title: "Använd tiden",
    description: "Lås upp apparna på Hem när du vill. Minuterna gäller i 48 timmar, så använd dem innan de går ut.",
    color: "gradient-activity",
  },
  {
    icon: <CheckCircle2 className="h-8 w-8" />,
    title: "Gör telefonen redo",
    description: "Två saker så att GameRun fungerar som det ska. Du kan ändra dem senare under Inställningar.",
    color: "gradient-hero",
    setup: true,
  },
];

const parentSteps = (): Step[] => [
  {
    icon: <Users className="h-8 w-8" />,
    title: "Välkommen som förälder!",
    description: "GameRun gör ditt barns rörelse till skärmtid. Du bestämmer ramarna, och barnet tjänar tiden själv.",
    color: "gradient-hero",
  },
  {
    icon: <Link2 className="h-8 w-8" />,
    title: "Koppla ihop er",
    description:
      "Barnet öppnar Profil → Koppla förälder i sin app och får en sexsiffrig kod. Skriv in koden under Lägg till barn. Ingen behöver dela lösenord.",
    color: "gradient-activity",
  },
  {
    icon: <SlidersHorizontal className="h-8 w-8" />,
    title: "Du sätter reglerna",
    description:
      "Välj grundtid per dag, skärmfri tid och vilka appar som alltid ska vara öppna. Du kan också ändra hur många steg en minut kostar.",
    color: "gradient-reward",
  },
  {
    icon: <Activity className="h-8 w-8" />,
    title: "Följ och peppa",
    description: "Se barnets steg, pass och skärmtid. Ge extra tid när det behövs, eller dubbla minuterna för ett ämne i uppgifterna.",
    color: "gradient-hero",
  },
];

/**
 * The introduction after sign-up, one for children and one for parents. The child's last step asks for
 * steps (Hälsa or Health Connect) and notifications right away. `replay` shows it again from
 * Inställningar without touching the profile.
 */
export default function Onboarding({ replay = false }: { replay?: boolean }) {
  const { profile, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [current, setCurrent] = useState(0);
  const [completing, setCompleting] = useState(false);

  const isParent = profile?.role === "parent";
  const steps = isParent ? parentSteps() : childSteps();
  const step = steps[current]!;
  const isLast = current === steps.length - 1;
  const home = isParent ? "/parent" : "/child";

  const complete = async (to = home) => {
    if (replay) {
      navigate("/settings");
      return;
    }
    if (!profile) return;
    setCompleting(true);
    try {
      const { error } = await supabase.from("profiles").update({ onboarding_complete: true }).eq("id", profile.id);
      if (error) throw error;
      await refreshProfile();
      toast.success("Allt är klart!");
      navigate(to);
    } catch {
      toast.error("Något gick fel. Försök igen.");
    } finally {
      setCompleting(false);
    }
  };

  const slide = reduceMotion ? 0 : 50;

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background p-6 safe-top">
      <div className="pointer-events-none absolute left-10 top-20 hidden h-72 w-72 rounded-full gradient-activity opacity-20 blur-3xl dark:block" />
      <div className="pointer-events-none absolute bottom-20 right-10 hidden h-96 w-96 rounded-full gradient-reward opacity-20 blur-3xl dark:block" />

      <div className="relative z-10 w-full max-w-md">
        <GameRunLogo className="mx-auto mb-6 h-14 w-14" />

        <ol aria-label={`Steg ${current + 1} av ${steps.length}`} className="mb-8 flex justify-center gap-2">
          {steps.map((item, index) => (
            <li
              key={item.title}
              aria-current={index === current ? "step" : undefined}
              className={cn(
                "h-2 rounded-full transition-all duration-300 motion-reduce:transition-none",
                index === current ? "w-8 bg-primary" : index < current ? "w-2 bg-primary/60" : "w-2 bg-muted",
              )}
            />
          ))}
        </ol>

        <AnimatePresence mode="wait" initial={false}>
          <motion.section
            key={current}
            aria-labelledby="onboarding-title"
            initial={{ opacity: 0, x: slide }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -slide }}
            transition={{ duration: reduceMotion ? 0 : 0.25 }}
            className="rounded-3xl border border-border/50 bg-card px-5 py-7 text-center shadow-card sm:p-8"
          >
            <div className={cn("mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-2xl text-primary-foreground", step.color)} aria-hidden="true">
              {step.icon}
            </div>
            <h1 id="onboarding-title" className="mb-4 font-display text-2xl font-bold text-foreground">{step.title}</h1>
            <p className="leading-relaxed text-muted-foreground">{step.description}</p>

            {step.setup && <PhoneSetup profileId={profile?.id} />}

            <div className="mt-8 space-y-2">
              {isLast && isParent && !replay ? (
                <>
                  <Button size="lg" className="w-full gap-2" disabled={completing} onClick={() => void complete("/parent/add-child")}>
                    <Link2 className="h-5 w-5" aria-hidden="true" />
                    {completing ? "Förbereder…" : "Lägg till barn"}
                  </Button>
                  <Button size="lg" variant="ghost" className="w-full" disabled={completing} onClick={() => void complete()}>
                    Gör det senare
                  </Button>
                </>
              ) : isLast ? (
                <Button size="lg" className="w-full gap-2" disabled={completing} onClick={() => void complete()}>
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  {completing ? "Förbereder…" : replay ? "Klar" : "Kom igång"}
                </Button>
              ) : (
                <Button size="lg" className="w-full gap-2" onClick={() => setCurrent((index) => index + 1)}>
                  Nästa
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Button>
              )}
            </div>
          </motion.section>
        </AnimatePresence>

        <div className="mt-4 flex items-center justify-between gap-3 text-sm">
          {current > 0 ? (
            <button type="button" onClick={() => setCurrent((index) => index - 1)} className="flex min-h-11 items-center gap-1 text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Tillbaka
            </button>
          ) : (
            <span />
          )}
          {!isLast && (
            <button type="button" onClick={() => void complete()} disabled={completing} className="min-h-11 text-muted-foreground hover:text-foreground">
              {replay ? "Stäng" : "Hoppa över introduktionen"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

type Ask = "idle" | "asking" | "done" | "no";

/** Steps and notifications, each allowed with one tap; a no is fine and says where to change it. */
function PhoneSetup({ profileId }: { profileId: string | undefined }) {
  const health = healthAppName();
  const onPhone = healthKitService.isAvailable();
  const canNotify = notificationsAvailable();
  const [steps, setSteps] = useState<Ask>("idle");
  const [notify, setNotify] = useState<Ask>("idle");

  const allowSteps = async () => {
    setSteps("asking");
    const granted = await healthKitService.requestAuthorization({ prompt: true });
    // Inställningar shows the switch from this.
    if (granted) localStorage.setItem("healthkit_enabled", "true");
    setSteps(granted ? "done" : "no");
  };

  const allowNotifications = async () => {
    setNotify("asking");
    // Asked here, so the first unlock does not ask again.
    if (profileId) updateNotificationSettings(profileId, { asked: true });
    const result = await requestNotificationPermission();
    setNotify(result === "granted" ? "done" : "no");
  };

  return (
    <ul aria-label="Gör telefonen redo" className="mt-6 space-y-2 text-left">
      <SetupRow
        icon={<Heart className="h-5 w-5" />}
        title={`Steg från ${health}`}
        description={
          !onPhone ? "Görs i GameRun-appen på telefonen." : steps === "no" ? healthAccessHint() : "Så att GameRun kan räkna dina steg."
        }
        state={onPhone ? steps : "unavailable"}
        onAllow={() => void allowSteps()}
        label={`Tillåt steg från ${health}`}
      />
      <SetupRow
        icon={<Bell className="h-5 w-5" />}
        title="Notiser"
        description={
          !canNotify
            ? "Görs i GameRun-appen på telefonen."
            : notify === "no"
              ? "Avstängt. Du kan slå på dem i telefonens inställningar."
              : "Så att du får veta innan skärmtiden tar slut."
        }
        state={canNotify ? notify : "unavailable"}
        onAllow={() => void allowNotifications()}
        label="Tillåt notiser"
      />
      <li className="flex items-start gap-3 rounded-2xl bg-muted/60 px-3 py-3 text-sm text-muted-foreground">
        <Watch className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <span>Har du en smartklocka? Koppla den under Inställningar → Smartklocka.</span>
      </li>
    </ul>
  );
}

function SetupRow({ icon, title, description, state, onAllow, label }: {
  icon: ReactNode;
  title: string;
  description: string;
  state: Ask | "unavailable";
  onAllow: () => void;
  label: string;
}) {
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-border bg-background px-3 py-3">
      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-primary">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-foreground">{title}</span>
        <span className="block text-sm text-muted-foreground">{description}</span>
      </span>
      {state === "done" ? (
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-reward px-2.5 py-1 text-xs font-bold text-reward-foreground">
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Klart
        </span>
      ) : state !== "unavailable" ? (
        <Button size="sm" variant={state === "no" ? "outline" : "default"} aria-label={label} disabled={state === "asking"} onClick={onAllow} className="shrink-0">
          {state === "no" ? "Igen" : "Tillåt"}
        </Button>
      ) : null}
    </li>
  );
}
