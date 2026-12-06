import { choice, pick, sample, type Generator, type Level, type Rng } from "./questions";

type Pairs = ReadonlyArray<readonly [string, string]>;

/** "Vad är motsatsen/synonymen till X?" with wrong answers of the same word class. */
const fromPairs = (groups: Pairs[], question: (word: string) => string, explain: (a: string, b: string) => string): Generator => (rng) => {
  const group = pick(rng, groups);
  const [word, answer] = pick(rng, group);
  const wrong = sample(rng, group.map(([, other]) => other), 3, [answer, word]);
  return choice(rng, question(word), answer, wrong, explain(word, answer));
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// Opposites with one clear answer (no "gammal", which has both "ung" and "ny"; no "smal", which is
// the opposite of both "bred" and "tjock").
const OPPOSITE_ADJECTIVES: Pairs = [
  ["stor", "liten"], ["varm", "kall"], ["ljus", "mörk"], ["snabb", "långsam"], ["glad", "ledsen"],
  ["tung", "lätt"], ["lång", "kort"], ["öppen", "stängd"], ["full", "tom"], ["våt", "torr"],
  ["mjuk", "hård"], ["rik", "fattig"], ["tjock", "tunn"], ["stark", "svag"], ["frisk", "sjuk"],
  ["ren", "smutsig"], ["dyr", "billig"], ["ung", "gammal"], ["hög", "låg"], ["tidig", "sen"],
  ["vacker", "ful"], ["modig", "feg"], ["vild", "tam"],
];
const OPPOSITE_VERBS: Pairs = [
  ["börja", "sluta"], ["vinna", "förlora"], ["fråga", "svara"], ["skratta", "gråta"],
  ["köpa", "sälja"], ["öppna", "stänga"], ["komma ihåg", "glömma"], ["ge", "ta"],
  ["tända", "släcka"], ["fylla", "tömma"], ["vakna", "somna"], ["älska", "hata"],
];
const OPPOSITE_NOUNS: Pairs = [
  ["dag", "natt"], ["sommar", "vinter"], ["början", "slutet"], ["krig", "fred"], ["fiende", "vän"],
  ["morgon", "kväll"], ["vinst", "förlust"], ["öster", "väster"], ["norr", "söder"],
];
const opposites = fromPairs([OPPOSITE_ADJECTIVES, OPPOSITE_VERBS, OPPOSITE_NOUNS],
  (word) => `Vad är motsatsen till ”${word}”?`, (a, b) => `${a} – ${b}`);

const SYNONYM_ADJECTIVES: Pairs = [
  ["glad", "lycklig"], ["ledsen", "sorgsen"], ["arg", "ilsken"], ["rädd", "skrämd"], ["modig", "tapper"],
  ["smart", "klok"], ["lugn", "stilla"], ["konstig", "märklig"], ["vacker", "snygg"], ["snäll", "vänlig"],
  ["rolig", "kul"], ["snabb", "kvick"], ["trött", "sömnig"],
];
const SYNONYM_VERBS: Pairs = [
  ["börja", "starta"], ["prata", "tala"], ["titta", "kolla"], ["slänga", "kasta"], ["laga", "reparera"], ["springa", "rusa"],
  ["gömma", "dölja"], ["skrika", "vråla"], ["tänka", "fundera"],
];
const synonyms = fromPairs([SYNONYM_ADJECTIVES, SYNONYM_VERBS],
  (word) => `Vilket ord betyder ungefär samma sak som ”${word}”?`, (a, b) => `${a} och ${b} betyder ungefär samma sak`);

const HARD_SYNONYMS: Pairs[] = [
  [["förmodligen", "troligen"], ["omedelbart", "genast"], ["möjligen", "kanske"], ["ofta", "många gånger"]],
  [["bistå", "hjälpa"], ["upphöra", "sluta"], ["erhålla", "få"], ["påbörja", "starta"], ["avvakta", "vänta"]],
  [["ändamål", "syfte"], ["anledning", "orsak"], ["betydelse", "innebörd"], ["förmåga", "kapacitet"]],
  [["förvånad", "överraskad"], ["noggrann", "omsorgsfull"], ["väsentlig", "viktig"], ["ovanlig", "sällsynt"]],
];
const hardSynonyms = fromPairs(HARD_SYNONYMS,
  (word) => `Vilket ord betyder ungefär samma sak som ”${word}”?`, (a, b) => `${a} betyder ungefär ${b}`);

const WORDS = {
  substantiv: ["bil", "hund", "bok", "stol", "äpple", "skola", "boll", "katt", "hus", "sko", "penna", "lampa", "glass"],
  verb: ["springa", "äta", "hoppa", "läsa", "skriva", "simma", "sova", "cykla", "sjunga", "dansa", "leka", "tänka", "bygga"],
  adjektiv: ["glad", "röd", "snabb", "stor", "mjuk", "kall", "söt", "rolig", "trött", "grön", "liten", "blå", "varm"],
} as const;
const WORD_CLASS_HINT = {
  substantiv: "namn på en sak, ett djur eller en person",
  verb: "något man gör",
  adjektiv: "beskriver hur något är",
} as const;
const wordClasses: Generator = (rng) => {
  const target = pick(rng, Object.keys(WORDS) as Array<keyof typeof WORDS>);
  const others = (Object.keys(WORDS) as Array<keyof typeof WORDS>).filter((key) => key !== target).flatMap((key) => WORDS[key]);
  const answer = pick(rng, WORDS[target]);
  return choice(rng, `Vilket ord är ett ${target} (${WORD_CLASS_HINT[target]})?`, answer, sample(rng, others, 3), `”${answer}” är ett ${target}`);
};

const ALPHABET_WORDS = [
  "apa", "boll", "cykel", "dörr", "eld", "fisk", "glass", "hatt", "is", "jord", "kaka", "lampa", "mus",
  "näsa", "ost", "penna", "ros", "sol", "tåg", "uggla", "vagn", "zebra", "ål", "äpple", "öga",
];
const SAME_START = [
  ["bad", "bil", "bok", "bur", "byxa"], ["sal", "sax", "sil", "sol", "sur"], ["katt", "kex", "kniv", "kod", "kung"],
  ["mamma", "mat", "mos", "mus", "myra"], ["tak", "tid", "tom", "tunga", "tåg"], ["hal", "hem", "hus", "hylla", "häst"],
];
const firstInAlphabet = (words: (rng: Rng) => string[]): Generator => (rng) => {
  const options = words(rng);
  const answer = [...options].sort((a, b) => a.localeCompare(b, "sv"))[0]!;
  return choice(rng, "Vilket ord kommer först i alfabetet?", answer, options.filter((word) => word !== answer),
    "I svenska alfabetet kommer å, ä och ö sist, efter z.");
};
const alphabetEasy = firstInAlphabet((rng) => {
  const byLetter = new Map<string, string>();
  for (const word of sample(rng, ALPHABET_WORDS, ALPHABET_WORDS.length)) if (!byLetter.has(word[0]!)) byLetter.set(word[0]!, word);
  return [...byLetter.values()].slice(0, 4);
});
const alphabetSameStart = firstInAlphabet((rng) => sample(rng, pick(rng, SAME_START), 4));

// Correct spelling first, then three misspellings that are not real words.
const SPELLING_EASY: ReadonlyArray<readonly string[]> = [
  ["sjuk", "schuk", "skjuk", "shuk"], ["stjärna", "sjärna", "skjärna", "stärna"], ["choklad", "schoklad", "sjoklad", "tjoklad"],
  ["tjugo", "kjugo", "schugo", "sjugo"], ["ljus", "lius", "ljuss", "gjus"], ["hjärta", "järta", "gjärta", "hjerta"],
  ["skjorta", "sjorta", "schorta", "skorta"], ["mjölk", "mölk", "mjölck", "mjölg"], ["gärna", "järna", "gjärna", "gerna"],
  ["tröja", "tröia", "tröjja", "trögja"], ["äpple", "epple", "äppele", "äplle"], ["nyckel", "nykel", "nyckell", "nyckle"],
  ["känna", "tjänna", "chänna", "kenna"], ["kjol", "schol", "skjol", "chol"], ["sju", "schu", "skju", "shu"],
  ["kyrka", "tjyrka", "schyrka", "kyrrka"], ["göra", "jöra", "görra", "jöhra"], ["djur", "jur", "djurr", "gjur"],
  ["själv", "sjelv", "skjälv", "schälv"],
];
const SPELLING_HARD: ReadonlyArray<readonly string[]> = [
  ["kanske", "kansje", "kanshe", "kankse"], ["intressant", "intresant", "interessant", "intressang"],
  ["dessutom", "desutom", "dessotom", "dessuttom"], ["parallell", "paralell", "parallel", "paralel"],
  ["självklart", "självklat", "själfklart", "sjävklart"], ["restaurang", "resturang", "restaurrang", "restorang"],
  ["äntligen", "entligen", "äntlien", "ändtligen"], ["egentligen", "egentlien", "ejentligen", "egenligen"],
  ["medicin", "medisin", "meddicin", "medecin"], ["förmodligen", "förmodlien", "förmodlingen", "förmåldligen"],
  ["ingenjör", "ingenjörr", "inschenjör", "ingengör"], ["garage", "garasch", "garaje", "garrage"],
  ["journalist", "sjournalist", "jurnalist", "journalisst"], ["anledning", "anleding", "anledninng", "andledning"],
];
const spelling = (words: ReadonlyArray<readonly string[]>): Generator => (rng) => {
  const [answer, ...wrong] = pick(rng, words);
  return choice(rng, "Vilket ord är rätt stavat?", answer!, wrong);
};

// [article, one, many, wrong plurals that are not real words]
const PLURAL_EASY: ReadonlyArray<readonly [string, string, string, readonly string[]]> = [
  ["en", "bil", "bilar", ["bilor", "biler", "bils"]], ["en", "flicka", "flickor", ["flickar", "flicker", "flickas"]],
  ["en", "katt", "katter", ["kattar", "kattor", "katts"]], ["en", "hund", "hundar", ["hunder", "hundor", "hunds"]],
  ["en", "penna", "pennor", ["pennar", "penner", "pennas"]], ["en", "stol", "stolar", ["stoler", "stolor", "stols"]],
  ["ett", "äpple", "äpplen", ["äpplar", "äppler", "äpplor"]], ["en", "sko", "skor", ["skoar", "skoer", "skos"]],
  ["en", "säng", "sängar", ["sänger", "sängor", "sängs"]], ["en", "lampa", "lampor", ["lampar", "lamper", "lampas"]],
  ["ett", "barn", "barn", ["barnar", "barner", "barnor"]],
];
const PLURAL_HARD: ReadonlyArray<readonly [string, string, string, readonly string[]]> = [
  ["en", "man", "män", ["mannar", "manner", "mäner"]], ["en", "fot", "fötter", ["fotar", "foter", "fötrar"]],
  ["en", "bok", "böcker", ["bokor", "boker", "böckrar"]], ["en", "mus", "möss", ["musar", "musor", "mössar"]],
  ["en", "tand", "tänder", ["tandar", "tander", "tändar"]], ["en", "hand", "händer", ["handar", "hander", "händar"]],
  ["en", "gås", "gäss", ["gåsar", "gåser", "gässar"]], ["ett", "öga", "ögon", ["ögor", "ögar", "ögen"]],
  ["en", "natt", "nätter", ["nattar", "natter", "nättar"]], ["en", "stad", "städer", ["stadar", "stador", "städrar"]],
  ["ett", "land", "länder", ["lander", "landor", "ländrar"]],
];
const plural = (words: typeof PLURAL_EASY): Generator => (rng) => {
  const [article, one, many, wrong] = pick(rng, words);
  return choice(rng, `Vilket ord passar? ${capitalize(article)} ${one}, två ___.`, many, wrong, `${article} ${one} – två ${many}`);
};

const EN_WORDS = ["bil", "hund", "katt", "stol", "bok", "boll", "sko", "penna", "lampa", "dörr", "säng", "tröja", "fågel", "sol"];
const ETT_WORDS = ["hus", "äpple", "bord", "glas", "fönster", "träd", "öga", "barn", "får", "ägg", "moln", "golv", "tåg", "öra"];
const enEtt: Generator = (rng) => {
  const article = rng() < 0.5 ? "en" : "ett";
  const word = pick(rng, article === "en" ? EN_WORDS : ETT_WORDS);
  return choice(rng, `Heter det ”en” eller ”ett” ${word}?`, article, [article === "en" ? "ett" : "en"], `Det heter ”${article} ${word}”.`);
};

// Words that rhyme with each other; no word rhymes with a word in another group.
const RHYMES: ReadonlyArray<readonly string[]> = [
  ["katt", "hatt", "natt", "skatt"], ["sol", "stol", "kjol"], ["hus", "mus", "ljus", "grus"], ["boll", "noll", "troll"],
  ["bil", "pil", "fil"], ["hand", "sand", "land", "band", "strand"], ["säng", "äng", "gäng"], ["fisk", "disk"],
  ["ost", "frost", "rost"], ["bok", "krok", "klok"], ["glass", "pass", "vass"],
];
const rhymes: Generator = (rng) => {
  const group = pick(rng, RHYMES);
  const [word, answer] = sample(rng, group, 2) as [string, string];
  const wrong = sample(rng, RHYMES.filter((other) => other !== group), 3).map((other) => pick(rng, other));
  return choice(rng, `Vilket ord rimmar på ”${word}”?`, answer, wrong, `${word} – ${answer}`);
};

const CATEGORIES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["frukter", ["äpple", "banan", "päron", "apelsin", "plommon", "citron"]],
  ["djur", ["hund", "katt", "häst", "ko", "gris", "får"]],
  ["fordon", ["bil", "buss", "tåg", "cykel", "båt", "flygplan"]],
  ["kläder", ["tröja", "byxor", "mössa", "jacka", "strumpor", "kjol"]],
  ["färger", ["röd", "blå", "grön", "gul", "lila", "svart"]],
  ["möbler", ["stol", "bord", "soffa", "säng", "hylla", "byrå"]],
];
const oddOneOut: Generator = (rng) => {
  const [label, words] = pick(rng, CATEGORIES);
  const [, others] = pick(rng, CATEGORIES.filter(([other]) => other !== label));
  const answer = pick(rng, others);
  return choice(rng, "Vilket ord passar inte in?", answer, sample(rng, words, 3), `De andra är ${label}.`);
};

