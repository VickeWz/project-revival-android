import { useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { unusedMinutes } from "@/lib/screen-time";

/**
 * "Avsluta och lås" under a running unlock. It asks first, so a stray tap never locks the phone, and
 * says how many minutes go back to the balance (whole minutes; a started minute counts as used).
 */
export function EndUnlockButton({ expiresAt, busy, onEnd }: { expiresAt: number; busy: boolean; onEnd: () => void }) {
  const [open, setOpen] = useState(false);
  const back = unusedMinutes(expiresAt);
  return (
    <>
      <Button variant="outline" className="mt-4 h-11 w-full bg-card" disabled={busy} onClick={() => setOpen(true)}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Lock className="h-4 w-4" aria-hidden="true" />}
        Avsluta och lås
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Avsluta skärmtiden nu?</AlertDialogTitle>
            <AlertDialogDescription>
              Apparna låses direkt.{" "}
              {back > 0 ? `${back} min som är kvar går tillbaka till ditt saldo.` : "Det som är kvar är mindre än en minut."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Fortsätt</AlertDialogCancel>
            <AlertDialogAction onClick={onEnd}>Avsluta och lås</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
