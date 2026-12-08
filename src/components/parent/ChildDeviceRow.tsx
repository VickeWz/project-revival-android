import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { toast } from "sonner";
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
import { loadChildDevice, releaseChildDevice, type ChildDevice } from "@/lib/device-binding";
import { missingInDatabase } from "@/lib/daily-screen-time";

/**
 * A row in the child's rules: which phone the account is bound to (one account per phone), and
 * "Flytta" to free it for a new phone. The old phone is signed out at its next start and cannot unlock.
 */
export function ChildDeviceRow({ childId, childName }: { childId: string; childName: string }) {
  // "Elias" → "Elias konto", "Test Kid" → "Test Kids konto".
  const owner = /[sxz]$/i.test(childName) ? childName : `${childName}s`;
  const [device, setDevice] = useState<ChildDevice | null | undefined>(undefined);
  const [confirming, setConfirming] = useState(false);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setDevice(undefined);
    void loadChildDevice(childId).then((found) => { if (!cancelled) setDevice(found); });
    return () => { cancelled = true; };
  }, [childId]);

  const move = async () => {
    setMoving(true);
    try {
      await releaseChildDevice(childId);
      setDevice(null);
      toast.success(`${owner} konto kan flyttas`, { description: "Logga in på den nya telefonen. Den gamla loggas ut när GameRun startar där." });
    } catch (error) {
      toast.error(missingInDatabase(error) ? "Det här är inte aktiverat i databasen än." : "Kunde inte flytta kontot. Försök igen.");
    } finally {
      setMoving(false);
      setConfirming(false);
    }
  };

  const phone = device?.platform === "android" ? "Android-telefon" : "iPhone";
  const since = device ? new Date(device.boundAt).toLocaleDateString("sv-SE", { day: "numeric", month: "short" }) : "";

  return (
    <li className="flex min-h-16 items-center gap-3 px-4 py-3">
      <span aria-hidden="true" className="icon-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
        <Smartphone className="h-5 w-5 text-primary" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Telefon</span>
        <span className="block text-sm text-muted-foreground">
          {device === undefined ? "Hämtar…" : device ? `Kopplad till en ${phone} sedan ${since}` : "Kopplas när barnet loggar in på sin telefon"}
        </span>
      </span>
      {device && (
        <button type="button" onClick={() => setConfirming(true)} className="shrink-0 rounded-full px-3 py-2 text-sm font-semibold text-primary active:bg-primary/10">
          Flytta
        </button>
      )}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Flytta {owner} konto till en ny telefon?</AlertDialogTitle>
            <AlertDialogDescription>
              Ett barnkonto kan bara användas på en telefon. Den gamla telefonen loggas ut nästa gång GameRun startar och kan inte längre låsa upp tid. Logga sedan in på den nya telefonen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={moving}>Avbryt</AlertDialogCancel>
            <AlertDialogAction disabled={moving} onClick={(event) => { event.preventDefault(); void move(); }}>
              Flytta
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