// [sentence, names (always a capital letter), days and months (never a capital letter)]
const CAPITALS: ReadonlyArray<readonly [string, readonly string[], readonly string[]]> = [
  ["Lisa bor i Malmö.", ["Malmö"], []], ["Vi åker till Göteborg på lördag.", ["Göteborg"], ["lördag"]],
  ["Ahmed och Sara spelar fotboll.", ["Sara"], []], ["I juli badar vi i Vättern.", ["Vättern"], ["juli"]],
  ["Min hund heter Bamse.", ["Bamse"], []], ["På måndag fyller Elias tio år.", ["Elias"], ["måndag"]],
  ["Mormor bor i Norge.", ["Norge"], []], ["I december åker Noah till Kiruna.", ["Noah", "Kiruna"], ["december"]],
];
const capitals: Generator = (rng) => {
  const [sentence, names, small] = pick(rng, CAPITALS);
  const wrong = [
    sentence.charAt(0).toLowerCase() + sentence.slice(1),
    ...names.map((name) => sentence.replace(name, name.toLowerCase())),
    ...small.map((word) => sentence.replace(word, capitalize(word))),
    sentence.slice(0, -1),
  ];
  return choice(rng, "Vilken mening är rätt skriven?", sentence, sample(rng, wrong, 3, [sentence]),
    "En mening börjar med stor bokstav och slutar med punkt. Namn har stor bokstav, men inte veckodagar och månader.");
};

