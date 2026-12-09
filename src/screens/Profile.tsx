import { useState } from "react";
import { Footprints, Target, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { PairingCode } from "@/components/PairingCode";
import { AppScreen } from "@/components/layout/AppScreen";
import { AccountGroup } from "@/components/settings/AccountGroup";
import { ActivityGoalModal } from "@/components/settings/ActivityGoalModal";
import { DeleteAccount } from "@/components/settings/DeleteAccount";
import { NotificationSettings } from "@/components/settings/NotificationSettings";
import {
  AppFooter,
  HealthRow,
  HelpGroup,
  ProfileHeader,
  SignOutButton,
} from "@/components/settings/SettingsCommon";
import { Group, Row } from "@/components/settings/SettingsList";
import { WatchRow } from "@/components/settings/WatchSettings";
import { useActivityGoal } from "@/hooks/useActivityGoal";
import { useAuth } from "@/hooks/useAuth";
import { useMovementFormula } from "@/hooks/useMovementFormula";
import { useParentLink } from "@/hooks/useParentLink";
import { MOVEMENT_LEVEL_NAMES, exampleWalkMinutes, movementLevel } from "@/lib/movement-formula";
import { useNavigate } from "@/lib/router-compat";

/**
 * The child's Profil and Inställningar on one page: how they earn, their steps, their parents,
 * notifications, the account and help. /settings shows the same page for a child.
 */
const Profile = () => {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const { parents, loading: parentsLoading } = useParentLink();
  const { dailyStepGoal, updateGoal, loading: goalLoading, error: goalError } = useActivityGoal();
  const { settings, formula, loading: formulaLoading } = useMovementFormula();
  const [pairingOpen, setPairingOpen] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const name = profile?.display_name || "Användare";
  const parentNames = parents.map((parent) => parent.name);
  const level = movementLevel(settings);
  const chosenBy = parentNames[0] ?? "din förälder";
  const levelText =
    level === "normal"
      ? "Nivå Normal, efter din ålder."
      : level === "custom"
        ? `Egna siffror, valda av ${chosenBy}.`
        : `Nivå ${MOVEMENT_LEVEL_NAMES[level]}, vald av ${chosenBy}.`;

  return (
    <AppScreen title="Profil">
      <ProfileHeader
        name={name}
        line={
          parentNames.length ? `Barnkonto · kopplad till ${parentNames.join(" och ")}` : "Barnkonto"
        }
      />

      <section aria-labelledby="earn-heading" className="card-metal space-y-2.5 rounded-[22px] p-4">
        <h2 id="earn-heading" className="text-[13px] font-semibold text-muted-foreground">
          Så tjänar du skärmtid
        </h2>
        <p className="flex items-center gap-2 text-base">
          <Footprints className="h-[18px] w-[18px] shrink-0 text-primary" aria-hidden="true" />
          <span>
            30 min promenad ≈{" "}
            <strong className="text-reward">
              {formulaLoading ? "…" : `${exampleWalkMinutes(formula, 30)} min`}
            </strong>
          </span>
        </p>
        <p className="text-[13px] text-muted-foreground">
          {levelText} Utmaningar och uppgifter ger mer.
        </p>
      </section>

      <Group title="Mina steg">
        <HealthRow />
        <WatchRow profileId={profile?.id} />
        <Row
          icon={<Target className="h-5 w-5" />}
          title="Dagligt stegmål"
          description={
            goalLoading
              ? "Laddar…"
              : goalError
                ? "Kunde inte hämta stegmålet"
                : `${dailyStepGoal.toLocaleString("sv-SE")} steg`
          }
          {...(!goalLoading && !goalError ? { onClick: () => setGoalOpen(true) } : {})}
        />
      </Group>

      <Group title={parents.length > 1 ? "Föräldrar" : "Förälder"}>
        {parents.map((parent) => (
          <Row
            key={parent.id}
            icon={<Users className="h-5 w-5" />}
            title={parent.name}
            description="Ser din skärmtid och dina regler"
          />
        ))}
        {!parentsLoading && (
          // Shown also when a parent is linked: a child can be linked to more than one parent.
          <Row
            icon={<UserPlus className="h-5 w-5" />}
            title={parents.length ? "Koppla en förälder till" : "Koppla förälder"}
            {...(parents.length ? {} : { description: "Visa en kod som din förälder skriver in" })}
            onClick={() => setPairingOpen(true)}
          />
        )}
      </Group>

      <NotificationSettings profileId={profile?.id} />
      <AccountGroup />
      <HelpGroup />

      <SignOutButton confirm />
      {!parentsLoading && (
        <DeleteAccount
          target={{ kind: "child", parentName: parentNames[0] ?? null }}
          onDeleted={async () => {
            toast.success("Ditt konto är raderat");
            await signOut();
            navigate("/");
          }}
        />
      )}
      <AppFooter />

      <PairingCode open={pairingOpen} onOpenChange={setPairingOpen} />
      <ActivityGoalModal
        open={goalOpen}
        onOpenChange={setGoalOpen}
        currentGoal={dailyStepGoal}
        onSave={updateGoal}
      />
    </AppScreen>
  );
};

export default Profile;
