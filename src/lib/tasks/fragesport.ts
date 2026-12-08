import { choice, shuffle, type Level, type Rng, type TaskQuestion } from "./questions";

/**
 * Frågesport (IQ-träning): a library of facts from school subjects and general knowledge, by level.
 * Each entry: topic, question, right answer, three wrong answers. Questions are keyed by their text,
 * so edit a question only to fix it (a changed text counts as a new question).
 */
export type QuizTopic = "Biologi" | "Historia" | "Geografi" | "Matematik" | "Naturvetenskap" | "Allmänbildning";
type Entry = readonly [QuizTopic, string, string, string, string, string];

const EASY: readonly Entry[] = [
  ["Biologi", "Vilket djur är störst?", "Elefant", "Katt", "Mus", "Hund"],
  ["Naturvetenskap", "Vilken planet ligger närmast solen?", "Merkurius", "Venus", "Mars", "Jorden"],
  ["Biologi", "Vilket är människokroppens största organ?", "Huden", "Hjärtat", "Levern", "Lungorna"],
  ["Biologi", "Hur många ben har en spindel?", "8", "6", "10", "4"],
  ["Biologi", "Hur många ben har en insekt?", "6", "8", "4", "10"],
  ["Geografi", "Vad heter Sveriges huvudstad?", "Stockholm", "Göteborg", "Malmö", "Uppsala"],
  ["Allmänbildning", "Vilken färg får man om man blandar blått och gult?", "Grönt", "Lila", "Orange", "Brunt"],
  ["Allmänbildning", "Vilken färg får man om man blandar rött och gult?", "Orange", "Grönt", "Lila", "Rosa"],
  ["Matematik", "Hur många dagar har en vecka?", "7", "5", "6", "8"],
  ["Matematik", "Hur många månader har ett år?", "12", "10", "11", "13"],
  ["Biologi", "Vad kallas en kos unge?", "Kalv", "Föl", "Lamm", "Valp"],
  ["Biologi", "Vad kallas en hästs unge?", "Föl", "Kalv", "Lamm", "Valp"],
  ["Biologi", "Vad kallas en hunds unge?", "Valp", "Kattunge", "Föl", "Kalv"],
  ["Biologi", "Vilket av de här djuren kan flyga?", "Fladdermus", "Pingvin", "Struts", "Kanin"],
  ["Biologi", "Vilken av de här fåglarna kan inte flyga?", "Pingvin", "Örn", "Sparv", "Duva"],
  ["Biologi", "Vad äter pandor nästan bara?", "Bambu", "Fisk", "Gräs", "Bär"],
  ["Biologi", "Vilket av de här är en frukt?", "Banan", "Morot", "Potatis", "Lök"],
  ["Biologi", "Vilket av de här djuren är ett däggdjur?", "Val", "Haj", "Lax", "Gädda"],
  ["Biologi", "Vad behöver växter för att kunna göra sin egen näring?", "Solljus", "Mörker", "Sand", "Snö"],
  ["Naturvetenskap", "Vad heter stjärnan som är närmast jorden?", "Solen", "Månen", "Polstjärnan", "Mars"],
  ["Naturvetenskap", "Vad är det som kretsar runt jorden?", "Månen", "Solen", "Mars", "Jupiter"],
  ["Allmänbildning", "Vilken årstid kommer efter vintern?", "Våren", "Sommaren", "Hösten", "Vintern"],
  ["Naturvetenskap", "Vid hur många grader fryser vatten?", "0 °C", "10 °C", "100 °C", "−20 °C"],
  ["Naturvetenskap", "Vid ungefär hur många grader kokar vatten?", "100 °C", "50 °C", "0 °C", "200 °C"],
  ["Matematik", "Hur många hörn har en triangel?", "3", "4", "5", "6"],
  ["Matematik", "Hur många sidor har en kvadrat?", "4", "3", "5", "6"],
  ["Matematik", "Hur många minuter är en timme?", "60", "100", "30", "24"],
  ["Matematik", "Hur många timmar har ett dygn?", "24", "12", "60", "100"],
  ["Matematik", "Hur många sekunder är en minut?", "60", "100", "30", "10"],
  ["Geografi", "Vilket hav ligger öster om Sverige?", "Östersjön", "Nordsjön", "Medelhavet", "Atlanten"],
  ["Geografi", "Vilket land ligger väster om Sverige?", "Norge", "Finland", "Danmark", "Tyskland"],
  ["Geografi", "Vilket land gränsar till Sverige i öster?", "Finland", "Norge", "Danmark", "Island"],
  ["Geografi", "Vad heter Sveriges största sjö?", "Vänern", "Vättern", "Mälaren", "Siljan"],
  ["Allmänbildning", "Vilka färger har den svenska flaggan?", "Blått och gult", "Rött och vitt", "Grönt och gult", "Blått och vitt"],
  ["Biologi", "Vilket är Sveriges största landdjur?", "Älg", "Björn", "Varg", "Ren"],
  ["Naturvetenskap", "Vad kallas vatten som har frusit?", "Is", "Ånga", "Regn", "Dimma"],
  ["Biologi", "Vilken gas andas vi in som kroppen behöver?", "Syre", "Koldioxid", "Helium", "Rök"],
  ["Biologi", "Vilket organ pumpar runt blodet i kroppen?", "Hjärtat", "Hjärnan", "Magen", "Lungorna"],
  ["Biologi", "Vilket organ tänker vi med?", "Hjärnan", "Hjärtat", "Levern", "Njurarna"],
  ["Biologi", "Vilket av de här djuren lägger ägg?", "Höna", "Ko", "Hund", "Katt"],
  ["Biologi", "Vilket djur har en snabel?", "Elefant", "Giraff", "Zebra", "Noshörning"],
  ["Biologi", "Vilket djur har längst hals?", "Giraff", "Elefant", "Häst", "Kamel"],
  ["Biologi", "Vad blir ett grodyngel när det växer upp?", "En groda", "En fisk", "En ödla", "En fågel"],
  ["Naturvetenskap", "Hur många färger brukar man säga att regnbågen har?", "7", "5", "3", "10"],
  ["Naturvetenskap", "Vad heter planeten vi bor på?", "Jorden", "Mars", "Venus", "Saturnus"],
  ["Naturvetenskap", "Vilken planet kallas den röda planeten?", "Mars", "Jupiter", "Venus", "Merkurius"],
  ["Naturvetenskap", "Vilken är den största planeten i vårt solsystem?", "Jupiter", "Saturnus", "Jorden", "Mars"],
  ["Naturvetenskap", "Vilken planet är känd för sina stora ringar?", "Saturnus", "Mars", "Jorden", "Merkurius"],
  ["Biologi", "Vad kallas många fiskar som simmar tillsammans?", "Ett stim", "En flock", "En hjord", "En svärm"],
  ["Biologi", "Vad gör bin av blommornas nektar?", "Honung", "Mjölk", "Sylt", "Socker"],
  ["Allmänbildning", "Vilken månad kommer efter maj?", "Juni", "Juli", "April", "Augusti"],
  ["Allmänbildning", "I vilken månad firar vi jul?", "December", "November", "Januari", "Oktober"],
  ["Allmänbildning", "Hur många spelare har ett fotbollslag på planen samtidigt?", "11", "9", "7", "15"],
  ["Allmänbildning", "Vilken sport spelar man med klubba och puck?", "Ishockey", "Fotboll", "Tennis", "Basket"],
  ["Allmänbildning", "Vilket av de här instrumenten har tangenter?", "Piano", "Gitarr", "Trumma", "Fiol"],
  ["Naturvetenskap", "Vad mäter man med en termometer?", "Temperatur", "Längd", "Vikt", "Tid"],
  ["Geografi", "Vad är motsatsen till norr?", "Söder", "Öster", "Väster", "Uppåt"],
  ["Geografi", "Åt vilket håll går solen upp?", "Öster", "Väster", "Norr", "Söder"],
  ["Biologi", "Vilket av de här djuren andas med gälar?", "Fisk", "Delfin", "Säl", "Val"],
  ["Biologi", "Vad äter kor?", "Gräs", "Kött", "Fisk", "Insekter"],
  ["Biologi", "Vilket djur bär sitt hus på ryggen?", "Snigel", "Myra", "Mus", "Fjäril"],
  ["Geografi", "Vad heter Sveriges högsta berg?", "Kebnekaise", "Åreskutan", "Sylarna", "Helags"],
  ["Naturvetenskap", "Vad kallas det när det faller små iskristaller från himlen?", "Snö", "Regn", "Dimma", "Dagg"],
  ["Biologi", "Vilket av de här är en grönsak?", "Morot", "Äpple", "Banan", "Päron"],
  ["Geografi", "Vad kallas ett stort område med många träd?", "Skog", "Öken", "Äng", "Hav"],
  ["Geografi", "Var finns det mycket sand och nästan inget vatten?", "I en öken", "I en skog", "I en regnskog", "I en sjö"],
  ["Geografi", "I vilken världsdel ligger Sverige?", "Europa", "Asien", "Afrika", "Amerika"],
  ["Allmänbildning", "Vad heter sagan där en flicka med röd luva möter en varg?", "Rödluvan", "Askungen", "Snövit", "Törnrosa"],
  ["Allmänbildning", "Vem skrev böckerna om Pippi Långstrump?", "Astrid Lindgren", "Selma Lagerlöf", "Elsa Beskow", "Sven Nordqvist"],
  ["Allmänbildning", "Vad heter Pippi Långstrumps häst?", "Lilla Gubben", "Herr Nilsson", "Pelle", "Bamse"],
  ["Allmänbildning", "Vad heter katten som bor hos Pettson?", "Findus", "Pelle", "Mons", "Bamse"],
  ["Matematik", "Hur många hjul har en vanlig cykel?", "2", "3", "4", "1"],
  ["Naturvetenskap", "Vad behöver en eld för att kunna brinna?", "Syre", "Vatten", "Sand", "Is"],
  ["Biologi", "Vilket djur har svarta och vita ränder?", "Zebra", "Elefant", "Flodhäst", "Isbjörn"],
  ["Geografi", "Var lever isbjörnar?", "I Arktis", "I Antarktis", "I Afrika", "I Sydamerika"],
  ["Biologi", "Var lever pingviner i det vilda?", "På södra halvklotet", "Vid Nordpolen", "I Sverige", "I Sahara"],
  ["Biologi", "Vilket av de här djuren går i ide på vintern?", "Björn", "Älg", "Räv", "Hare"],
  ["Naturvetenskap", "Vad kallas fruset vatten som hänger ner från taket?", "Istapp", "Snöboll", "Hagel", "Dagg"],
  ["Naturvetenskap", "Vad kallas det när det blixtrar och mullrar?", "Åska", "Dimma", "Frost", "Dagg"],
  ["Biologi", "Vilket djur säger \"mu\"?", "Ko", "Får", "Gris", "Häst"],
  ["Matematik", "Vilket tal kommer efter 99?", "100", "98", "1 000", "90"],
  ["Matematik", "Hur många är ett dussin?", "12", "10", "6", "20"],
  ["Biologi", "Vad heter den del av växten som sitter under jorden?", "Roten", "Bladet", "Blomman", "Stjälken"],
  ["Biologi", "Hur många ögon har en människa?", "2", "1", "3", "4"],
  ["Allmänbildning", "Vilken dag kommer efter fredag?", "Lördag", "Torsdag", "Söndag", "Måndag"],
  ["Naturvetenskap", "Vad är det som lyser på himlen på natten och ändrar form under månaden?", "Månen", "Solen", "Molnen", "Norrskenet"],
  ["Historia", "Vilka seglade från Norden med sina skepp för ungefär 1 000 år sedan?", "Vikingarna", "Romarna", "Egyptierna", "Inkafolket"],
  ["Historia", "Vad gjorde människor sina verktyg av under stenåldern?", "Sten", "Plast", "Stål", "Glas"],
  ["Historia", "Vad bodde kungar och riddare i på medeltiden?", "Slott och borgar", "Skyskrapor", "Igloor", "Husbilar"],
  ["Historia", "Vad kallas de stora djur som levde för väldigt länge sedan och nu är utdöda?", "Dinosaurier", "Elefanter", "Hästar", "Valar"],
  ["Historia", "Vad kallas tiden då vikingarna levde?", "Vikingatiden", "Stenåldern", "Rymdåldern", "Istiden"],
];

