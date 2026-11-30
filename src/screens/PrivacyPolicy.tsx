import type { ReactNode } from "react";
import { Database, Eye, Lock, ShieldCheck, Smartphone, Sparkles, UserCheck } from "lucide-react";
import { AppScreen } from "@/components/layout/AppScreen";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "@/lib/router-compat";

interface Section {
  icon: ReactNode;
  title: string;
  items: string[];
}

/** Where steps come from in this app (the iPhone app reads Hälsa only). */
const HEALTH_SOURCE = "Hälsa (iPhone) eller Health Connect (Android)";
const HEALTH_DATA = "Steg och distans från Hälsa (iPhone) eller Health Connect (Android), och på iPhone även aktivitetsminuter. Annan hälsodata läses inte.";

const SECTIONS: Section[] = [
  {
    icon: <Database className="h-5 w-5" />,
    title: "Det här använder GameRun",
    items: [
      HEALTH_DATA,
      "Under pass: sträckan i meter, mätt med GPS medan passet pågår. Var du har varit sparas inte.",
      "Namn och e-postadress för kontot.",
      "Skärmtid, avslutade pass, uppgiftsrundor och utmaningar.",
      "Barnets födelseår, om en förälder anger det.",
      "Ett id för barnets telefon som GameRun skapar (inte telefonnummer eller IMEI), så att ett barnkonto bara används på en telefon.",
    ],
  },
  {
    icon: <Eye className="h-5 w-5" />,
    title: "Vem ser vad",
    items: [
      "Barnet ser sin egen skärmtid, sina pass och sina utmaningar.",
      "Kopplade föräldrar ser barnets skärmtid, dagens steg, sparad aktivitet och förfrågningar, och bestämmer reglerna.",
      "Andra användare ser inte uppgifterna.",
    ],
  },
  {
    icon: <Smartphone className="h-5 w-5" />,
    title: "Låset på barnets telefon",
    items: [
      "iPhone: apparna som låses väljs på telefonen och lämnar den aldrig (Apples Skärmtid).",
      "Android: låset ser vilken app som är öppen och hur länge appar har använts i dag. Det används bara för låset och appgränserna och stannar på telefonen. Låset läser aldrig vad som står på skärmen.",
      "Android: namnen på apparna på hemskärmen delas med kopplade föräldrar, så att de kan välja appar för appgränser. Inga ikoner eller användningstider skickas.",
    ],
  },
  {
    icon: <Sparkles className="h-5 w-5" />,
    title: "AI-sammanfattning",
    items: [
      "Sammanfattningen av dagens aktivitet skickar bara dagens antal steg till AI.",
      "Den ändrar aldrig skärmtiden.",
    ],
  },
  {
    icon: <Lock className="h-5 w-5" />,
    title: "Så skyddas uppgifterna",
    items: [
      "Uppgifterna skickas krypterat.",
      "Inloggning och åtkomstregler skyddar varje konto och varje familjekoppling.",
      "En kopplingskod fungerar en gång och sparas inte i klartext.",
    ],
  },
  {
    icon: <UserCheck className="h-5 w-5" />,
    title: "Dina val",
    items: [
      `Stäng av åtkomsten till steg i ${HEALTH_SOURCE} när du vill.`,
      "Platsen används bara under pass och kan stängas av i telefonens inställningar. Passet räknas då som vardagssteg.",
      "En förälder kan koppla bort ett barn längst ner på barnets sida.",
    ],
  },
];

export default function PrivacyPolicy() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const isChild = profile?.role === "child";

  return (
    <AppScreen nav={isChild} back={{ label: "Inställningar", onClick: () => navigate("/settings") }} title="Integritet">
      <div className="-mt-4 flex items-start gap-3 rounded-2xl bg-muted p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <p className="text-sm leading-relaxed text-foreground">
          GameRun gör rörelse och uppgifter till skärmtid. Här står vilka uppgifter appen använder, varför och vem som ser dem.
        </p>
      </div>

      {SECTIONS.map((section) => (
        <section key={section.title} aria-label={section.title} className="space-y-2.5">
          <h2 className="ml-1 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
            <span aria-hidden="true" className="text-primary [&>svg]:h-4 [&>svg]:w-4">{section.icon}</span>
            {section.title}
          </h2>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {section.items.map((item) => (
              <li key={item} className="px-4 py-3.5 text-[15px] leading-relaxed text-foreground">{item}</li>
            ))}
          </ul>
        </section>
      ))}
    </AppScreen>
  );
}