// [infinitive, past tense, sentence, wrong forms]
const PAST_SV: ReadonlyArray<readonly [string, string, string, readonly string[]]> = [
  ["gå", "gick", "Igår ___ vi till parken.", ["går", "gådde", "gått"]],
  ["äta", "åt", "Igår ___ vi tacos till middag.", ["äter", "ätade", "ätit"]],
  ["skriva", "skrev", "Igår ___ jag ett brev till mormor.", ["skriver", "skrivde", "skrivit"]],
  ["springa", "sprang", "Igår ___ hon tre kilometer.", ["springer", "springde", "sprungit"]],
  ["sova", "sov", "Igår ___ jag till nio.", ["sover", "sovde", "sovit"]],
  ["se", "såg", "Igår ___ vi en film på bio.", ["ser", "sedde", "sett"]],
  ["dricka", "drack", "Igår ___ han tre glas mjölk.", ["dricker", "drickade", "druckit"]],
  ["sitta", "satt", "Igår ___ vi i soffan hela kvällen.", ["sitter", "sittade", "suttit"]],
  ["flyga", "flög", "Igår ___ vi till Spanien.", ["flyger", "flygde", "flugit"]],
  ["sjunga", "sjöng", "Igår ___ klassen en sång för rektorn.", ["sjunger", "sjungde", "sjungit"]],
  ["vinna", "vann", "Igår ___ vårt lag matchen.", ["vinner", "vinnade", "vunnit"]],
  ["ta", "tog", "Igår ___ vi bussen till stan.", ["tar", "tade", "tagit"]],
  ["komma", "kom", "Igår ___ mormor på besök.", ["kommer", "kommde", "kommit"]],
  ["bära", "bar", "Igår ___ jag hem alla kassar.", ["bär", "bärde", "burit"]],
  ["hoppa", "hoppade", "Igår ___ vi studsmatta.", ["hoppar", "hoppde", "hoppat"]],
  ["läsa", "läste", "Igår ___ jag en hel bok.", ["läser", "läsade", "läst"]],
];
const pastTense: Generator = (rng) => {
  const [infinitive, past, sentence, wrong] = pick(rng, PAST_SV);
  return choice(rng, `Vilket ord passar? ${sentence} (${infinitive})`, past, wrong,
    `att ${infinitive} – ${past}. Det hände igår, så verbet står i dåtid.`);
};

