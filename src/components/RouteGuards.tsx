import type { ReactNode } from "react";
import { Navigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { useSearchParams } from "@/lib/router-compat";
import Login from "@/screens/Login";
import Onboarding from "@/screens/Onboarding";
import { GameRunLogo } from "@/components/GameRunLogo";

function Spinner() {
  return (
    <div role="status" aria-label="Laddar" className="min-h-screen bg-background flex flex-col items-center justify-center gap-6">
      <GameRunLogo label={null} className="h-16 w-16" />
      <div className="animate-spin w-6 h-6 border-[3px] border-primary border-t-transparent rounded-full motion-reduce:animate-none" />
    </div>
  );
}

export function ProtectedRoute({ children, allowedRole }: { children: ReactNode; allowedRole?: "parent" | "child" }) {
  const { user, profile, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/" replace />;
  if (profile && !profile.onboarding_complete) return <Navigate to="/onboarding" replace />;
  if (allowedRole && profile?.role !== allowedRole)
    return <Navigate to={profile?.role === "parent" ? "/parent" : "/child"} replace />;
  return <>{children}</>;
}

export function AuthRedirect() {
  const { user, profile, loading } = useAuth();
  if (loading) return <Spinner />;
  if (user && profile) {
    if (!profile.onboarding_complete) return <Navigate to="/onboarding" replace />;
    return <Navigate to={profile.role === "parent" ? "/parent" : "/child"} replace />;
  }
  return <Login />;
}

/** The introduction after sign-up; `?igen=1` (Inställningar → Visa introduktionen igen) shows it again later. */
export function OnboardingRoute() {
  const { user, profile, loading } = useAuth();
  const [search] = useSearchParams();
  if (loading) return <Spinner />;
  if (!user || !profile) return <Navigate to="/" replace />;
  if (profile.onboarding_complete) {
    if (search.get("igen") === "1") return <Onboarding replay />;
    return <Navigate to={profile.role === "parent" ? "/parent" : "/child"} replace />;
  }
  return <Onboarding />;
}
