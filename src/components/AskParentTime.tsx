import { useState } from "react";
import { Clock, HandHeart, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { TimeRequestChoices } from "@/components/TimeRequestChoices";
import { useTimeRequest } from "@/hooks/useTimeRequest";
import type { RequestChoice } from "@/lib/lock-screen";

/** "Be om mer tid": lives next to the balance, opens a bottom sheet with 5, 10 or 15 minutes (same as the lock screen). */
export function AskParentTime() {
  const { parent, loading, pending, sending, send } = useTimeRequest();
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState<RequestChoice>(10);

  const submit = async () => {
    if (!parent) return;
    if (await send(minutes)) {
      toast.success("Förfrågan skickad!", { description: `${parent.name} ser din förfrågan om ${minutes} minuter.` });
      setOpen(false);
    }
  };

  if (pending !== null) {
    return (
      <p role="status" className="flex items-center justify-center gap-2 rounded-2xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground">
        <Clock className="h-4 w-4" aria-hidden="true" />
        Väntar på svar om {pending} min från {parent?.name ?? "din förälder"}
      </p>
    );
  }

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>
        <Button variant="ghost" className="h-12 w-full text-primary hover:bg-primary/10 hover:text-primary">
          <HandHeart className="h-5 w-5" aria-hidden="true" />
          Be förälder om mer tid
        </Button>
      </DrawerTrigger>
      <DrawerContent className="border-border bg-card">
        <div className="mx-auto w-full max-w-lg px-5 bottom-bar-safe">
          <DrawerHeader className="px-0 text-left">
            <DrawerTitle className="font-display text-xl">Be om mer tid</DrawerTitle>
            <DrawerDescription>
              {parent
                ? `Hur mycket extra tid vill du ha? ${parent.name} får frågan i sin app.`
                : "Din förälder behöver koppla ditt konto först."}
            </DrawerDescription>
          </DrawerHeader>
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Laddar" />
            </div>
          ) : !parent ? (
            <p className="rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
              Be din förälder lägga till dig i sin GameRun-app. Sedan kan du be om tid här.
            </p>
          ) : (
            <div className="space-y-5 pt-2">
              <TimeRequestChoices value={minutes} onChange={setMinutes} disabled={sending} />
              <Button size="lg" className="w-full" onClick={() => void submit()} disabled={sending}>
                {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Skicka förfrågan om {minutes} min
              </Button>
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
