import { useState } from "react";
import { ChevronRight, Shield } from "lucide-react";
import { AppScreen } from "@/components/layout/AppScreen";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "@/lib/router-compat";
import { CHILD_HELP, PARENT_HELP, type HelpGroup } from "@/lib/help-content";

type Audience = "foralder" | "barn";

/**
 * Vanliga frågor, grupperade, med svar som fälls ut. Föräldrar ser sina frågor först och barn
 * sina, men båda kan byta flik (en förälder kan vilja se vad barnet läser).
 */
export default function HelpSupport() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const isChild = profile?.role === "child";
  const [audience, setAudience] = useState<Audience>(isChild ? "barn" : "foralder");

  return (
    <AppScreen nav={isChild} back={{ label: isChild ? "Profil" : "Inställningar", onClick: () => navigate(isChild ? "/profile" : "/settings") }} title="Hjälp">
      <p className="-mt-4 text-muted-foreground">Svar på det man brukar undra över i GameRun.</p>

      <Tabs value={audience} onValueChange={(value) => setAudience(value as Audience)} className="space-y-7">
        <TabsList aria-label="Frågor för" className="grid h-auto w-full grid-cols-2 rounded-2xl bg-muted p-1">
          <TabsTrigger value="foralder" className="h-10 rounded-xl text-sm font-semibold data-[state=active]:bg-card">
            För föräldrar
          </TabsTrigger>
          <TabsTrigger value="barn" className="h-10 rounded-xl text-sm font-semibold data-[state=active]:bg-card">
            För barn
          </TabsTrigger>
        </TabsList>
        <TabsContent value="foralder" className="mt-0 space-y-7">
          <HelpGroups groups={PARENT_HELP} onOpen={navigate} />
        </TabsContent>
        <TabsContent value="barn" className="mt-0 space-y-7">
          <HelpGroups groups={CHILD_HELP} onOpen={navigate} />
        </TabsContent>
      </Tabs>

      <button
        type="button"
        onClick={() => navigate("/privacy-policy")}
        className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-muted/50"
      >
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-primary">
          <Shield className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Integritet</span>
          <span className="block text-sm text-muted-foreground">Vilka uppgifter GameRun använder och vem som ser dem</span>
        </span>
        <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      </button>
    </AppScreen>
  );
}

function HelpGroups({ groups, onOpen }: { groups: HelpGroup[]; onOpen: (to: string) => void }) {
  return (
    <>
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title} className="space-y-2.5">
          <h2 className="ml-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{group.title}</h2>
          <Accordion type="single" collapsible className="overflow-hidden rounded-2xl border border-border bg-card">
            {group.questions.map((item) => (
              <AccordionItem key={item.question} value={item.question} className="border-border last:border-b-0">
                <AccordionTrigger className="min-h-14 gap-3 px-4 py-3.5 text-left font-semibold leading-snug hover:no-underline [&>svg]:text-muted-foreground">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent className="px-4 pb-4 leading-relaxed text-muted-foreground">
                  <p>{item.answer}</p>
                  {item.link && <AnswerLink link={item.link} onOpen={onOpen} />}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      ))}
    </>
  );
}

function AnswerLink({ link, onOpen }: { link: { label: string; to: string }; onOpen: (to: string) => void }) {
  return (
    <button type="button" onClick={() => onOpen(link.to)} className="mt-2 inline-flex items-center gap-0.5 font-semibold text-primary">
      {link.label}
      <ChevronRight className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
