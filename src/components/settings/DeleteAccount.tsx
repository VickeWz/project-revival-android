import { useState, type FormEvent } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountSheet, Field } from "@/components/settings/AccountSheet";
import { missingInDatabase } from "@/lib/daily-screen-time";
import { DELETE_WORD, deleteChildAccount, deleteMyAccount, genitive } from "@/lib/account";

const icon = (
  <span
    aria-hidden="true"
    className="flex h-[52px] w-[52px] items-center justify-center rounded-2xl bg-destructive/10 text-destructive"
  >
    <Trash2 className="h-6 w-6" />
  </span>
);

type Target =
  /** The signed-in parent's own account; their children keep theirs. */
  | { kind: "parent" }
  /** The signed-in child's own account; `parentName` set when a parent's code is needed. */
  | { kind: "child"; parentName: string | null }
  /** A parent deletes a linked child's account. */
  | { kind: "linkedChild"; childId: string; childName: string };

/**
 * "Radera konto": a quiet link that opens a sheet saying what goes, then deletes for good (Lovable prompt 14).
 * Parents type RADERA; a child linked to a parent gives the parent's code instead (the same as for locked apps).
 */
export function DeleteAccount({
  target,
  onDeleted,
}: {
  target: Target;
  onDeleted: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const label =
    target.kind === "linkedChild"
      ? `Radera ${genitive(target.childName)} konto`
      : "Radera mitt konto";
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mx-auto flex min-h-11 items-center px-3 text-sm font-semibold text-muted-foreground underline underline-offset-4 hover:text-destructive"
      >
        {label}
      </button>
      <AccountSheet
        open={open}
        onOpenChange={setOpen}
        icon={icon}
        title={
          target.kind === "linkedChild"
            ? `Radera ${genitive(target.childName)} konto?`
            : "Radera ditt konto?"
        }
        description={<Consequences target={target} />}
      >
        {open && (
          <DeleteForm
            target={target}
            label={label}
            onCancel={() => setOpen(false)}
            onDeleted={onDeleted}
          />
        )}
      </AccountSheet>
    </>
  );
}

function Consequences({ target }: { target: Target }) {
  const items =
    target.kind === "parent"
      ? [
          "Ditt konto och dina regler tas bort för alltid.",
          "Dina barn kopplas bort. Deras konton finns kvar.",
          "Det går inte att ångra.",
        ]
      : target.kind === "linkedChild"
        ? [
            `${genitive(target.childName)} steg, pass, minuter och regler tas bort för alltid.`,
            `${target.childName} loggas ut på sin telefon.`,
            "Det går inte att ångra.",
          ]
        : ["Alla dina steg, pass och minuter tas bort för alltid.", "Det går inte att ångra."];
  return (
    <ul className="space-y-1.5 text-foreground">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5">
          <span aria-hidden="true" className="text-muted-foreground">
            •
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function DeleteForm({
  target,
  label,
  onCancel,
  onDeleted,
}: {
  target: Target;
  label: string;
  onCancel: () => void;
  onDeleted: () => void | Promise<void>;
}) {
  const needsCode = target.kind === "child" && target.parentName !== null;
  const needsWord = target.kind !== "child";
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = needsWord
    ? value.trim().toUpperCase() === DELETE_WORD
    : needsCode
      ? /^\d{6}$/.test(value.trim())
      : true;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError("");
    try {
      if (target.kind === "linkedChild") {
        await deleteChildAccount(target.childId);
      } else {
        const result = await deleteMyAccount(needsCode ? value : undefined);
        if (result.status === "code_required") {
          setError("Du behöver en kod från din förälder.");
          return;
        }
        if (result.status === "invalid") {
          setError(
            result.attemptsRemaining > 0
              ? `Fel kod. Du har ${result.attemptsRemaining} försök kvar.`
              : "Fel kod. Be om en ny kod.",
          );
          return;
        }
        if (result.status === "blocked") {
          const until = new Date(result.blockedUntil).toLocaleTimeString("sv-SE", {
            hour: "2-digit",
            minute: "2-digit",
          });
          setError(`För många fel. Försök igen efter ${until}.`);
          return;
        }
      }
      await onDeleted();
    } catch (e) {
      setError(
        missingInDatabase(e)
          ? "Det går inte att radera konton än. Det kommer i nästa uppdatering."
          : "Kunde inte radera kontot. Försök igen.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4 pt-1">
      {needsCode && target.kind === "child" && (
        <Field
          label={`Kod från ${target.parentName}`}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value.replace(/\D/g, ""))}
          className="tracking-[0.4em]"
          hint={`${target.parentName} hittar koden i sin app: ditt namn → Regler → Låsta appar på telefonen → Visa kod.`}
        />
      )}
      {needsWord && (
        <Field
          label={`Skriv ${DELETE_WORD} för att bekräfta`}
          autoCapitalize="characters"
          autoComplete="off"
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="mt-2 flex flex-col gap-2.5">
        <Button
          type="submit"
          variant="destructive"
          className="h-14 text-base"
          disabled={busy || !ready}
        >
          {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
          {label}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-14 text-base"
          onClick={onCancel}
          disabled={busy}
        >
          Avbryt
        </Button>
      </div>
    </form>
  );
}
