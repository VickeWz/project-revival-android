import type { ReactNode } from "react";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** A bottom sheet for one account change: a title, an optional text and the form. */
export function AccountSheet({
  open,
  onOpenChange,
  title,
  description,
  icon,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92vh] border-border bg-card">
        <div className="mx-auto w-full max-w-lg overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2">
          <DrawerHeader className="space-y-3 px-0 text-left">
            {icon}
            <DrawerTitle className="font-display text-[22px] font-bold">{title}</DrawerTitle>
            {description ? (
              <DrawerDescription asChild>
                <div className="text-[15px] text-muted-foreground">{description}</div>
              </DrawerDescription>
            ) : (
              <DrawerDescription className="sr-only">{title}</DrawerDescription>
            )}
          </DrawerHeader>
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

/** A labelled text field in the style of Login. */
export function Field({
  label,
  hint,
  className,
  ...props
}: React.ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <Input
        {...props}
        className={cn("h-[52px] rounded-[14px] border-border bg-muted text-base", className)}
      />
      {hint && <span className="text-[13px] text-muted-foreground">{hint}</span>}
    </label>
  );
}
