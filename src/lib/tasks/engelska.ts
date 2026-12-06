import { choice, pick, sample, type Generator, type Level } from "./questions";

type Glossary = ReadonlyArray<readonly [string, string]>; // [svenska, english]

// Groups of the same kind of word, so wrong answers are plausible. One translation per word.
const EASY_WORDS: Glossary[] = [
  [["hund", "dog"], ["katt", "cat"], ["häst", "horse"], ["fågel", "bird"], ["fisk", "fish"], ["ko", "cow"], ["gris", "pig"], ["mus", "mouse"]],
  [["röd", "red"], ["blå", "blue"], ["grön", "green"], ["gul", "yellow"], ["svart", "black"], ["vit", "white"], ["rosa", "pink"], ["brun", "brown"]],
  [["mamma", "mother"], ["pappa", "father"], ["bror", "brother"], ["syster", "sister"], ["farmor", "grandmother"], ["kusin", "cousin"]],
  [["äpple", "apple"], ["bröd", "bread"], ["mjölk", "milk"], ["vatten", "water"], ["ost", "cheese"], ["ägg", "egg"], ["smör", "butter"]],
  [["hus", "house"], ["bil", "car"], ["bok", "book"], ["skola", "school"], ["boll", "ball"], ["stol", "chair"], ["bord", "table"]],
  [["fem", "five"], ["åtta", "eight"], ["tolv", "twelve"], ["tjugo", "twenty"], ["tre", "three"], ["elva", "eleven"]],
  [["måndag", "Monday"], ["tisdag", "Tuesday"], ["onsdag", "Wednesday"], ["torsdag", "Thursday"], ["fredag", "Friday"], ["lördag", "Saturday"]],
  [["huvud", "head"], ["öga", "eye"], ["öra", "ear"], ["näsa", "nose"], ["mun", "mouth"], ["fot", "foot"], ["tand", "tooth"], ["hår", "hair"]],
  [["tröja", "sweater"], ["byxor", "trousers"], ["sko", "shoe"], ["jacka", "jacket"], ["strumpa", "sock"], ["klänning", "dress"], ["kjol", "skirt"], ["handske", "glove"]],
  [["springa", "run"], ["äta", "eat"], ["sova", "sleep"], ["simma", "swim"], ["läsa", "read"], ["skriva", "write"], ["hoppa", "jump"], ["sjunga", "sing"]],
  [["penna", "pen"], ["sudd", "eraser"], ["linjal", "ruler"], ["sax", "scissors"], ["väska", "bag"], ["klassrum", "classroom"]],
];
const MEDIUM_WORDS: Glossary[] = [
  [["kylskåp", "fridge"], ["nyckel", "key"], ["fönster", "window"], ["kudde", "pillow"], ["sked", "spoon"], ["gaffel", "fork"], ["kniv", "knife"], ["spegel", "mirror"]],
  [["trädgård", "garden"], ["flygplats", "airport"], ["bibliotek", "library"], ["sjukhus", "hospital"], ["kyrka", "church"], ["affär", "shop"], ["bro", "bridge"]],
  [["berg", "mountain"], ["strand", "beach"], ["skog", "forest"], ["ö", "island"], ["moln", "cloud"], ["regn", "rain"], ["snö", "snow"], ["vind", "wind"]],
  [["trött", "tired"], ["hungrig", "hungry"], ["arg", "angry"], ["rädd", "scared"], ["stolt", "proud"], ["uttråkad", "bored"]],
  [["läkare", "doctor"], ["polis", "police officer"], ["brandman", "firefighter"], ["bonde", "farmer"], ["tandläkare", "dentist"], ["sjuksköterska", "nurse"], ["snickare", "carpenter"]],
  [["farlig", "dangerous"], ["viktig", "important"], ["svår", "difficult"], ["dyr", "expensive"], ["billig", "cheap"], ["tyst", "quiet"], ["fattig", "poor"]],
  [["glömma", "forget"], ["komma ihåg", "remember"], ["låna", "borrow"], ["vänta", "wait"], ["försöka", "try"], ["bestämma", "decide"], ["förklara", "explain"], ["lova", "promise"]],
  [["igår", "yesterday"], ["imorgon", "tomorrow"], ["idag", "today"], ["alltid", "always"], ["aldrig", "never"], ["ofta", "often"], ["ibland", "sometimes"]],
];

