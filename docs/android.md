# GameRun på Android

Android-appen använder samma kod, konto och databas som iPhone-appen. En förälder med iPhone kan alltså styra ett barn med Android, och tvärtom. Det som skiljer sig är tre saker:

| Del | iPhone | Android |
|---|---|---|
| Låset | Apples Skärmtid (Family Controls) | GameRuns tillgänglighetstjänst "GameRun skärmtidslås" |
| Appgränser | DeviceActivity | Androids användningsstatistik (Användningsåtkomst) |
| Steg | Hälsa | Health Connect, och telefonens stegräknare under pass |

Du kan bygga Android-appen på Windows eller Mac. Du behöver ingen Mac.

---

## Del 1: Installera verktygen (en gång)

1. **Node.js 22 eller senare** från nodejs.org (välj LTS). Capacitor 8 fungerar inte med Node 18. Kontrollera med `node --version`.
2. **Android Studio** från developer.android.com/studio. Klicka igenom installationen med standardvalen. Den installerar Android SDK och Java.
3. **En Android-telefon med Android 8 eller senare.** Android 14 och senare har Health Connect inbyggt. På äldre telefoner installerar du appen Health Connect från Play Butik.
4. Slå på **Utvecklaralternativ** på telefonen: Inställningar → Om telefonen → tryck sju gånger på **Build-nummer**. Slå sedan på **USB-felsökning** under Inställningar → System → Utvecklaralternativ.

---

## Del 2: Bygg och kör

Öppna en terminal i projektmappen.

Första gången:

```
npm install
npx cap add android
npm run android
npx cap open android
```

Android Studio öppnas. Vänta tills raden längst ner säger att Gradle är klar, första gången kan det ta några minuter. Anslut telefonen med USB, godkänn "Tillåt USB-felsökning" på telefonen, välj telefonen högst upp och tryck på ▶ (Run).

Efter varje ändring i koden:

```
npm run android
```

Tryck sedan ▶ igen i Android Studio.

`npm run android` bygger appen, kopierar den till Android-projektet och ställer in det som behövs: app-id, lägsta Android-version 8 för Health Connect, och bara steg och distans som hälsobehörigheter. Appikonen och startskärmen med GameRuns logga skapas en gång med `npx @capacitor/assets generate` (se `docs/app-icon.md`).

Lägg upp Android-projektet på GitHub när det fungerar, så att alla bygger samma sak:

```
git add android
git commit -m "Lägg till Android-projektet"
git push
```

---

## Del 3: Slå på låset på barnets telefon

Gör det här tillsammans med en förälder. Logga in som barnet och gå till **Hem**.

1. Tryck **Slå på skärmtidslåset**. Läs rutan och tryck **Öppna Inställningar**. Gå till **Tillgänglighet**, ibland under **Installerade appar** eller **Hämtade appar**. Välj **GameRun skärmtidslås** och slå på det. Godkänn rutan om full kontroll. Gå tillbaka till GameRun.
2. Tryck **Slå på användningsåtkomst** och slå på GameRun i listan. Gå tillbaka till GameRun.
3. Tryck på **Ändra appar och lås** och ange förälderns kod. Välj låsläge och vilka appar som alltid ska vara tillåtna.
4. För steg: gå till **Inställningar** i GameRun och slå på **Health Connect**. Tillåt steg och distans.

Om knappen för GameRun skärmtidslås är grå eller säger **Begränsad inställning**: öppna Inställningar → Appar → GameRun → menyn ⋮ uppe till höger → **Tillåt begränsade inställningar**. Försök sedan igen. Android 13 och senare gör så för appar som inte kommer från Play Butik.

---

## Så fungerar låset på Android

