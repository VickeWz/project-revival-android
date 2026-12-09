import { useEffect, useState } from "react";
import { ChevronRight, Footprints } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { loadActivePass, type ActivePass } from "@/lib/active-pass";
import { useNavigate } from "@/lib/router-compat";

const clock = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
};

/** On Hem while a movement pass runs: it is still going, with its time, and a way back to it. */
export function ActivePassBanner() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [pass, setPass] = useState<ActivePass | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!profile?.id) return;
    const read = () => setPass(loadActivePass(profile.id));
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [profile?.id]);

  useEffect(() => {
    if (!pass) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pass]);

  if (!pass) return null;
  return (
    <button
      type="button"
      onClick={() => navigate("/pass?del=rorelse")}
      className="card-navy flex w-full items-center gap-3 rounded-3xl px-4 py-3.5 text-left text-white"
    >
      <span aria-hidden="true" className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15">
        <Footprints className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Pass pågår · {clock(Math.max(0, Math.floor((now - pass.startedAt) / 1000)))}</span>
        <span className="block text-sm text-white/75">Tryck för att se passet eller avsluta det</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />
    </button>
  );
}