const translate = (groups: Glossary[]): Generator => (rng) => {
  const group = pick(rng, groups);
  const [sv, en] = pick(rng, group);
  if (rng() < 0.5) {
    return choice(rng, `Vad betyder ”${en}” på svenska?`, sv, sample(rng, group.map(([word]) => word), 3, [sv]), `${en} = ${sv}`);
  }
  return choice(rng, `Hur säger man ”${sv}” på engelska?`, en, sample(rng, group.map(([, word]) => word), 3, [en]), `${sv} = ${en}`);
};

// [sentence, right form, wrong forms]
const PRESENT: ReadonlyArray<readonly [string, string, readonly string[]]> = [
  ["She ___ to school every day.", "goes", ["go", "going", "gone"]],
  ["He ___ football on Saturdays.", "plays", ["play", "playing", "is play"]],
  ["They ___ pizza on Fridays.", "eat", ["eats", "eating", "is eat"]],
  ["I ___ a brother and a sister.", "have", ["has", "having", "haves"]],
  ["My cat ___ on my bed.", "sleeps", ["sleep", "sleeping", "is sleep"]],
  ["We ___ in Sweden.", "live", ["lives", "living", "is live"]],
  ["It ___ a lot in autumn.", "rains", ["rain", "raining", "is rain"]],
  ["Tom ___ a new bike.", "has", ["have", "haves", "having"]],
  ["My brother ___ TV every evening.", "watches", ["watch", "watching", "watchs"]],
  ["She ___ her teeth twice a day.", "brushes", ["brush", "brushing", "brushs"]],
];
const present: Generator = (rng) => {
  const [sentence, answer, wrong] = pick(rng, PRESENT);
  return choice(rng, `Vilket ord passar? ${sentence}`, answer, wrong, "Med he, she och it får verbet ett -s i presens.");
};

// [sentence, am/is/are]
const BE: ReadonlyArray<readonly [string, "am" | "is" | "are"]> = [
  ["I ___ ten years old.", "am"], ["She ___ my best friend.", "is"], ["They ___ at home.", "are"], ["We ___ hungry.", "are"],
  ["It ___ cold today.", "is"], ["You ___ funny!", "are"], ["My parents ___ at work.", "are"], ["Tom ___ very tall.", "is"],
  ["The cat ___ under the bed.", "is"],
];
const amIsAre: Generator = (rng) => {
  const [sentence, answer] = pick(rng, BE);
  return choice(rng, `Vilket ord passar? ${sentence}`, answer, ["am", "is", "are"], "I am, he/she/it is, you/we/they are.");
};

// [sentence, a or an]: "an" before a vowel sound, also when the letter is a consonant (hour).
const ARTICLE_EASY: ReadonlyArray<readonly [string, "a" | "an"]> = [
  ["I have ___ apple.", "an"], ["She eats ___ egg.", "an"], ["That is ___ elephant.", "an"], ["I want ___ ice cream.", "an"],
  ["Take ___ umbrella!", "an"], ["We have ___ dog.", "a"], ["He has ___ banana.", "a"], ["That is ___ car.", "a"],
  ["I read ___ book.", "a"], ["They live in ___ house.", "a"],
];
const ARTICLE_HARD: ReadonlyArray<readonly [string, "a" | "an"]> = [
  ["We waited for ___ hour.", "an"], ["She is ___ honest girl.", "an"], ["My sister goes to ___ university.", "a"],
  ["He wears ___ uniform at work.", "a"], ["I saw ___ unicorn in a film.", "a"], ["It was ___ amazing day.", "an"],
];
const article = (sentences: typeof ARTICLE_EASY): Generator => (rng) => {
  const [sentence, answer] = pick(rng, sentences);
  return choice(rng, `Vilket ord passar? ${sentence}`, answer, [answer === "a" ? "an" : "a"],
    "Ljudet avgör: ”an” före vokalljud (an apple, an hour), annars ”a” (a dog, a university).");
};

