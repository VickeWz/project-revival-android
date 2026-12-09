import type { LucideIcon } from "lucide-react";
import { Database, Eye, EyeOff, Footprints, Lock, MapPin, ShieldCheck, Smartphone, Sparkles, UserCheck, Users } from "lucide-react";
import { AppScreen } from "@/components/layout/AppScreen";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "@/lib/router-compat";

// Where steps come from in this app (the iPhone app reads Hälsa only).
const HEALTH_APPS = "Hälsa eller Health Connect";
const HEALTH_DATA = "Steg och distans från Hälsa (iPhone) eller Health Connect (Android), och på iPhone även aktivitetsminuter. Annan hälsodata läses inte.";
const HEALTH_SETTINGS = "Hälsa (iPhone) eller Health Connect (Android)";

/** The short version everyone reads: one line each. */
const SUMMARY: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Footprints, title: "Bara steg och sträcka", text: `Från ${HEALTH_APPS}. Annan hälsodata läses inte.` },
  { icon: MapPin, title: "GPS bara under pass", text: "Sträckan sparas, inte var du har varit." },
  { icon: Users, title: "Bara familjen ser det", text: "Barnet och kopplade föräldrar, ingen annan." },
  { icon: EyeOff, title: "Låset läser inte skärmen", text: "Det används bara för att låsa appar." },
  { icon: ShieldCheck, title: "Skyddat", text: "Allt skickas krypterat och kräver inloggning." },
];

/** The details, folded away under "Läs mer". */
const DETAILS: { icon: LucideIcon; title: string; summary: string; items: string[] }[] = [
  {
    icon: Database,
    title: "Uppgifter som sparas",
    summary: "Steg, pass, skärmtid och konto",
    items: [
      HEALTH_DATA,
      "Under pass: sträckan i meter, mätt med GPS medan passet pågår. Var du har varit sparas inte.",
      "Namn och e-postadress för kontot.",
      "Skärmtid, avslutade pass, uppgiftsrundor och utmaningar.",
      "Barnets födelseår, från åldern som anges när kontot skapas.",
      "Ett id för barnets telefon som GameRun skapar (inte telefonnummer eller IMEI), så att ett barnkonto bara används på en telefon.",
    ],
  },
  {
    icon: Eye,
    title: "Vem ser vad",
    summary: "Barnet och kopplade föräldrar",
    items: [
      "Barnet ser sin egen skärmtid, sina pass och sina utmaningar.",
      "Kopplade föräldrar ser barnets skärmtid, dagens steg, sparad aktivitet och förfrågningar, och bestämmer reglerna.",
      "Andra användare ser inte uppgifterna.",
    ],
  },
  {
    icon: Smartphone,
    title: "Låset på barnets telefon",
    summary: "Vad låset ser på iPhone och Android",
    items: [
      "iPhone: apparna som låses väljs på telefonen och lämnar den aldrig (Apples Skärmtid).",
      "Android: låset ser vilken app som är öppen och hur länge appar har använts i dag. Det stannar på telefonen och läser aldrig vad som står på skärmen.",
      "Android: namnen på apparna på hemskärmen delas med kopplade föräldrar, så att de kan välja appar för appgränser. Inga ikoner eller användningstider skickas.",
    ],
  },
  {
    icon: Sparkles,
    title: "AI-sammanfattning",
    summary: "Bara dagens antal steg",
    items: [
      "Sammanfattningen av dagens aktivitet skickar bara dagens antal steg till AI.",
      "Den ändrar aldrig skärmtiden.",
    ],
  },
  {
    icon: Lock,
    title: "Så skyddas uppgifterna",
    summary: "Kryptering, inloggning och åtkomstregler",
    items: [
      "Uppgifterna skickas krypterat.",
      "Inloggning och åtkomstregler skyddar varje konto och varje familjekoppling.",
      "En kopplingskod fungerar en gång och sparas inte i klartext.",
    ],
  },
  {
    icon: UserCheck,
    title: "Dina val",
    summary: "Stäng av steg eller plats, eller koppla bort",
    items: [
      `Stäng av åtkomsten till steg i ${HEALTH_SETTINGS} när du vill.`,
      "Platsen används bara under pass och kan stängas av i telefonens inställningar. Passet räknas då som vardagssteg.",
      "En förälder kan koppla bort ett barn längst ner på barnets sida.",
    ],
  },
];

const GROUP_HEADING = "ml-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground";

export default function PrivacyPolicy() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const isChild = profile?.role === "child";

  return (
    <AppScreen nav={isChild} back={{ label: isChild ? "Profil" : "Inställningar", onClick: () => navigate(isChild ? "/profile" : "/settings") }} title="Integritet">
      <p className="-mt-4 text-muted-foreground">Så här hanterar GameRun dina uppgifter.</p>

      <section aria-labelledby="privacy-summary" className="space-y-2.5">
        <h2 id="privacy-summary" className={GROUP_HEADING}>I korthet</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {SUMMARY.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-center gap-3 px-4 py-3">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold leading-snug">{title}</span>
                <span className="block text-sm text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="privacy-details" className="space-y-2.5">
        <h2 id="privacy-details" className={GROUP_HEADING}>Läs mer</h2>
        <Accordion type="multiple" className="overflow-hidden rounded-2xl border border-border bg-card">
          {DETAILS.map(({ icon: Icon, title, summary, items }) => (
            <AccordionItem key={title} value={title} className="border-border last:border-b-0">
              <AccordionTrigger className="gap-3 px-4 py-3 text-left hover:no-underline [&>svg]:text-muted-foreground">
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-primary">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold leading-snug">{title}</span>
                    <span className="block text-sm font-normal text-muted-foreground">{summary}</span>
                  </span>
                </span>
              </AccordionTrigger>
              <AccordionContent className="px-4 pb-4">
                <ul className="space-y-2 border-t border-border pt-3">
                  {items.map((item) => (
                    <li key={item} className="flex gap-2.5 leading-relaxed text-muted-foreground">
                      <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>
    </AppScreen>
  );
}
