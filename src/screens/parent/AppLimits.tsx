import { useCallback, useEffect, useState } from "react";
import { Ban, Loader2, Plus, ShieldCheck, Timer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { AppScreen } from "@/components/layout/AppScreen";
import { MinutePicker } from "@/components/MinutePicker";
import { ChildAppIcon, ChildAppPicker, describeApps } from "@/components/parent/ChildAppPicker";
import { loadChildApps, type ChildApp } from "@/lib/child-apps";
import { APP_LIST_NAMES, appRuleKind, cleanPackages } from "@/lib/device-rules";
import { untypedFrom } from "@/lib/untyped-db";
import { useNavigate, useSearchParams } from "@/lib/router-compat";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

interface AppLimit {
  id: string;
  app_name: string;
  daily_limit_minutes: number;
  is_enabled: boolean;
  /** Apps picked here (Android); empty when they are chosen on the phone. */
  app_packages?: string[] | null;
  /** "allow" = Alltid öppna, "block" = Aldrig öppna, otherwise a daily limit. */
  category?: string | null;
}
type AppList = "allow" | "block";

const SUGGESTIONS = ["Sociala medier", "Spel", "Video", "Webben"];
const MIN_MINUTES = 1;
const MAX_MINUTES = 240;
const genitive = (name: string) => (/[sxz]$/i.test(name) ? name : `${name}s`);

const LISTS: Record<AppList, { icon: typeof ShieldCheck; text: string; empty: string }> = {
  allow: { icon: ShieldCheck, text: "Låses aldrig, inte heller under skärmfri tid. En appgräns gäller ändå.", empty: "Inga appar" },
  block: { icon: Ban, text: "Spärrade hela tiden, även när barnet låser upp med skärmtid.", empty: "Inga appar" },
};

/**
 * Appgränser for one child (?childId=): daily limits (a name, apps and minutes per day), and two lists,
 * "Alltid öppna" (never locked) and "Aldrig öppna" (never open). When the child has Android, the parent
 * picks the apps right here from the list the phone shares (child_apps), and the phone applies them at
 * once. On iPhone the apps of a limit are chosen on the phone with a parent code (Apple keeps them
 * there), and the two lists are not available. All of it lives in app_limits (category "allow"/"block").
 */
export default function AppLimits() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const childId = searchParams.get("childId");
  const { profile } = useAuth();

  const [limits, setLimits] = useState<AppLimit[]>([]);
  const [lists, setLists] = useState<Record<AppList, AppLimit | null>>({ allow: null, block: null });
  const [loading, setLoading] = useState(true);
  const [childName, setChildName] = useState("");
  const [editing, setEditing] = useState<AppLimit | "new" | null>(null);
  const [listEditing, setListEditing] = useState<AppList | null>(null);
  const [name, setName] = useState("");
  const [minutes, setMinutes] = useState(30);
  const [saving, setSaving] = useState(false);
  const [apps, setApps] = useState<ChildApp[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const canPick = apps.length > 0;

  const fetchLimits = useCallback(async () => {
    if (!profile?.id || !childId) return;
    // "*" also reads app_packages once the database has that column.
    const { data } = await supabase
      .from("app_limits")
      .select("*")
      .eq("parent_id", profile.id)
      .eq("child_id", childId)
      .order("created_at", { ascending: true });
    const rows = (data ?? []) as AppLimit[];
    setLimits(rows.filter((row) => appRuleKind(row) === "limit"));
    setLists({
      allow: rows.find((row) => appRuleKind(row) === "allow") ?? null,
      block: rows.find((row) => appRuleKind(row) === "block") ?? null,
    });
    setLoading(false);
  }, [profile?.id, childId]);

  useEffect(() => {
    if (!childId) return;
    void fetchLimits();
    void supabase.from("profiles").select("display_name").eq("id", childId).maybeSingle()
      .then(({ data }) => { if (data) setChildName(data.display_name); });
    // The apps on the child's Android phone; none for iPhone (or before the phone has shared them).
    loadChildApps(childId).then(setApps).catch(() => setApps([]));
  }, [childId, fetchLimits]);

  const back = () => navigate(childId ? `/parent?barn=${childId}` : "/parent");
  const phone = childName ? `${genitive(childName)} telefon` : "barnets telefon";

  const open = (limit: AppLimit | "new") => {
    setEditing(limit);
    setName(limit === "new" ? "" : limit.app_name);
    setMinutes(limit === "new" ? 30 : limit.daily_limit_minutes);
    setSelected(limit === "new" ? [] : cleanPackages(limit.app_packages));
  };

  const openList = (list: AppList) => {
    setListEditing(list);
    setSelected(cleanPackages(lists[list]?.app_packages));
  };

  // Picking apps fills in the name until the parent writes one of their own.
  const pick = (next: string[]) => {
    const before = describeApps(selected, apps).slice(0, 40);
    if (!name.trim() || name === before) setName(describeApps(next, apps).slice(0, 40));
    setSelected(next);
  };

  const save = async () => {
    if (!profile?.id || !childId || !editing || saving) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 40) {
      toast.error("Ge gränsen ett namn, högst 40 tecken.");
      return;
    }
    if (trimmed === APP_LIST_NAMES.allow || trimmed === APP_LIST_NAMES.block) {
      toast.error("Välj ett annat namn för gränsen.");
      return;
    }
    if (canPick && selected.length === 0) {
      toast.error("Välj minst en app.");
      return;
    }
    setSaving(true);
    // Only send app_packages when apps were picked here, so it also works before that column exists
    // (it is newer than the generated database types, hence untypedFrom).
    const picked = canPick ? { app_packages: cleanPackages(selected) } : {};
    const { error } = editing === "new"
      ? await untypedFrom("app_limits").insert({
          parent_id: profile.id, child_id: childId, app_name: trimmed, category: "Other", daily_limit_minutes: minutes, is_enabled: true, ...picked,
        })
      : await untypedFrom("app_limits").update({ app_name: trimmed, daily_limit_minutes: minutes, ...picked }).eq("id", editing.id);
    setSaving(false);
    if (error) {
      toast.error(
        error.code === "23505" ? "Det finns redan en gräns med det namnet."
        : error.code === "PGRST204" || error.code === "42703" ? "Appvalen är inte aktiverade i databasen än."
        : "Kunde inte spara gränsen.",
      );
      return;
    }
    toast.success(editing === "new" ? "Gränsen är tillagd" : "Gränsen är ändrad", {
      description: canPick ? `Gäller direkt på ${phone}.` : `Välj apparna på ${phone} med en kod från dig.`,
    });
    setEditing(null);
    void fetchLimits();
  };

  /** Saves "Alltid öppna" or "Aldrig öppna"; an app can only be in one of them. */
  const saveList = async () => {
    if (!profile?.id || !childId || !listEditing || saving) return;
    const list = listEditing;
    const other: AppList = list === "allow" ? "block" : "allow";
    const packages = cleanPackages(selected);
    setSaving(true);
    const existing = lists[list];
    const { error } = existing
      ? await untypedFrom("app_limits").update({ app_packages: packages, is_enabled: true }).eq("id", existing.id)
      : await untypedFrom("app_limits").insert({
          parent_id: profile.id, child_id: childId, app_name: APP_LIST_NAMES[list], category: list, daily_limit_minutes: 0, is_enabled: true, app_packages: packages,
        });
    const otherRow = lists[other];
    const otherPackages = cleanPackages(otherRow?.app_packages);
    const rest = otherPackages.filter((pkg) => !packages.includes(pkg));
    const moved = !error && otherRow && rest.length !== otherPackages.length
      ? (await untypedFrom("app_limits").update({ app_packages: rest }).eq("id", otherRow.id)).error
      : null;
    setSaving(false);
    if (error || moved) {
      toast.error(`Kunde inte spara ${APP_LIST_NAMES[list].toLowerCase()}.`);
      void fetchLimits();
      return;
    }
    toast.success(`${APP_LIST_NAMES[list]} är sparade`, {
      description: packages.length ? `${describeApps(packages, apps)}. Gäller direkt på ${phone}.` : `Inga appar. Gäller direkt på ${phone}.`,
    });
    setListEditing(null);
    void fetchLimits();
  };

  const toggle = async (limit: AppLimit, enabled: boolean) => {
    setLimits((prev) => prev.map((l) => (l.id === limit.id ? { ...l, is_enabled: enabled } : l)));
    const { error } = await supabase.from("app_limits").update({ is_enabled: enabled }).eq("id", limit.id);
    if (error) {
      toast.error("Kunde inte ändra gränsen.");
      void fetchLimits();
      return;
    }
    toast.success(enabled ? `${limit.app_name} är på` : `${limit.app_name} är av`, {
      description: enabled ? `${limit.daily_limit_minutes} min per dag på ${phone}.` : `Apparna har ingen gräns på ${phone} längre.`,
    });
  };

  const remove = async (limit: AppLimit) => {
    const { error } = await supabase.from("app_limits").delete().eq("id", limit.id);
    if (error) {
      toast.error("Kunde inte ta bort gränsen.");
      return;
    }
    setEditing(null);
    setLimits((prev) => prev.filter((l) => l.id !== limit.id));
    toast.success(`${limit.app_name} är borttagen`);
  };

  return (
    <AppScreen nav={false} back={{ label: childName || "Tillbaka", onClick: back }} title="Appgränser">
      <p className="-mt-4 text-muted-foreground">
        Ge till exempel Aftonbladet 30 minuter om dagen. Appen är öppen tills dagens tid är slut, även under skärmfri
        tid. Sedan låses den resten av dagen, även när telefonen är upplåst med intjänad tid.
      </p>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Laddar" />
        </div>
      ) : limits.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Inga appgränser ännu.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {limits.map((limit) => (
            <li key={limit.id} className="flex min-h-16 items-center gap-3 px-4 py-3">
              <button type="button" onClick={() => open(limit)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <LimitIcon packages={cleanPackages(limit.app_packages)} apps={apps} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{limit.app_name}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {limit.daily_limit_minutes} min per dag
                    {describeApps(cleanPackages(limit.app_packages), apps) && ` · ${describeApps(cleanPackages(limit.app_packages), apps)}`}
                  </span>
                </span>
              </button>
              <Switch
                aria-label={`${limit.app_name} på`}
                checked={limit.is_enabled}
                onCheckedChange={(enabled) => void toggle(limit, enabled)}
              />
            </li>
          ))}
        </ul>
      )}

      <Button className="h-14 w-full text-base" onClick={() => open("new")}>
        <Plus className="h-5 w-5" aria-hidden="true" />
        Lägg till gräns
      </Button>

      {!loading && (
        <section aria-labelledby="app-lists" className="space-y-2.5">
          <h2 id="app-lists" className="ml-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Alltid och aldrig</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {(["allow", "block"] as const).map((list) => {
              const { icon: Icon, text, empty } = LISTS[list];
              const chosen = describeApps(cleanPackages(lists[list]?.app_packages), apps);
              return (
                <li key={list}>
                  <button
                    type="button"
                    disabled={!canPick}
                    onClick={() => openList(list)}
                    className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left disabled:opacity-60"
                  >
                    <span aria-hidden="true" className="icon-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                      <Icon className={cn("h-5 w-5", list === "block" ? "text-destructive" : "text-primary")} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{APP_LIST_NAMES[list]}</span>
                      <span className="block truncate text-sm text-muted-foreground">{chosen || empty}</span>
                      <span className="block text-xs text-muted-foreground">{text}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {!canPick && (
            <p className="ml-1 text-sm text-muted-foreground">
              Fungerar när barnet har Android: {phone}s appar visas här när GameRun har öppnats på den.
            </p>
          )}
        </section>
      )}

      <ul className="space-y-1.5 rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
        {canPick ? (
          <li>• Du väljer apparna här bland apparna på {phone}. Ändringar gäller inom några sekunder när GameRun är igång där.</li>
        ) : (
          <li>• Apparna för varje gräns väljs på {phone} under Hem → Ändra appar och lås, med en kod från dig. Har barnet Android visas telefonens appar här när GameRun har öppnats på den.</li>
        )}
        <li>• Appar med en gräns är öppna tills tiden är slut, sedan spärras de resten av dagen. De öppnas igen vid midnatt. (Android; på iPhone gäller gränsen när telefonen är upplåst.)</li>
        <li>• Aldrig öppna går före allt annat. Inställningar är en app som alla andra och kan läggas i listorna.</li>
        <li>• På iPhone börjar dagens användning räknas från noll när du ändrar en gräns.</li>
      </ul>

      <Drawer open={editing !== null} onOpenChange={(next) => { if (!next) setEditing(null); }}>
        <DrawerContent className="border-border bg-card">
          <div className="mx-auto w-full max-w-lg space-y-6 px-5 bottom-bar-safe">
            <DrawerHeader className="px-0 text-left">
              <DrawerTitle className="font-display text-xl">{editing === "new" ? "Ny appgräns" : "Ändra appgräns"}</DrawerTitle>
              <DrawerDescription>
                {canPick ? `Välj apparna på ${phone} och hur länge de får användas per dag.` : `Namnet visas för barnet när apparna väljs på ${phone}.`}
              </DrawerDescription>
            </DrawerHeader>
            {canPick && (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <Label className="font-semibold text-foreground">Appar</Label>
                  <span className="text-sm text-muted-foreground">{selected.length} {selected.length === 1 ? "vald" : "valda"}</span>
                </div>
                <ChildAppPicker apps={apps} selected={selected} onChange={pick} disabled={saving} />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="limit-name" className="font-semibold text-foreground">Namn</Label>
              <Input
                id="limit-name"
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                placeholder={canPick ? "Fylls i när du väljer appar" : "Till exempel Sociala medier"}
                className="h-14 rounded-2xl border-border bg-card text-base"
              />
              {!canPick && <div className="flex flex-wrap gap-2 pt-1">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setName(suggestion)}
                    className={cn(
                      "h-9 rounded-full px-3 text-sm font-semibold transition-colors",
                      name === suggestion ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>}
            </div>
            <MinutePicker label="Minuter per dag" value={minutes} onChange={setMinutes} min={MIN_MINUTES} max={MAX_MINUTES} presets={[15, 30, 60, 90]} disabled={saving} />
            <div className="space-y-2">
              <Button className="h-14 w-full text-base" onClick={() => void save()} disabled={saving || !name.trim() || (canPick && selected.length === 0)}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {editing === "new" ? "Lägg till" : "Spara"}
              </Button>
              {editing && editing !== "new" && (
                <Button variant="ghost" className="h-12 w-full text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => void remove(editing)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Ta bort gränsen
                </Button>
              )}
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      <Drawer open={listEditing !== null} onOpenChange={(next) => { if (!next) setListEditing(null); }}>
        <DrawerContent className="border-border bg-card">
          <div className="mx-auto w-full max-w-lg space-y-6 px-5 bottom-bar-safe">
            <DrawerHeader className="px-0 text-left">
              <DrawerTitle className="font-display text-xl">{listEditing ? APP_LIST_NAMES[listEditing] : ""}</DrawerTitle>
              <DrawerDescription>{listEditing ? LISTS[listEditing].text : ""}</DrawerDescription>
            </DrawerHeader>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <Label className="font-semibold text-foreground">Appar på {phone}</Label>
                <span className="text-sm text-muted-foreground">{selected.length} {selected.length === 1 ? "vald" : "valda"}</span>
              </div>
              <ChildAppPicker apps={apps} selected={selected} onChange={setSelected} disabled={saving} />
            </div>
            <Button className="h-14 w-full text-base" onClick={() => void saveList()} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Spara
            </Button>
          </div>
        </DrawerContent>
      </Drawer>
    </AppScreen>
  );
}

/** A limit's first app with its own icon (the next one peeking out behind it), or the timer. */
function LimitIcon({ packages, apps }: { packages: readonly string[]; apps: readonly ChildApp[] }) {
  const chosen = packages.map((id) => apps.find((app) => app.id === id)).filter((app): app is ChildApp => !!app?.icon);
  if (chosen.length === 0) {
    return (
      <span aria-hidden="true" className="icon-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
        <Timer className="h-5 w-5 text-primary" />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="relative h-10 w-10 shrink-0">
      {chosen[1] && <ChildAppIcon app={chosen[1]} className="absolute right-0 top-0 h-7 w-7 rounded-lg opacity-80" />}
      <ChildAppIcon app={chosen[0]!} className={cn("absolute", chosen[1] ? "bottom-0 left-0 h-8 w-8 rounded-lg ring-2 ring-card" : "inset-0 h-10 w-10")} />
    </span>
  );
}