// [one, many, wrong plurals]
const PLURALS: ReadonlyArray<readonly [string, string, readonly string[]]> = [
  ["child", "children", ["childs", "childrens", "childes"]], ["man", "men", ["mans", "mens", "manes"]],
  ["woman", "women", ["womans", "womens", "womanes"]], ["foot", "feet", ["foots", "feets", "footes"]],
  ["tooth", "teeth", ["tooths", "teeths", "toothes"]], ["mouse", "mice", ["mouses", "mices", "mousen"]],
  ["box", "boxes", ["boxs", "boxies", "boxses"]], ["baby", "babies", ["babys", "babyes", "babis"]],
  ["city", "cities", ["citys", "cityes", "citis"]], ["knife", "knives", ["knifes", "knivs", "knifves"]],
  ["sheep", "sheep", ["sheeps", "sheepes", "shoop"]], ["leaf", "leaves", ["leafs", "leavs", "leafes"]],
];
const plural: Generator = (rng) => {
  const [one, many, wrong] = pick(rng, PLURALS);
  return choice(rng, `Vilket ord passar? One ${one}, two ___.`, many, wrong, `one ${one} – two ${many}`);
};

const QUESTION_WORDS: Record<string, string> = { What: "vad", Where: "var", When: "när", Who: "vem", Why: "varför", How: "hur" };
const QUESTIONS: ReadonlyArray<readonly [string, keyof typeof QUESTION_WORDS]> = [
  ["___ do you live? – In Stockholm.", "Where"], ["___ old are you? – I'm eleven.", "How"], ["___ is your birthday? – In May.", "When"],
  ["___ is that girl? – She's my sister.", "Who"], ["___ are you sad? – Because I lost my keys.", "Why"], ["___ is your name? – Anna.", "What"],
  ["___ do you get to school? – By bus.", "How"], ["___ does the film start? – At seven.", "When"],
  ["___ is your favourite food? – Pizza.", "What"], ["___ did you call? – My grandma.", "Who"],
];
const questionWords: Generator = (rng) => {
  const [sentence, answer] = pick(rng, QUESTIONS);
  return choice(rng, `Vilket frågeord passar? ${sentence}`, answer, sample(rng, Object.keys(QUESTION_WORDS), 3, [answer]),
    `${answer} = ${QUESTION_WORDS[answer]}`);
};

// [sentence, right form, wrong forms]
const COMPARISON: ReadonlyArray<readonly [string, string, readonly string[]]> = [
  ["An elephant is ___ than a dog. (big)", "bigger", ["more big", "biggest", "biger"]],
  ["This test was ___ than the last one. (easy)", "easier", ["more easy", "easyer", "easiest"]],
  ["My new bike is ___ than my old one. (good)", "better", ["gooder", "more good", "best"]],
  ["The weather today is ___ than yesterday. (bad)", "worse", ["badder", "more bad", "worst"]],
  ["This book is ___ than the film. (interesting)", "more interesting", ["interestinger", "most interesting", "more interestinger"]],
  ["A cheetah is ___ than a horse. (fast)", "faster", ["more fast", "fastest", "fastter"]],
  ["Mount Everest is the ___ mountain in the world. (high)", "highest", ["higher", "most high", "highiest"]],
  ["Who is the ___ in your class? (tall)", "tallest", ["taller", "most tall", "tallist"]],
];
const comparison: Generator = (rng) => {
  const [sentence, answer, wrong] = pick(rng, COMPARISON);
  return choice(rng, `Vilket ord passar? ${sentence}`, answer, wrong,
    "Korta ord får -er och -est, långa ord får more och most. good – better – best, bad – worse – worst.");
};

