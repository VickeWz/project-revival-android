import { useEffect, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { Initial } from "@/components/Initial";
import { AppScreen } from "@/components/layout/AppScreen";
import { AccountGroup } from "@/components/settings/AccountGroup";
import { DeleteAccount } from "@/components/settings/DeleteAccount";
import {
  AppFooter,
  HelpGroup,
  ProfileHeader,
  SignOutButton,
} from "@/components/settings/SettingsCommon";
import { Group, Row } from "@/components/settings/SettingsList";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "@/lib/router-compat";
import Profile from "@/screens/Profile";

/** The parent's Inställningar: the account, the children, help, sign out and delete. A child gets Profil. */
export default function Settings() {
  const { profile } = useAuth();
  if (profile?.role === "child") return <Profile />;
  return <ParentSettings />;
}

function ParentSettings() {
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();
  const children = useLinkedChildren(profile?.id);
  const name = profile?.display_name || "Förälder";

  return (
    <AppScreen
      nav={false}
      back={{ label: "Översikt", onClick: () => navigate("/parent") }}
      title="Inställningar"
    >
      <ProfileHeader
        size="md"
        name={name}
        line={user?.email ? `Förälder · ${user.email}` : "Förälder"}
      />

      <AccountGroup />

      <Group title="Barn" note="Regler och ett barns konto ändrar du på barnets sida.">
        {children === null ? (
          <li className="px-4 py-4 text-sm text-muted-foreground">Hämtar barnen…</li>
        ) : (
          children.map((child) => (
            <li key={child.id}>
              <button
                type="button"
                onClick={() => navigate(`/parent?barn=${child.id}`)}
                className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50"
              >
                <Initial name={child.name} />
                <span className="min-w-0 flex-1 truncate font-semibold">{child.name}</span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))
        )}
        <Row
          icon={<Plus className="h-5 w-5" />}
          title="Lägg till barn"
          onClick={() => navigate("/parent/add-child")}
        />
      </Group>

      <HelpGroup />

      <SignOutButton confirm={false} />
      <DeleteAccount
        target={{ kind: "parent" }}
        onDeleted={async () => {
          toast.success("Ditt konto är raderat");
          await signOut();
          navigate("/");
        }}
      />
      <AppFooter />
    </AppScreen>
  );
}

/** The parent's linked children by name, oldest link first; null while loading. */
function useLinkedChildren(parentId: string | undefined) {
  const [children, setChildren] = useState<{ id: string; name: string }[] | null>(null);
  useEffect(() => {
    if (!parentId) return;
    let cancelled = false;
    void (async () => {
      const { data: links } = await supabase
        .from("parent_child_links")
        .select("child_id")
        .eq("parent_id", parentId)
        .order("created_at", { ascending: true });
      const ids = (links ?? []).map((link) => link.child_id);
      const { data: rows } = ids.length
        ? await supabase.from("profiles").select("id, display_name").in("id", ids)
        : { data: [] as { id: string; display_name: string }[] };
      if (cancelled) return;
      setChildren(
        ids.flatMap((id) => {
          const row = rows?.find((found) => found.id === id);
          return row ? [{ id, name: row.display_name }] : [];
        }),
      );
    })().catch(() => {
      if (!cancelled) setChildren([]);
    });
    return () => {
      cancelled = true;
    };
  }, [parentId]);
  return children;
}