// [sentence, first part, second part]: compound words are written as one word, not apart or with a hyphen.
const COMPOUNDS: ReadonlyArray<readonly [string, string, string]> = [
  ["Min moster jobbar som ___.", "sjuk", "sköterska"], ["Vi bakade en ___ till efterrätt.", "äppel", "paj"],
  ["Jag borstar tänderna med min ___.", "tand", "borste"], ["Glöm inte ___ när du cyklar.", "cykel", "hjälmen"],
  ["På vintern bygger vi en ___.", "snö", "gubbe"], ["Han packade matsäcken i sin ___.", "rygg", "säck"],
  ["Vi såg en ___ på djurparken.", "is", "björn"], ["Ställ in mjölken i ___.", "kyl", "skåpet"],
  ["Hon spelar i ett ___.", "fotbolls", "lag"], ["Vi köpte ___ till hela klassen.", "glass", "strutar"],
];
const compounds: Generator = (rng) => {
  const [sentence, first, second] = pick(rng, COMPOUNDS);
  const answer = first + second;
  return choice(rng, `Vilket ord passar? ${sentence}`, answer, [`${first} ${second}`, `${first}-${second}`],
    `Sammansatta ord skrivs ihop: ”${answer}”. Isär kan de betyda något annat.`);
};

const ABBREVIATIONS: Pairs = [
  ["t.ex.", "till exempel"], ["bl.a.", "bland annat"], ["osv.", "och så vidare"], ["dvs.", "det vill säga"],
  ["ca", "cirka"], ["kl.", "klockan"], ["s.", "sida"], ["obs!", "observera"], ["fr.o.m.", "från och med"],
  ["t.o.m.", "till och med"], ["m.m.", "med mera"], ["st.", "stycken"],
];
const abbreviations: Generator = (rng) => {
  const [short, meaning] = pick(rng, ABBREVIATIONS);
  return choice(rng, `Vad betyder förkortningen ”${short}”?`, meaning, sample(rng, ABBREVIATIONS.map(([, m]) => m), 3, [meaning]),
    `${short} = ${meaning}`);
};

