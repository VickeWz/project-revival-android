/**
 * Vanliga frågor på Hjälp-sidan, en lista för föräldrar och en för barn. Håll svaren i takt med
 * appen: knappar och kort nämns med sina namn i appen (till exempel "Skärmtid varje dag").
 */

export interface HelpQuestion {
  question: string;
  answer: string;
  /** A screen in the app the answer points to. */
  link?: { label: string; to: string };
}

export interface HelpGroup {
  title: string;
  questions: HelpQuestion[];
}

export const PARENT_HELP: HelpGroup[] = [
  {
    title: "Kom igång",
    questions: [
      {
        question: "Hur kopplar jag mitt barns konto?",
        answer: "Barnet öppnar Profil → Koppla förälder i sin app och visar en sexsiffrig kod. Du väljer Lägg till barn på översikten och skriver in koden. Koden kan bara användas en gång och slutar gälla efter en kort stund. Ett barn kan kopplas till flera föräldrar.",
      },
      {
        question: "Vad behöver barnets telefon?",
        answer: "GameRun-appen, inloggad med barnets konto. Barnet behöver tillåta steg i Hälsa (iPhone) eller Health Connect (Android), och plats under pass så att sträckan kan mätas. Låset för apparna slås på i GameRun på barnets telefon.",
      },
      {
        question: "Mitt barn har fått en ny telefon. Vad gör jag?",
        answer: "Ett barnkonto fungerar på en telefon åt gången. Tryck Flytta vid telefonen på barnets sida och logga sedan in med barnets konto på den nya telefonen.",
      },
    ],
  },
  {
    title: "Skärmtid och belöningar",
    questions: [
      {
        question: "Hur tjänar barnet skärmtid?",
        answer: "På tre sätt: rörelse (pass och dagens steg), uppgifter i matte, svenska och engelska (1 minut per rätt svar), och utmaningar som 5 km på en vecka. Du kan också ge grundtid varje dag och extra tid när du vill.",
      },
      {
        question: "Hur räknas steg och pass?",
        answer: "Varje ålder från 8 till 18 år har sin egen formel. I ett pass blir steg och GPS-sträcka poäng, till exempel 150 steg = 1 poäng och 1 km = 3 poäng för en 10-åring; äldre barn behöver fler steg. Skärmtiden växer ju längre passet pågår: 20 poäng ger 33 minuter, 40 poäng 80 minuter och 80 poäng 4 timmar. Steg utanför pass ger tid upp till ett tak per dag, 60 minuter om du inte väljer något annat. Åldern anges när barnet skapar kontot. Du ändrar den under Regler → Ålder på barnets sida, och talen under Skärmtid från rörelse.",
      },
      {
        question: "Kan barnet fuska genom att skaka telefonen?",
        answer: "Inte i ett pass. Sträckan mäts med GPS, och bara de steg som sträckan räcker till ger tid. Att skaka telefonen på stället ger ingen sträcka. Steg utanför pass går inte att kontrollera, därför har de ett tak per dag som du bestämmer, och Max per dag gäller för all skärmtid.",
      },
      {
        question: "Hur sätter jag ett tak för skärmtiden?",
        answer: "Välj Max per dag (1–4 timmar) under Skärmtid varje dag på barnets sida. Tid över taket ges inte, förutom extra tid som du själv ger. Där väljer du också grundtid, som barnet får när dagen börjar.",
      },
      {
        question: "Hur länge gäller minuterna?",
        answer: "Varje minut gäller i 48 timmar, och grundtid som inte används försvinner vid midnatt. Barnet kan alltså inte spara ihop mycket tid och använda allt på en gång.",
      },
      {
        question: "Kan jag bestämma nivån på uppgifterna?",
        answer: "Ja. Under Uppgifter på barnets sida väljer du Lätt, Mellan eller Svår, så kan barnet bara göra uppgifter på den nivån. Välj Barnet väljer för att låta barnet bestämma själv igen.",
      },
      {
        question: "Vad gör Boosta ämnen?",
        answer: "Ett boostat ämne ger 2 minuter per rätt svar i stället för 1. Välj ämnen under Uppgifter på barnets sida, så ser barnet dem med grön ram och 2x.",
      },
      {
        question: "Hur ger jag extra tid eller svarar på en förfrågan?",
        answer: "Tryck Ge extra tid på barnets sida. När barnet ber om mer tid syns förfrågan på översikten. Där kan du ändra antalet minuter, godkänna eller avslå.",
      },
    ],
  },
  {
    title: "Lås och regler",
    questions: [
      {
        question: "Vad är skärmfri tid?",
        answer: "Under tiderna du väljer är apparna låsta, och barnet låser upp dem med intjänad tid. Utanför tiderna, eller när skärmfri tid är avstängd, är alla appar öppna. På iPhone gäller tiderna först när iPhone-appen har stöd för dem; till dess är apparna låsta utom när barnet har låst upp.",
      },
      {
        question: "Hur begränsar jag en app, till exempel 30 minuter om dagen?",
        answer: "Öppna Appgränser på barnets sida och välj appar och minuter. Appen är öppen tills dagens tid är slut och är sedan låst resten av dagen. Har barnet Android väljer du apparna i en lista; har barnet iPhone väljs de på barnets telefon med en kod från dig.",
      },
      {
        question: "Kan vissa appar alltid vara öppna eller alltid låsta?",
        answer: "Ja, om barnet har Android. Under Appgränser finns Alltid öppna och Aldrig öppna. Aldrig öppna gäller även när barnet har låst upp.",
      },
      {
        question: "Kan barnet stänga av låset?",
        answer: "På iPhone kräver ändringar av låset en engångskod från dig (Låsta och tillåtna appar → Visa kod). På Android kan du lägga Inställningar i Aldrig öppna, så att låset inte kan stängas av där. Den som har full tillgång till telefonen kan ändå ta bort låset, till exempel genom att återställa telefonen.",
      },
    ],
  },
  {
    title: "Uppgifter och integritet",
    questions: [
      {
        question: "Vad sparas om mitt barn?",
        answer: "Dagens steg, avslutade pass (steg och sträcka, inte var barnet har varit), uppgiftsrundor, utmaningar, skärmtid och födelseår (från åldern som anges när kontot skapas). Bara barnet och kopplade föräldrar ser uppgifterna.",
        link: { label: "Läs mer om integritet", to: "/privacy-policy" },
      },
      {
        question: "Hur kopplar jag bort ett barn?",
        answer: "Längst ner på barnets sida finns Koppla bort. Barnets konto finns kvar, men du ser inte längre barnets uppgifter och kan inte ändra reglerna.",
      },
    ],
  },
];