const MEDIUM: readonly Entry[] = [
  ["Geografi", "Vilket är världens största hav?", "Stilla havet", "Atlanten", "Indiska oceanen", "Norra ishavet"],
  ["Geografi", "Vilken flod rinner genom Egypten?", "Nilen", "Donau", "Amazonfloden", "Ganges"],
  ["Geografi", "Vilket är världens högsta berg?", "Mount Everest", "K2", "Kilimanjaro", "Mont Blanc"],
  ["Geografi", "Vad heter Norges huvudstad?", "Oslo", "Bergen", "Trondheim", "Stavanger"],
  ["Geografi", "Vad heter Danmarks huvudstad?", "Köpenhamn", "Århus", "Odense", "Ålborg"],
  ["Geografi", "Vad heter Finlands huvudstad?", "Helsingfors", "Åbo", "Tammerfors", "Uleåborg"],
  ["Geografi", "Vad heter Frankrikes huvudstad?", "Paris", "Lyon", "Marseille", "Nice"],
  ["Geografi", "Vad heter Tysklands huvudstad?", "Berlin", "München", "Hamburg", "Frankfurt"],
  ["Geografi", "Vad heter Spaniens huvudstad?", "Madrid", "Barcelona", "Sevilla", "Valencia"],
  ["Geografi", "Vad heter Italiens huvudstad?", "Rom", "Milano", "Venedig", "Neapel"],
  ["Geografi", "Vad heter Storbritanniens huvudstad?", "London", "Manchester", "Liverpool", "Edinburgh"],
  ["Geografi", "Vad heter Japans huvudstad?", "Tokyo", "Kyoto", "Osaka", "Hiroshima"],
  ["Geografi", "Vilket land har formen av en stövel?", "Italien", "Spanien", "Grekland", "Portugal"],
  ["Historia", "I vilket land ligger pyramiderna i Giza?", "Egypten", "Mexiko", "Grekland", "Indien"],
  ["Geografi", "Vilken världsdel är störst till ytan?", "Asien", "Afrika", "Europa", "Nordamerika"],
  ["Geografi", "Hur många världsdelar räknar man oftast med i svensk skola?", "7", "3", "4", "10"],
  ["Geografi", "Vilket hav ligger mellan Europa och Afrika?", "Medelhavet", "Röda havet", "Svarta havet", "Östersjön"],
  ["Geografi", "Vilket är världens största land till ytan?", "Ryssland", "Kanada", "Kina", "USA"],
  ["Geografi", "Vilket språk talar man i Brasilien?", "Portugisiska", "Spanska", "Engelska", "Franska"],
  ["Geografi", "Vilket språk talar flest i Mexiko?", "Spanska", "Portugisiska", "Engelska", "Franska"],
  ["Geografi", "I vilket land ligger Stora barriärrevet?", "Australien", "Brasilien", "Indien", "Sydafrika"],
  ["Biologi", "Vilket pungdjur i Australien är känt för att hoppa?", "Känguru", "Koala", "Vombat", "Pungdjävul"],
  ["Geografi", "Vilket landskap är Sveriges största?", "Lappland", "Jämtland", "Dalarna", "Småland"],
  ["Geografi", "Vilken är Sveriges största ö?", "Gotland", "Öland", "Orust", "Hisingen"],
  ["Geografi", "Hur många landskap har Sverige?", "25", "21", "30", "12"],
  ["Naturvetenskap", "Vilken gas tar växterna upp när de gör fotosyntes?", "Koldioxid", "Syre", "Kväve", "Helium"],
  ["Biologi", "Vad kallas det när växter gör socker med hjälp av solljus?", "Fotosyntes", "Förbränning", "Avdunstning", "Matsmältning"],
  ["Naturvetenskap", "Vilket är det hårdaste naturliga materialet?", "Diamant", "Guld", "Järn", "Granit"],
  ["Naturvetenskap", "Vilket ämne har den kemiska formeln H₂O?", "Vatten", "Syre", "Salt", "Väte"],
  ["Biologi", "Ungefär hur många ben har en vuxen människa?", "206", "106", "306", "50"],
  ["Biologi", "Vilket organ renar blodet och gör urin?", "Njurarna", "Lungorna", "Hjärtat", "Magsäcken"],
  ["Biologi", "Hur många tänder har en vuxen människa när alla visdomständer har kommit?", "32", "20", "24", "40"],
  ["Biologi", "Vilket är det största djuret som har levt på jorden?", "Blåvalen", "Afrikansk elefant", "Tyrannosaurus", "Valhajen"],
  ["Biologi", "Vilket är världens snabbaste landdjur?", "Gepard", "Lejon", "Antilop", "Häst"],
  ["Biologi", "Vad kallas djur som äter både växter och kött?", "Allätare", "Rovdjur", "Växtätare", "Asätare"],
  ["Biologi", "Vad kallas djur som bara äter växter?", "Växtätare", "Rovdjur", "Allätare", "Asätare"],
  ["Biologi", "Hur många hjärtan har en bläckfisk?", "3", "1", "2", "8"],
  ["Allmänbildning", "Vilken fågel är en symbol för fred?", "Duvan", "Örnen", "Kråkan", "Svanen"],
  ["Biologi", "Vad kallas hanen hos höns?", "Tupp", "Kyckling", "Gås", "Kalkon"],
  ["Naturvetenskap", "Vilken planet är näst närmast solen?", "Venus", "Jorden", "Mars", "Jupiter"],
  ["Naturvetenskap", "Hur många planeter finns i vårt solsystem?", "8", "9", "7", "10"],
  ["Naturvetenskap", "Vad heter galaxen som vi bor i?", "Vintergatan", "Andromeda", "Orion", "Karlavagnen"],
  ["Naturvetenskap", "Hur lång tid tar det för jorden att åka ett varv runt solen?", "Ett år", "En dag", "En månad", "En vecka"],
  ["Naturvetenskap", "Hur lång tid tar det för jorden att snurra ett varv runt sig själv?", "Ungefär ett dygn", "En vecka", "Ett år", "En timme"],
  ["Naturvetenskap", "Vad kallas det när månen kommer mellan jorden och solen och skymmer solen?", "Solförmörkelse", "Månförmörkelse", "Norrsken", "Midnattssol"],
  ["Naturvetenskap", "Vad heter de färgade ljusen som kan synas på himlen långt norrut?", "Norrsken", "Regnbåge", "Midnattssol", "Stjärnfall"],
  ["Geografi", "Vad kallas det när solen inte går ner på sommaren i norra Sverige?", "Midnattssol", "Polarnatt", "Norrsken", "Dagjämning"],
  ["Historia", "Vilket år landade människor på månen för första gången?", "1969", "1959", "1979", "1989"],
  ["Historia", "Vem var den första människan som gick på månen?", "Neil Armstrong", "Buzz Aldrin", "Jurij Gagarin", "Christer Fuglesang"],
  ["Historia", "Vem var den första människan i rymden?", "Jurij Gagarin", "Neil Armstrong", "Valentina Teresjkova", "John Glenn"],
  ["Historia", "Vad kallas vikingarnas stora krigsskepp?", "Långskepp", "Galär", "Ångbåt", "Kanot"],
  ["Historia", "Ungefär när började vikingatiden?", "På 700-talet", "På 1200-talet", "På 300-talet", "På 1500-talet"],
  ["Historia", "Vilka byggde pyramiderna i Giza?", "De gamla egyptierna", "Romarna", "Vikingarna", "Grekerna"],
  ["Historia", "Vad heter romarnas stora arena i Rom där gladiatorer slogs?", "Colosseum", "Pantheon", "Akropolis", "Forum Romanum"],
  ["Historia", "I vilket land ligger Akropolis?", "Grekland", "Italien", "Turkiet", "Egypten"],
  ["Historia", "Vem uppfann dynamiten?", "Alfred Nobel", "Anders Celsius", "Carl von Linné", "Thomas Edison"],
  ["Naturvetenskap", "Vem gav namn åt temperaturskalan där vatten fryser vid 0 grader?", "Anders Celsius", "Alfred Nobel", "Isaac Newton", "Carl von Linné"],
  ["Biologi", "Vilken svensk gav växter och djur vetenskapliga namn i två delar?", "Carl von Linné", "Charles Darwin", "Anders Celsius", "Alfred Nobel"],
  ["Allmänbildning", "Vem skrev Nils Holgerssons underbara resa genom Sverige?", "Selma Lagerlöf", "Astrid Lindgren", "August Strindberg", "Elsa Beskow"],
  ["Historia", "Vilket år blev Sverige medlem i EU?", "1995", "1985", "2001", "1972"],
  ["Allmänbildning", "Vad heter Sveriges parlament?", "Riksdagen", "Regeringen", "Kommunen", "Senaten"],
  ["Allmänbildning", "Hur många år är det mellan riksdagsvalen i Sverige?", "4", "2", "3", "5"],
  ["Allmänbildning", "Vad heter Sveriges valuta?", "Krona", "Euro", "Dollar", "Pund"],
  ["Allmänbildning", "Vilket datum är Sveriges nationaldag?", "6 juni", "1 maj", "24 juni", "17 maj"],
  ["Matematik", "Hur många grader är en rät vinkel?", "90", "45", "180", "360"],
  ["Matematik", "Hur många grader är ett helt varv?", "360", "180", "90", "100"],
  ["Matematik", "Vad kallas en figur med sex hörn och sex sidor?", "Sexhörning", "Femhörning", "Åttahörning", "Fyrhörning"],
  ["Matematik", "Hur många centimeter är en meter?", "100", "10", "1 000", "50"],
  ["Matematik", "Hur många gram är ett kilo?", "1 000", "100", "10", "10 000"],
  ["Matematik", "Vilket av de här talen är ett primtal?", "7", "9", "15", "21"],
  ["Matematik", "Vilket tal betyder den romerska siffran X?", "10", "5", "50", "100"],
  ["Matematik", "Vilket tal betyder den romerska siffran V?", "5", "10", "50", "1"],
  ["Matematik", "Hur många millimeter är en centimeter?", "10", "100", "1 000", "5"],
  ["Naturvetenskap", "Vad heter kraften som drar saker mot jorden?", "Tyngdkraft", "Magnetism", "Friktion", "Elektricitet"],
  ["Naturvetenskap", "Vad kallas det när vatten blir till vattenånga?", "Avdunstning", "Kondensation", "Frysning", "Smältning"],
  ["Naturvetenskap", "Vad kallas det när vattenånga blir till små vattendroppar?", "Kondensation", "Avdunstning", "Smältning", "Frysning"],
  ["Biologi", "Vilken del av växten tar upp vatten från jorden?", "Rötterna", "Bladen", "Blommorna", "Frukten"],
  ["Biologi", "Vilket av de här djuren är ett kräldjur?", "Orm", "Groda", "Fladdermus", "Lax"],
  ["Biologi", "Vilket av de här djuren är ett groddjur?", "Groda", "Ödla", "Orm", "Sköldpadda"],
  ["Allmänbildning", "Hur många strängar har en vanlig gitarr?", "6", "4", "5", "8"],
  ["Allmänbildning", "Vem målade Mona Lisa?", "Leonardo da Vinci", "Michelangelo", "Pablo Picasso", "Vincent van Gogh"],
  ["Allmänbildning", "Hur ofta hålls olympiska sommarspel?", "Vart fjärde år", "Varje år", "Vartannat år", "Vart tredje år"],
  ["Allmänbildning", "Hur många ringar finns i den olympiska symbolen?", "5", "4", "6", "7"],
  ["Historia", "Vad byggdes för att skydda Kina mot anfall norrifrån?", "Kinesiska muren", "Hadrianus mur", "Berlinmuren", "Danevirke"],
  ["Geografi", "Vilken stad har kanaler i stället för gator och ligger i Italien?", "Venedig", "Rom", "Milano", "Florens"],
  ["Biologi", "Vad heter den del av ögat som har färg?", "Regnbågshinnan", "Pupillen", "Näthinnan", "Linsen"],
  ["Biologi", "Vilket blodkärl för blodet från hjärtat ut i kroppen?", "Artär", "Ven", "Nerv", "Sena"],
  ["Allmänbildning", "Vilket svenskt företag grundade Ingvar Kamprad?", "IKEA", "Volvo", "H&M", "Ericsson"],
  ["Allmänbildning", "Från vilket land kommer Lego?", "Danmark", "Sverige", "Tyskland", "Norge"],
];

