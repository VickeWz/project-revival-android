import { useState, type FormEvent } from "react";
import { KeyRound, Loader2, Mail, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AccountSheet, Field } from "@/components/settings/AccountSheet";
import { Group, Row } from "@/components/settings/SettingsList";
import { useAuth } from "@/hooks/useAuth";
import {
  MAX_NAME_LENGTH,
  MIN_PASSWORD_LENGTH,
  changeEmail,
  changePassword,
  cleanName,
  isEmail,
  passwordProblem,
  saveDisplayName,
} from "@/lib/account";

type Sheet = "name" | "email" | "password" | null;

/** Konto in Inställningar for both parents and children: name, e-mail and password. */
export function AccountGroup() {
  const { user, profile, refreshProfile } = useAuth();
  const [sheet, setSheet] = useState<Sheet>(null);
  const close = () => setSheet(null);
  const email = user?.email ?? "";

  return (
    <>
      <Group title="Konto">
        <Row
          icon={<User className="h-5 w-5" />}
          title="Namn"
          description={profile?.display_name ?? ""}
          onClick={() => setSheet("name")}
        />
        <Row
          icon={<Mail className="h-5 w-5" />}
          title="E-post"
          description={email || "Ingen e-post"}
          onClick={() => setSheet("email")}
        />
        <Row
          icon={<KeyRound className="h-5 w-5" />}
          title="Byt lösenord"
          onClick={() => setSheet("password")}
        />
      </Group>

      <AccountSheet
        open={sheet === "name"}
        onOpenChange={(open) => !open && close()}
        title="Ändra namn"
      >
        {sheet === "name" && profile && (
          <NameForm
            current={profile.display_name}
            onSave={async (name) => {
              await saveDisplayName(profile.id, name);
              await refreshProfile();
              toast.success("Namnet är ändrat");
              close();
            }}
            onCancel={close}
          />
        )}
      </AccountSheet>

      <AccountSheet
        open={sheet === "email"}
        onOpenChange={(open) => !open && close()}
        title="Ändra e-post"
        description="Vi skickar en länk till den nya adressen. E-posten byts när du öppnar länken."
      >
        {sheet === "email" && (
          <EmailForm
            current={email}
            onSave={async (next) => {
              await changeEmail(next);
              toast.success("Kolla din e-post", {
                description: `Öppna länken vi skickade till ${next.trim()}.`,
              });
              close();
            }}
            onCancel={close}
          />
        )}
      </AccountSheet>

      <AccountSheet
        open={sheet === "password"}
        onOpenChange={(open) => !open && close()}
        title="Byt lösenord"
      >
        {sheet === "password" && (
          <PasswordForm
            onSave={async (password) => {
              await changePassword(password);
              toast.success("Lösenordet är bytt");
              close();
            }}
            onCancel={close}
          />
        )}
      </AccountSheet>
    </>
  );
}

function useSubmit(onSave: () => Promise<void>, failText: string) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await onSave();
    } catch (e) {
      const message = (e as { message?: string })?.message ?? "";
      setError(
        /same|samma/i.test(message) ? "Välj ett annat lösenord än det du har nu." : failText,
      );
    } finally {
      setSaving(false);
    }
  };
  return { saving, error, setError, submit };
}

function Buttons({
  saving,
  disabled,
  label,
  onCancel,
}: {
  saving: boolean;
  disabled: boolean;
  label: string;
  onCancel: () => void;
}) {
  return (
    <div className="mt-6 flex flex-col gap-2.5">
      <Button type="submit" className="h-14 text-base" disabled={saving || disabled}>
        {saving && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
        {label}
      </Button>
      <Button
        type="button"
        variant="outline"
        className="h-14 text-base"
        onClick={onCancel}
        disabled={saving}
      >
        Avbryt
      </Button>
    </div>
  );
}

function NameForm({
  current,
  onSave,
  onCancel,
}: {
  current: string;
  onSave: (name: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(current);
  const clean = cleanName(name);
  const { saving, error, submit } = useSubmit(
    () => onSave(name),
    "Kunde inte spara namnet. Försök igen.",
  );
  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <Field
        label="Namn"
        value={name}
        maxLength={MAX_NAME_LENGTH}
        autoComplete="name"
        autoFocus
        onChange={(event) => setName(event.target.value)}
        hint="Syns för dina föräldrar eller barn i GameRun."
      />
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <Buttons
        saving={saving}
        disabled={!clean || clean === current}
        label="Spara namnet"
        onCancel={onCancel}
      />
    </form>
  );
}

function EmailForm({
  current,
  onSave,
  onCancel,
}: {
  current: string;
  onSave: (email: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [email, setEmail] = useState("");
  const valid = isEmail(email) && email.trim().toLowerCase() !== current.toLowerCase();
  const { saving, error, submit } = useSubmit(
    () => onSave(email),
    "Kunde inte byta e-post. Kontrollera adressen och försök igen.",
  );
  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      {current && <p className="mb-4 text-sm text-muted-foreground">Nu: {current}</p>}
      <Field
        label="Ny e-post"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoFocus
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <Buttons saving={saving} disabled={!valid} label="Skicka länken" onCancel={onCancel} />
    </form>
  );
}

function PasswordForm({
  onSave,
  onCancel,
}: {
  onSave: (password: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const problem = passwordProblem(password, repeat);
  const [tried, setTried] = useState(false);
  const { saving, error, submit } = useSubmit(async () => {
    setTried(true);
    if (problem) throw new Error(problem);
    await onSave(password);
  }, problem ?? "Kunde inte byta lösenord. Försök igen.");
  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <Field
        label="Nytt lösenord"
        type="password"
        autoComplete="new-password"
        autoFocus
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        hint={`Minst ${MIN_PASSWORD_LENGTH} tecken.`}
      />
      <Field
        label="Upprepa lösenordet"
        type="password"
        autoComplete="new-password"
        value={repeat}
        onChange={(event) => setRepeat(event.target.value)}
      />
      {(error || (tried && problem)) && (
        <p role="alert" className="text-sm text-destructive">
          {tried && problem ? problem : error}
        </p>
      )}
      <Buttons
        saving={saving}
        disabled={password.length === 0 || repeat.length === 0}
        label="Spara lösenordet"
        onCancel={onCancel}
      />
    </form>
  );
}