const MEANINGS: Pairs = [
  ["konsekvens", "en följd av något man gör"], ["argument", "ett skäl som stödjer en åsikt"],
  ["ironi", "att säga motsatsen till det man menar"], ["källkritik", "att granska om information går att lita på"],
  ["tolerant", "som accepterar att andra tycker och lever annorlunda"], ["objektiv", "saklig, utan egna åsikter"],
  ["subjektiv", "präglad av egna åsikter och känslor"], ["demokrati", "folkstyre, där folket väljer vilka som bestämmer"],
  ["perspektiv", "ett sätt att se på något, en synvinkel"], ["prioritera", "att välja vad som är viktigast först"],
  ["spontan", "som gör något direkt utan att planera"], ["ambitiös", "som anstränger sig mycket för att nå sina mål"],
  ["kompromiss", "en lösning där båda sidor ger efter lite"], ["empati", "förmågan att förstå hur andra känner"],
];
const meanings: Generator = (rng) => {
  const [word, meaning] = pick(rng, MEANINGS);
  return choice(rng, `Vad betyder ”${word}”?`, meaning, sample(rng, MEANINGS.map(([, m]) => m), 3, [meaning]), `${word}: ${meaning}`);
};

const IDIOMS: ReadonlyArray<readonly [string, string]> = [
  ["ha is i magen", "vara lugn och inte stressa"], ["glida in på en räkmacka", "få något utan att anstränga sig"],
  ["slå två flugor i en smäll", "klara två saker på en gång"], ["inte se skogen för alla träd", "missa helheten för alla detaljer"],
  ["ta tjuren vid hornen", "ta itu med något svårt direkt"], ["det är ingen ko på isen", "det är ingen fara"],
  ["kasta in handduken", "ge upp"], ["ana ugglor i mossen", "misstänka att något är fel"],
  ["hålla tummarna", "önska någon lycka till"], ["sitta i samma båt", "ha samma problem som någon annan"],
  ["få kalla fötter", "ångra sig i sista stund"], ["lägga rabarber på något", "ta något för sig själv utan att fråga"],
  ["vara ute och cykla", "ha helt fel"], ["ha en räv bakom örat", "vara listig"],
  ["gå som katten kring het gröt", "undvika att säga något rakt ut"], ["dra alla över en kam", "behandla alla som om de vore likadana"],
  ["ha tummen mitt i handen", "vara klumpig med händerna"],
];
const idioms: Generator = (rng) => {
  const [idiom, meaning] = pick(rng, IDIOMS);
  return choice(rng, `Vad betyder ”att ${idiom}”?`, meaning, sample(rng, IDIOMS.map(([, m]) => m), 3, [meaning]));
};