const HARD: readonly Entry[] = [
  ["Naturvetenskap", "Vilken metall är flytande vid rumstemperatur?", "Kvicksilver", "Järn", "Koppar", "Aluminium"],
  ["Naturvetenskap", "Vilken gas finns det mest av i luften?", "Kväve", "Syre", "Koldioxid", "Väte"],
  ["Biologi", "Vad heter kroppens största artär?", "Aorta", "Lungartären", "Hålvenen", "Njurartären"],
  ["Biologi", "Vilket organ tillverkar insulin?", "Bukspottkörteln", "Levern", "Njurarna", "Mjälten"],
  ["Biologi", "Vad heter det minsta benet i människokroppen?", "Stigbygeln", "Nyckelbenet", "Bröstbenet", "Knäskålen"],
  ["Biologi", "Vilken molekyl bär cellernas arvsanlag?", "DNA", "ATP", "Hemoglobin", "Glukos"],
  ["Biologi", "Vilken del av cellen kallas cellens kraftverk?", "Mitokondrien", "Cellkärnan", "Ribosomen", "Cellmembranet"],
  ["Biologi", "Vilken blodgrupp kan ges till nästan alla som blodgivare?", "0 negativ", "AB positiv", "A positiv", "B negativ"],
  ["Naturvetenskap", "Vilket grundämne har den kemiska beteckningen Fe?", "Järn", "Fluor", "Fosfor", "Bly"],
  ["Naturvetenskap", "Vilket grundämne har den kemiska beteckningen Au?", "Guld", "Silver", "Aluminium", "Argon"],
  ["Naturvetenskap", "Vilket grundämne har den kemiska beteckningen Na?", "Natrium", "Kväve", "Neon", "Nickel"],
  ["Naturvetenskap", "Vilket grundämne finns det mest av i universum?", "Väte", "Helium", "Syre", "Kol"],
  ["Naturvetenskap", "Vilket pH-värde har rent vatten?", "7", "0", "14", "10"],
  ["Naturvetenskap", "Vad mäter man i enheten newton?", "Kraft", "Energi", "Effekt", "Tryck"],
  ["Naturvetenskap", "Vad mäter man i enheten watt?", "Effekt", "Kraft", "Spänning", "Ström"],
  ["Naturvetenskap", "Vad mäter man i enheten volt?", "Spänning", "Ström", "Resistans", "Effekt"],
  ["Naturvetenskap", "Ungefär hur snabbt rör sig ljuset?", "300 000 km/s", "300 km/s", "30 000 km/s", "3 000 000 km/s"],
  ["Naturvetenskap", "Ungefär hur lång tid tar det för solens ljus att nå jorden?", "8 minuter", "8 sekunder", "8 timmar", "8 dagar"],
  ["Naturvetenskap", "Vem beskrev gravitationen och rörelselagarna på 1600-talet?", "Isaac Newton", "Galileo Galilei", "Albert Einstein", "Nikolaus Kopernikus"],
  ["Naturvetenskap", "Vem tog fram relativitetsteorin?", "Albert Einstein", "Isaac Newton", "Niels Bohr", "Charles Darwin"],
  ["Biologi", "Vem skrev boken Om arternas uppkomst?", "Charles Darwin", "Gregor Mendel", "Carl von Linné", "Louis Pasteur"],
  ["Biologi", "Vem brukar kallas genetikens fader?", "Gregor Mendel", "Charles Darwin", "Louis Pasteur", "Carl von Linné"],
  ["Biologi", "Vem upptäckte penicillinet?", "Alexander Fleming", "Louis Pasteur", "Marie Curie", "Robert Koch"],
  ["Naturvetenskap", "Vem fick Nobelpris i både fysik och kemi?", "Marie Curie", "Albert Einstein", "Niels Bohr", "Lise Meitner"],
  ["Historia", "Vilket år började andra världskriget?", "1939", "1914", "1941", "1945"],
  ["Historia", "Vilket år tog andra världskriget slut?", "1945", "1944", "1946", "1939"],
  ["Historia", "Vilket år började första världskriget?", "1914", "1918", "1905", "1939"],
  ["Historia", "Vilket år föll Berlinmuren?", "1989", "1991", "1961", "1979"],
  ["Historia", "Vilket år byggdes Berlinmuren?", "1961", "1945", "1989", "1953"],
  ["Historia", "Vilket år nådde Columbus Amerika?", "1492", "1392", "1592", "1520"],
  ["Historia", "Vilken svensk kung dog i slaget vid Lützen 1632?", "Gustav II Adolf", "Karl XII", "Gustav Vasa", "Karl XI"],
  ["Historia", "Vilken kung valdes till Sveriges kung 1523?", "Gustav Vasa", "Gustav II Adolf", "Karl XII", "Erik XIV"],
  ["Historia", "Vilken svensk kung dog vid Fredriksten i Norge 1718?", "Karl XII", "Gustav II Adolf", "Gustav III", "Karl XIV Johan"],
  ["Historia", "Vilket år röstade kvinnor för första gången i ett svenskt riksdagsval?", "1921", "1909", "1945", "1898"],
  ["Historia", "Vilken revolution började år 1789?", "Franska revolutionen", "Ryska revolutionen", "Amerikanska revolutionen", "Industriella revolutionen"],
  ["Historia", "Vem var USA:s första president?", "George Washington", "Abraham Lincoln", "Thomas Jefferson", "John Adams"],
  ["Historia", "Vilken stad begravdes när Vesuvius fick utbrott år 79?", "Pompeji", "Rom", "Aten", "Venedig"],
  ["Historia", "Vad kallades handelsvägarna mellan Kina och Europa?", "Sidenvägen", "Bärnstensvägen", "Kryddvägen", "Pilgrimsleden"],
  ["Historia", "Vilket år fick Sverige sin första kvinnliga statsminister?", "2021", "2006", "1994", "2014"],
  ["Geografi", "Vilket är Afrikas högsta berg?", "Kilimanjaro", "Mount Kenya", "Atlasbergen", "Ruwenzori"],
  ["Geografi", "Vad heter Kanadas huvudstad?", "Ottawa", "Toronto", "Montréal", "Vancouver"],
  ["Geografi", "Vad heter Australiens huvudstad?", "Canberra", "Sydney", "Melbourne", "Perth"],
  ["Geografi", "Vad heter Brasiliens huvudstad?", "Brasília", "Rio de Janeiro", "São Paulo", "Salvador"],
  ["Geografi", "Vad heter Turkiets huvudstad?", "Ankara", "Istanbul", "Izmir", "Antalya"],
  ["Geografi", "Vad heter Schweiz huvudstad?", "Bern", "Zürich", "Genève", "Basel"],
  ["Geografi", "Vilket är världens näst största hav?", "Atlanten", "Indiska oceanen", "Norra ishavet", "Södra ishavet"],
  ["Geografi", "Vilket land i Norden har flest invånare?", "Sverige", "Danmark", "Finland", "Norge"],
  ["Geografi", "Vilken är Sveriges näst största stad?", "Göteborg", "Malmö", "Uppsala", "Västerås"],
  ["Geografi", "Vad heter linjen som delar jorden i ett norra och ett södra halvklot?", "Ekvatorn", "Nollmeridianen", "Kräftans vändkrets", "Norra polcirkeln"],
  ["Geografi", "Vad heter platsen i London som nollmeridianen går genom?", "Greenwich", "Westminster", "Camden", "Soho"],
  ["Geografi", "Norr om vilken linje kan man se midnattssol minst en dag om året?", "Norra polcirkeln", "Ekvatorn", "Kräftans vändkrets", "Stenbockens vändkrets"],
  ["Geografi", "Vilken är världens största varma öken?", "Sahara", "Gobi", "Kalahari", "Atacama"],
  ["Matematik", "Hur många sidoytor har en dodekaeder?", "12", "8", "10", "20"],
  ["Matematik", "Vad är kvadratroten ur 144?", "12", "14", "11", "72"],
  ["Matematik", "Vad är 2 upphöjt till 10?", "1 024", "1 000", "512", "2 048"],
  ["Matematik", "Hur stor är vinkelsumman i en triangel?", "180°", "90°", "270°", "360°"],
  ["Matematik", "Vilket värde har talet pi ungefär?", "3,14", "2,72", "1,62", "3,41"],
  ["Matematik", "Vad kallas en vinkel som är större än 90 men mindre än 180 grader?", "Trubbig", "Spetsig", "Rät", "Rak"],
  ["Matematik", "Vad kallas den längsta sidan i en rätvinklig triangel?", "Hypotenusa", "Katet", "Bas", "Diagonal"],
  ["Matematik", "Hur många nollor har en miljard?", "9", "6", "12", "10"],
  ["Matematik", "Hur mycket är 15 procent av 200?", "30", "15", "20", "35"],
  ["Matematik", "Vilket tal är både jämnt och ett primtal?", "2", "4", "1", "0"],
  ["Allmänbildning", "Vem skrev pjäsen Hamlet?", "William Shakespeare", "Charles Dickens", "Oscar Wilde", "August Strindberg"],
  ["Allmänbildning", "Vem skrev romanen Röda rummet?", "August Strindberg", "Selma Lagerlöf", "Hjalmar Söderberg", "Vilhelm Moberg"],
  ["Allmänbildning", "Vem skrev Utvandrarna?", "Vilhelm Moberg", "Selma Lagerlöf", "Astrid Lindgren", "August Strindberg"],
  ["Allmänbildning", "Vem komponerade Månskenssonaten?", "Ludwig van Beethoven", "Wolfgang Amadeus Mozart", "Johann Sebastian Bach", "Frédéric Chopin"],
  ["Allmänbildning", "Vem målade Stjärnenatten?", "Vincent van Gogh", "Claude Monet", "Pablo Picasso", "Edvard Munch"],
  ["Allmänbildning", "Vem målade Skriet?", "Edvard Munch", "Vincent van Gogh", "Carl Larsson", "Pablo Picasso"],
  ["Allmänbildning", "I vilken stad ligger konstmuseet Louvren?", "Paris", "London", "Rom", "Madrid"],
  ["Historia", "Vilket år delades Nobelpriset ut för första gången?", "1901", "1896", "1910", "1888"],
  ["Allmänbildning", "I vilken stad delas Nobels fredspris ut?", "Oslo", "Stockholm", "Genève", "Köpenhamn"],
  ["Allmänbildning", "Vad heter FN:s organisation för barns rättigheter?", "Unicef", "Unesco", "WHO", "Röda korset"],
  ["Naturvetenskap", "Vad heter vetenskapen om väder?", "Meteorologi", "Geologi", "Astronomi", "Ekologi"],
  ["Naturvetenskap", "Vad heter läran om jordens berggrund och mineral?", "Geologi", "Meteorologi", "Biologi", "Astronomi"],
  ["Naturvetenskap", "Vad heter vetenskapen om stjärnor och planeter?", "Astronomi", "Astrologi", "Geografi", "Biologi"],
  ["Biologi", "Vad kallas djur som saknar ryggrad?", "Ryggradslösa djur", "Däggdjur", "Kräldjur", "Ryggradsdjur"],
  ["Biologi", "Vilket organ tillverkar galla?", "Levern", "Gallblåsan", "Njurarna", "Mjälten"],
  ["Biologi", "Hur många kromosomer har en människa normalt?", "46", "23", "44", "48"],
  ["Biologi", "Vad kallas det när en cell delar sig till två likadana celler?", "Mitos", "Meios", "Osmos", "Fotosyntes"],
  ["Biologi", "Vad kallas det när vatten passerar genom ett halvgenomsläppligt membran?", "Osmos", "Mitos", "Kondensation", "Fotosyntes"],
  ["Naturvetenskap", "Vilken planet snurrar nästan liggande på sidan?", "Uranus", "Neptunus", "Saturnus", "Venus"],
  ["Naturvetenskap", "Vilken planet är varmast i vårt solsystem?", "Venus", "Merkurius", "Mars", "Jupiter"],
  ["Naturvetenskap", "Vad heter den närmaste stora galaxen till Vintergatan?", "Andromedagalaxen", "Stora magellanska molnet", "Sombrerogalaxen", "Malströmsgalaxen"],
  ["Naturvetenskap", "Vilken partikel i atomen har negativ laddning?", "Elektronen", "Protonen", "Neutronen", "Kärnan"],
  ["Naturvetenskap", "Vad kallas temperaturen där alla molekyler står så stilla som möjligt?", "Absoluta nollpunkten", "Fryspunkten", "Kokpunkten", "Daggpunkten"],
  ["Biologi", "Vad heter det röda ämnet i blodet som transporterar syre?", "Hemoglobin", "Insulin", "Adrenalin", "Kolesterol"],
  ["Historia", "Vilken svensk kung kallas för teaterkungen och mördades på en maskeradbal?", "Gustav III", "Karl XII", "Gustav Vasa", "Oscar II"],
];

