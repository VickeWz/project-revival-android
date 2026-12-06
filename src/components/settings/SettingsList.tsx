import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

/** A titled list of rows in Inställningar. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h2 className="ml-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{title}</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">{children}</ul>
    </section>
  );
}

interface RowProps {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  onClick?: () => void;
}

/** One row: an icon, a title with an optional description, and a switch, or a chevron when it opens something. */
export function Row({ icon, title, description, action, onClick }: RowProps) {
  const content = (
    <>
      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-primary">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-foreground">{title}</span>
        {description && <span className="block text-sm text-muted-foreground">{description}</span>}
      </span>
      {action ?? (onClick && <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />)}
    </>
  );
  const className = "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left";
  return (
    <li>
      {onClick ? (
        <button type="button" onClick={onClick} className={`${className} transition-colors hover:bg-muted/50`}>
          {content}
        </button>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  );
}