// Sentences with ___ and the right word; "de" is the subject form, "dem" the object form.
const DE_DEM: ReadonlyArray<readonly [string, "de" | "dem" | "De"]> = [
  ["Jag såg ___ i parken igår.", "dem"], ["___ spelar fotboll varje dag.", "De"], ["Kan du hjälpa ___ med läxan?", "dem"],
  ["Igår åkte ___ till stranden.", "de"], ["Vi bjöd in ___ till festen.", "dem"], ["___ har en hund som heter Bamse.", "De"],
  ["Läraren gav ___ en uppgift.", "dem"], ["När ___ kom hem var det mörkt.", "de"], ["Vet du var ___ bor?", "de"],
  ["Jag ringde ___ igår.", "dem"], ["___ som vann fick en pokal.", "De"], ["Mamma köpte glass till ___.", "dem"],
];
const deDem: Generator = (rng) => {
  const [sentence, answer] = pick(rng, DE_DEM);
  const wrong = answer === "dem" ? "de" : answer === "De" ? "Dem" : "dem";
  return choice(rng, `Vilket ord passar? ${sentence}`, answer, [wrong],
    answer.toLowerCase() === "de" ? "”De” gör något i meningen (som ”jag” eller ”vi”)." : "”Dem” är de som något görs mot (som ”mig” eller ”oss”).");
};