- När en låst app öppnas kommer GameRun fram i stället, och en kort text säger varför. Där kan barnet låsa upp med intjänad tid.
- **Alltid öppet:** GameRun, hemskärmen, telefonsamtal och nödsamtal, tangentbordet och systemets behörighetsrutor.
- **Hela telefonen** (standard): allt annat är låst utanför upplåst tid, utom apparna under **Alltid tillåtna appar**.
- **Valda appar:** bara apparna under **Appar som spärras** är låsta.
- **Skärmfri tid** låser allt utom alltid tillåtna appar, även mitt i en upplåst stund.
- **Appgränser** räknar all användning sedan midnatt i de appar som gränsen gäller. När tiden är slut är apparna låsta resten av dagen, även när telefonen är upplåst.
- **Inställningar och avinstallation är alltid låsta**, så att barnet inte kan stänga av låset. En förälder öppnar dem under **Ändra appar och lås → Telefonens inställningar**, med sin kod. Det fungerar till GameRun öppnas igen, eller högst 10 minuter. Snabbinställningarna (wifi, Bluetooth, ljud) i listen uppifrån fungerar alltid.
- Appvalen sparas bara på telefonen. Android visar en lista över installerade appar. Det finns inga kategorier eller webbplatser som på iPhone.
- Låstjänsten läser bara vilken app som är öppen, aldrig vad som står på skärmen.

### Skillnader mot iPhone att känna till

- På iPhone skyddar Apples Familjedelning låset. På Android kan den som har full tillgång till telefonen ändå ta bort låset, till exempel genom att starta i felsäkert läge eller återställa telefonen. Det går inte att hindra utan att telefonen hanteras av en organisation (Device Owner).
- Vissa telefoner (till exempel Xiaomi, Huawei, OnePlus och ibland Samsung) stänger av tjänster för att spara batteri. Om låset slutar fungera: Inställningar → Appar → GameRun → Batteri → **Ingen begränsning** eller **Obegränsad**.
- Steg från Health Connect kräver att något skriver steg dit: telefonens egen stegräkning (finns på nyare telefoner), Google Fit, Samsung Health eller Fitbit. Under ett pass visar GameRun telefonens stegräknare direkt, men tiden räknas från Health Connect när passet avslutas, precis som med Hälsa på iPhone.
- Under ett pass mäter GameRun sträckan med GPS, så att steg på stället inte ger tid. Första passet frågar efter plats: välj **Exakt** och **Medan appen används**. Medan passet pågår visas en avisering ”Pass pågår”, också på låsskärmen. Den visar tiden, minuterna passet har gett, steg, sträcka och skärmtiden, och har knappen **Avsluta pass**, som öppnar GameRun och sparar passet. Telefonen räknar minuterna själv, så aviseringen hänger med också när GameRun ligger i bakgrunden. På Android 16 visas den som en ”Live-uppdatering” överst på låsskärmen. Aviseringen gör också att GPS:en fortsätter med skärmen avstängd. Efter passet visar den resultatet i 15 minuter. Passet avslutas bara med **Avsluta pass**: det fortsätter om barnet går till en annan skärm, sveper bort GameRun eller startar om telefonen. Efter en omstart fortsätter GPS:en när GameRun öppnas igen. Bara sträckan sparas, inte var barnet har varit. När barnet låser upp appar med sin skärmtid visas skärmtiden på samma sätt:
- tiden som är kvar räknar ner, och en stapel visar hur mycket som har gått,
- när apparna låses och saldot,
- **Avsluta och lås**, som låser apparna direkt utan att telefonen eller GameRun behöver öppnas. Minuterna som var kvar läggs tillbaka i saldot.

På Android 16 är den en Live-uppdatering med tiden som är kvar i statusfältet. Skärmtiden räknas med telefonens egen klocka sedan start, så den går inte att förlänga genom att ändra datum eller tid, och den fortsätter efter en omstart med rätt tid kvar. Den försvinner av sig själv när tiden är slut, också om GameRun är stängd. Syns den inte på låsskärmen: tillåt aviseringar för GameRun och kontrollera att låsskärmen visar aviseringar (**Inställningar → Aviseringar → Aviseringar på låsskärmen**).