export const CHILD_HELP: HelpGroup[] = [
  {
    title: "Tjäna tid",
    questions: [
      {
        question: "Hur tjänar jag skärmtid?",
        answer: "Gå eller spring i ett pass, gör uppgifter i matte, svenska och engelska, eller klara utmaningar under Tjäna → Rörelse. Dina vanliga steg under dagen ger också lite tid.",
      },
      {
        question: "Hur mycket tid ger ett pass?",
        answer: "Ju längre du rör dig i ett pass, desto mer ger varje steg: en timme ger mer än dubbelt så mycket som en halvtimme. Hur många steg som behövs beror på din ålder, och varje kilometer ger extra. Du ser vad som gäller för dig under Tjäna → Rörelse.",
      },
      {
        question: "Varför gav passet ingen tid?",
        answer: "Passet räknar stegen när GPS:en ser att du rör dig framåt. Tillåt exakt plats för GameRun. Steg på stället, eller inomhus där GPS:en inte når, räknas i stället som vardagssteg.",
      },
      {
        question: "Vad är utmaningar?",
        answer: "Mål som 5 km på en vecka eller tre dagar i rad, under Tjäna → Rörelse. Fäst de du vill följa med nålen, så syns de medan passet pågår (du kan fästa fler under passet också). När du klarar en får du extra minuter när passet sparas.",
      },
    ],
  },
  {
    title: "Använda tid",
    questions: [
      {
        question: "Hur låser jag upp mina appar?",
        answer: "Välj antal minuter på Hem och tryck Lås upp. Apparna är öppna tills tiden är slut.",
      },
      {
        question: "Hur länge gäller mina minuter?",
        answer: "I 48 timmar. Grundtiden från din förälder gäller bara samma dag.",
      },
      {
        question: "Hur ber jag om mer tid?",
        answer: "Tryck Be om mer tid på Hem och välj antal minuter. Din förälder får frågan i sin app.",
      },
    ],
  },
  {
    title: "Problem",
    questions: [
      {
        question: "Varför uppdateras inte stegen?",
        answer: "Kontrollera att GameRun får läsa steg och distans i Hälsa (iPhone) eller Health Connect (Android). Under pass räknar telefonen stegen direkt, men Hälsa och Health Connect kan komma med lite fördröjning. På Android behöver en app som räknar steg, till exempel Google Fit, Samsung Health eller Fitbit, skicka dem till Health Connect.",
      },
      {
        question: "Hur kopplar jag mitt konto till en förälder?",
        answer: "Öppna Profil → Koppla förälder. Visa koden för din förälder, som skriver in den under Lägg till barn.",
      },
    ],
  },
];