const BANK: Record<Level, readonly Entry[]> = { 1: EASY, 2: MEDIUM, 3: HARD };

/** How many questions each level has (for tests and the picker). */
export const quizSize = (level: Level) => BANK[level].length;

/** All questions of a level as entries: topic, prompt, right answer, wrong answers. */
export const quizEntries = (level: Level) => BANK[level];

// Questions already asked, per level, so none comes back until the rest have been asked.
const seenKey = (level: Level) => `gamerun.quiz.seen.${level}`;
const seenMemory = new Map<Level, string[]>();

function readSeen(level: Level): string[] {
  const known = seenMemory.get(level);
  if (known) return known;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(seenKey(level)) ?? "[]");
    return Array.isArray(value) ? value.filter((prompt): prompt is string => typeof prompt === "string") : [];
  } catch {
    return [];
  }
}

function writeSeen(level: Level, seen: string[]) {
  seenMemory.set(level, seen);
  try {
    localStorage.setItem(seenKey(level), JSON.stringify(seen));
  } catch {
    // Remembered for this app run only.
  }
}

/**
 * A round of `size` quiz questions on a level, with four answers each, taken from the questions not
 * asked yet. When fewer are left, the library starts over (leaving out the round just played).
 */
export function createQuizRound(level: Level, size: number, rng: Rng = Math.random): TaskQuestion[] {
  const entries = BANK[level];
  let seen = readSeen(level).filter((prompt) => entries.some((entry) => entry[1] === prompt));
  let fresh = entries.filter((entry) => !seen.includes(entry[1]));
  if (fresh.length < size) {
    const recent = seen.slice(-size);
    seen = [];
    fresh = entries.filter((entry) => !recent.includes(entry[1]));
  }
  const picked = shuffle(rng, fresh).slice(0, size);
  writeSeen(level, [...seen, ...picked.map((entry) => entry[1])]);
  return picked.map(([, prompt, correct, ...wrong]) => choice(rng, prompt, correct, wrong));
}