---

## Felsökning

| Felet | Så åtgärdar du det |
|---|---|
| "The Capacitor CLI requires NodeJS >=22" | Installera Node 22 (Del 1) och öppna en ny terminal. |
| `npm install`: "Cannot read properties of null (reading 'edgesOut')" | Ett fel i npm. Filen `.npmrc` i repot undviker det, så kör `git pull` och sedan `npm install` igen. |
| `npx cap add android` säger att android redan finns | Hoppa över det steget och kör `npm run android`. |
| Gradle: "minSdkVersion 24 cannot be smaller than 26" | Kör `npm run android` igen. Skriptet höjer versionen till 26. |
| Hem visar fortfarande "Slå på skärmtidslåset" | Kontrollera att GameRun skärmtidslås är **På** under Tillgänglighet. Stäng av och slå på igen om telefonen har startats om. |
| Appgränserna låser aldrig | Kontrollera att GameRun är påslagen under Användningsåtkomst. |
| Inga steg | Öppna Health Connect → Appbehörigheter → GameRun och tillåt Steg. Kontrollera att någon app skickar steg till Health Connect. |
| Telefonen syns inte i Android Studio | Byt USB-kabel, godkänn USB-felsökning på telefonen och välj Filöverföring i USB-läget. |
| Vita fält upptill och nedtill i appen | Kör `npm run android` igen. Skriptet gör appens tema mörkt, så fälten blir mörka även när telefonen har ljust läge. |

---

## App-id (paketnamn)

Appens id är `com.gamerun`, samma paketnamn som GameRun har i Google Play Console. Det står som `appId` i `capacitor.config.ts`. `npx cap sync` byter inte id i ett Android-projekt som redan finns, så `npm run android` (`scripts/configure-android.mjs`) gör det. Skriptet sätter `applicationId` och `namespace` i `android/app/build.gradle` och `package_name` och `custom_url_scheme` i `strings.xml`. Det flyttar också `MainActivity` till mappen och paketet för det nya id:t, och tar bort gamla byggfiler när något ändras.

Appen hette förut `com.axel.gamerun`. För Android är det en annan app, så tänk på det här när den nya versionen installeras:

- **Avinstallera den gamla appen** på telefonen. Annars ligger båda kvar.
- **Logga in igen och ge behörigheterna igen:** tillgänglighetstjänsten "GameRun skärmtidslås", Användningsåtkomst, Health Connect, notiser och plats. Behörigheterna hör till paketnamnet.
- **Om barnet loggas ut med "kontot hör till en annan telefon"** trycker föräldern på **Flytta** under barnets telefon. Androids enhets-id följer appens signeringsnyckel, så det kan bli nytt om nyckeln är en annan än förut.

## Inför Google Play

- **Tillgänglighet:** Google kräver en deklaration i Play Console för appar som använder tillgänglighetstjänsten utan att vara ett hjälpmedel, plus en tydlig förklaring i appen. Rutan före Inställningar är den förklaringen. Tjänsten är markerad som `isAccessibilityTool="false"`.
- **Health Connect:** Google granskar appar som läser hälsodata. Integritetssidan `public/privacypolicy.html` visas när någon trycker på integritetspolicyn i Health Connect. Gå igenom texten innan appen släpps.
- **Användningsåtkomst** (`PACKAGE_USAGE_STATS`) ges av användaren i Inställningar och behöver ingen ansökan.
- **Plats under pass:** appen använder exakt plats och en förgrundstjänst av typen plats (`FOREGROUND_SERVICE_LOCATION`) bara medan ett pass som barnet startat pågår. Play Console kräver en deklaration av förgrundstjänsten (träning som användaren startar) och att platsanvändningen beskrivs i integritetspolicyn. Ingen platsåtkomst i bakgrunden begärs.
