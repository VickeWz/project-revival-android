import { Home, User, Zap } from "lucide-react";
import { Link, useLocation } from "@/lib/router-compat";
import { cn } from "@/lib/utils";

// Three jobs, three tabs: see and use your time (Hem), earn more (Tjäna), you (Profil).
// `also` lists pushed screens that belong to a tab (Inställningar opens from Profil).
const navItems = [
  { to: "/child", icon: Home, label: "Hem", also: [] as string[] },
  { to: "/pass", icon: Zap, label: "Tjäna", also: [] as string[] },
  { to: "/profile", icon: User, label: "Profil", also: ["/settings"] },
];

/**
 * Material 3-style navigation bar: a tonal surface with a pill behind the active tab's icon. Solid, not
 * blurred: a blur over scrolling content made scrolling stutter on Android phones.
 */
export const BottomNav = () => {
  const { pathname } = useLocation();

  return (
    <nav
      aria-label="Huvudmeny"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card safe-bottom"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-3 px-2">
        {navItems.map(({ to, icon: Icon, label, also }) => {
          const isActive = [to, ...also].some((path) => pathname === path || pathname.startsWith(`${path}/`));
          return (
            <li key={to}>
              <Link
                to={to}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "group flex min-h-[72px] flex-col items-center justify-center gap-1 pb-2 pt-3 text-muted-foreground transition-colors",
                  isActive && "text-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex h-8 w-16 items-center justify-center rounded-full transition-all duration-200 group-active:scale-95",
                    isActive ? "bg-primary/10 text-primary dark:bg-primary/20" : "group-active:bg-muted",
                  )}
                >
                  <Icon className="h-6 w-6" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
                </span>
                <span className={cn("text-xs", isActive ? "font-bold" : "font-semibold")}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