// Correct spelling first, then three misspellings that are not real words.
const SPELLING: ReadonlyArray<readonly string[]> = [
  ["because", "becuse", "becouse", "beacause"], ["friend", "freind", "frend", "friand"],
  ["beautiful", "beutiful", "beautifull", "beatiful"], ["Wednesday", "Wensday", "Wednsday", "Wendesday"],
  ["different", "diffrent", "differant", "diferent"], ["tomorrow", "tommorow", "tomorow", "tommorrow"],
  ["February", "Febuary", "Februari", "Febrary"], ["people", "poeple", "peopel", "pepole"],
  ["enough", "enogh", "enouf", "inough"], ["which", "wich", "whitch", "wihch"], ["school", "scool", "shool", "shcool"],
  ["necessary", "neccessary", "necesary", "neccesary"],
];
const spelling: Generator = (rng) => {
  const [answer, ...wrong] = pick(rng, SPELLING);
  return choice(rng, "Vilket engelskt ord är rätt stavat?", answer!, wrong);
};

// [base, past, past participle, Swedish]
const IRREGULAR: ReadonlyArray<readonly [string, string, string, string]> = [
  ["go", "went", "gone", "gå"], ["eat", "ate", "eaten", "äta"], ["see", "saw", "seen", "se"], ["take", "took", "taken", "ta"],
  ["write", "wrote", "written", "skriva"], ["swim", "swam", "swum", "simma"], ["buy", "bought", "bought", "köpa"],
  ["think", "thought", "thought", "tänka"], ["run", "ran", "run", "springa"], ["drink", "drank", "drunk", "dricka"],
  ["sing", "sang", "sung", "sjunga"], ["give", "gave", "given", "ge"], ["find", "found", "found", "hitta"],
  ["sleep", "slept", "slept", "sova"], ["know", "knew", "known", "veta"], ["fly", "flew", "flown", "flyga"],
];
const regularized = (base: string) => (base.endsWith("e") ? `${base}d` : `${base}ed`);
const pastTense: Generator = (rng) => {
  const [base, past, participle, sv] = pick(rng, IRREGULAR);
  return choice(rng, `Vilket ord passar? Yesterday I ___ (${base} = ${sv}).`, past,
    [regularized(base), `${base}s`, participle !== past ? participle : `${base}ing`], `${base} – ${past} – ${participle}`);
};
const participle: Generator = (rng) => {
  const [base, past, part, sv] = pick(rng, IRREGULAR.filter(([, p, pp]) => p !== pp));
  return choice(rng, `Vilket ord passar? She has ___ (${base} = ${sv}).`, part,
    [past, regularized(base), `${base}ing`], `${base} – ${past} – ${part}. Efter ”have” används den tredje formen.`);
};

// [sentence, right form, wrong forms, why]
const TENSES: ReadonlyArray<readonly [string, string, readonly string[], string]> = [
  ["I ___ to London last summer.", "went", ["have gone", "go", "am going"], "”Last summer” är en avslutad tid, så verbet står i preteritum."],
  ["Look! It ___.", "is raining", ["rains", "rained", "has rain"], "Det händer just nu, så det blir is + -ing."],
  ["Have you ever ___ a horse?", "ridden", ["rode", "ride", "riding"], "ride – rode – ridden. Efter ”have” används den tredje formen."],
  ["Right now we ___ dinner.", "are eating", ["eat", "ate", "have eaten"], "”Right now” betyder just nu, så det blir are + -ing."],
  ["Every morning he ___ a shower.", "takes", ["is taking", "took", "take"], "Något man gör varje dag står i presens, med -s efter he."],
  ["When I was little, I ___ in Gothenburg.", "lived", ["have lived", "live", "am living"], "Det var förr och är slut nu, så verbet står i preteritum."],
  ["We ___ each other since we were five.", "have known", ["know", "knew", "are knowing"], "Med ”since” om något som fortfarande gäller används have + tredje formen."],
  ["Listen! Someone ___ at the door.", "is knocking", ["knocks", "knocked", "knock"], "Det händer just nu, så det blir is + -ing."],
];
const tenses: Generator = (rng) => {
  const [sentence, answer, wrong, why] = pick(rng, TENSES);
  return choice(rng, `Vilket ord passar? ${sentence}`, answer, wrong, why);
};