const VAR_VART: ReadonlyArray<readonly [string, "Var" | "Vart"]> = [
  ["___ bor du?", "Var"], ["___ ska du åka i sommar?", "Vart"], ["___ ligger mina skor?", "Var"],
  ["___ tog katten vägen?", "Vart"], ["___ är du nu?", "Var"], ["___ är du på väg?", "Vart"],
  ["___ har du lagt nycklarna?", "Var"], ["___ går bussen?", "Vart"], ["___ köpte du jackan?", "Var"], ["___ flyttade de?", "Vart"],
];
const varVart: Generator = (rng) => {
  const [sentence, answer] = pick(rng, VAR_VART);
  return choice(rng, `Vilket ord passar? ${sentence}`, answer, [answer === "Var" ? "Vart" : "Var"],
    answer === "Var" ? "”Var” frågar om en plats där något är." : "”Vart” frågar om riktningen dit något är på väg.");
};

const CLASS_NAMES = ["substantiv", "verb", "adjektiv", "adverb", "pronomen", "preposition", "konjunktion", "räkneord"];
const CLASS_IN_SENTENCE: ReadonlyArray<readonly [string, string, string]> = [
  ["Hon springer snabbt.", "snabbt", "adverb"], ["Vi åt glass efter skolan.", "efter", "preposition"],
  ["Han och jag spelar schack.", "jag", "pronomen"], ["Katten sover på mattan.", "sover", "verb"],
  ["Det var en spännande film.", "spännande", "adjektiv"], ["Jag är trött men glad.", "men", "konjunktion"],
  ["Tre katter satt på taket.", "Tre", "räkneord"], ["Glädjen var stor.", "Glädjen", "substantiv"],
  ["De kom hem sent.", "sent", "adverb"], ["Boken ligger under sängen.", "under", "preposition"],
  ["Hon skrev ett långt brev.", "skrev", "verb"], ["Vi spelade fotboll i två timmar.", "två", "räkneord"],
  ["Hon är snäll mot alla.", "snäll", "adjektiv"], ["Jag gillar dig.", "dig", "pronomen"],
  ["Fågeln flög över huset.", "över", "preposition"], ["Barnen lekte ute.", "Barnen", "substantiv"],
];
const classInSentence: Generator = (rng) => {
  const [sentence, word, answer] = pick(rng, CLASS_IN_SENTENCE);
  return choice(rng, `Vilken ordklass är ”${word}” i meningen ”${sentence}”?`, answer, sample(rng, CLASS_NAMES, 3, [answer]));
};

// [sentence, subject, predicate]: one-word subjects and one-word verbs, also in inverted sentences.
const SENTENCE_PARTS: ReadonlyArray<readonly [string, string, string]> = [
  ["Hunden skäller på brevbäraren.", "Hunden", "skäller"], ["Igår vann Sara loppet.", "Sara", "vann"],
  ["Elsa läser en spännande bok.", "Elsa", "läser"], ["På morgonen äter vi gröt.", "vi", "äter"],
  ["Bussen kom tio minuter sent.", "Bussen", "kom"], ["Efter skolan spelar Omar fotboll.", "Omar", "spelar"],
  ["Katten jagade en fjäril.", "Katten", "jagade"],
];
const sentenceParts: Generator = (rng) => {
  const [sentence, subject, predicate] = pick(rng, SENTENCE_PARTS);
  const words = sentence.replace(/[.!?]$/, "").split(" ");
  if (rng() < 0.5) {
    return choice(rng, `Vilket ord är subjekt i meningen ”${sentence}”?`, subject, sample(rng, words, 3, [subject]),
      `Subjektet är den som gör något: ”${subject}”.`);
  }
  return choice(rng, `Vilket ord är predikat i meningen ”${sentence}”?`, predicate, sample(rng, words, 3, [predicate]),
    `Predikatet är verbet, det som händer: ”${predicate}”.`);
};

export const SWEDISH: Record<Level, Generator[]> = {
  1: [opposites, wordClasses, alphabetEasy, spelling(SPELLING_EASY), plural(PLURAL_EASY), enEtt, rhymes, oddOneOut, capitals],
  2: [synonyms, spelling(SPELLING_HARD), deDem, varVart, alphabetSameStart, opposites, plural(PLURAL_HARD), pastTense, compounds, abbreviations],
  3: [idioms, classInSentence, hardSynonyms, spelling(SPELLING_HARD), deDem, meanings, sentenceParts, compounds],
};