const PREPOSITIONS = ["at", "in", "on", "of", "to", "by", "for", "since", "with"];
const PREPOSITION_SENTENCES: ReadonlyArray<readonly [string, string]> = [
  ["I'm good ___ football.", "at"], ["She is interested ___ music.", "in"], ["It depends ___ the weather.", "on"],
  ["He is afraid ___ spiders.", "of"], ["I'm looking forward ___ the holidays.", "to"], ["This book was written ___ my teacher.", "by"],
  ["She has lived here ___ 2015.", "since"], ["I have known him ___ ten years.", "for"], ["We arrived ___ the airport late.", "at"],
];
const prepositions: Generator = (rng) => {
  const [sentence, answer] = pick(rng, PREPOSITION_SENTENCES);
  return choice(rng, `Vilket ord passar? ${sentence}`, answer, sample(rng, PREPOSITIONS, 3, [answer]));
};

// [sentence, much or many]: "many" for things you can count, "much" for things you cannot.
const MUCH_MANY: ReadonlyArray<readonly [string, "much" | "many"]> = [
  ["How ___ money do you have?", "much"], ["How ___ brothers do you have?", "many"], ["There isn't ___ milk left.", "much"],
  ["There aren't ___ people here today.", "many"], ["I don't have ___ time.", "much"], ["How ___ apples did you buy?", "many"],
  ["We didn't get ___ snow this winter.", "much"], ["She has read ___ books.", "many"],
];
const muchMany: Generator = (rng) => {
  const [sentence, answer] = pick(rng, MUCH_MANY);
  return choice(rng, `Vilket ord passar? ${sentence}`, answer, [answer === "much" ? "many" : "much"],
    "”many” om sådant man kan räkna (books, apples), ”much” om sådant man inte kan räkna (money, milk, time).");
};

const PHRASAL_VERBS: Glossary = [
  ["ge upp", "give up"], ["ta reda på", "find out"], ["ta hand om", "look after"], ["se fram emot", "look forward to"],
  ["ta på sig", "put on"], ["stiga upp", "get up"], ["få slut på", "run out of"], ["stänga av", "turn off"], ["dyka upp", "show up"],
];
const phrasalVerbs: Generator = (rng) => {
  const [sv, en] = pick(rng, PHRASAL_VERBS);
  return choice(rng, `Vad betyder ”${en}” på svenska?`, sv, sample(rng, PHRASAL_VERBS.map(([word]) => word), 3, [sv]), `${en} = ${sv}`);
};

// English words that look like a Swedish word but mean something else.
const FALSE_FRIENDS: ReadonlyArray<readonly [string, string, string]> = [
  ["eventually", "till slut", "eventuellt"], ["actually", "faktiskt", "aktuellt"], ["sensible", "förnuftig", "sensibel"],
  ["fabric", "tyg", "fabrik"], ["gift", "present", "gift"], ["chef", "kock", "chef"], ["novel", "roman", "novell"],
  ["billion", "miljard", "biljon"], ["become", "bli", "bekomma"],
];
const falseFriends: Generator = (rng) => {
  const [en, sv, trap] = pick(rng, FALSE_FRIENDS);
  const others = sample(rng, FALSE_FRIENDS.map(([, meaning]) => meaning), 2, [sv, trap]);
  return choice(rng, `Vad betyder ”${en}” på svenska?`, sv, [trap, ...others], `”${en}” betyder ${sv}, inte ${trap}.`);
};

export const ENGLISH: Record<Level, Generator[]> = {
  1: [translate(EASY_WORDS), translate(EASY_WORDS), present, amIsAre, article(ARTICLE_EASY)],
  2: [translate(MEDIUM_WORDS), present, pastTense, translate(EASY_WORDS), plural, questionWords, comparison, spelling, article(ARTICLE_HARD)],
  3: [pastTense, participle, prepositions, falseFriends, translate(MEDIUM_WORDS), muchMany, phrasalVerbs, tenses, spelling],
};
