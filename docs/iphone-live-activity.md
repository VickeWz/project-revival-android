# Pass och skärmtid på låsskärmen (iPhone)

GameRun visar två Live Activities. Båda ritas av samma tillägg, så stegen nedan görs en gång:

- **Skärmtid:** när barnet har låst upp appar med sin skärmtid.
  - Visar tiden som är kvar (räknar ner av sig själv), när apparna låses, en stapel som töms, saldot och knappen **Avsluta och lås**.
  - Ljust eller mörkt efter telefonens läge.
  - När GameRun lämnas avslutar appen aktiviteten med borttagning vid sluttiden. Den ligger alltså kvar på låsskärmen till dess och försvinner av sig själv, också om GameRun stängs.
  - **Avsluta och lås** öppnar GameRun, som låser apparna och lägger tillbaka minuterna som var kvar.
  - Avslutas skärmtiden i appen försvinner aktiviteten direkt.
  - Begränsning: när GameRun ligger i bakgrunden visas skärmtiden bara på låsskärmen, inte i Dynamic Island. Annars skulle den bli kvar efter sluttiden om GameRun inte körs. Apple låter bara en server ta bort en aktiv Live Activity när appen inte körs.
- **Pass:** se nedan. Ett pass avslutas bara med **Avsluta pass**. Det fortsätter om barnet går till en annan skärm eller stänger GameRun, och GameRun fortsätter det när appen öppnas igen. Medan GameRun är tvångsstängd mäter iPhone ingen sträcka, eftersom Apple inte startar om appen för det.


När barnet startar ett pass visas det på låsskärmen och i Dynamic Island som en Live Activity:

- tiden som går,
- minuterna passet har gett hittills,
- steg och sträcka,
- skärmtiden nu och ungefär hur mycket det blir efter passet,
- knappen **Avsluta pass**.

**Avsluta pass** öppnar GameRun (efter Face ID eller kod), som avslutar och sparar passet som vanligt. Därefter visar låsskärmen resultatet i 15 minuter. Stängs GameRun under passet ligger passet kvar på låsskärmen med tiden som räknas, eftersom bara **Avsluta pass** avslutar det. När appen har varit stängd i 10 minuter står det att barnet ska öppna GameRun för att räkna med de senaste stegen. iPhone mäter inte medan appen är tvångsstängd. När GameRun öppnas tar appen över samma aktivitet. Ett pass som inte längre pågår tas bort när appen startar.

Telefonen räknar minuterna själv från sina egna steg och GPS:en, med barnets formel. Därför hänger låsskärmen med också när GameRun ligger i bakgrunden. Det slutliga antalet minuter räknas fortfarande av databasen när passet sparas.

Koden finns i GameRunMotion-pluginen:

- `ios/Sources/GameRunMotionPlugin/PassLiveActivity.swift`: startar, uppdaterar och avslutar.
- `ios/Sources/GameRunMotionPlugin/GameRunPassAttributes.swift`: vad som visas. Delas med tillägget.
- `ios/LiveActivity/GameRunPassWidget.swift`: hur båda ser ut, i ljust och mörkt läge.

Det kräver iOS 16.2 eller senare och ett Widget-tillägg i Xcode. Utan tillägget fungerar passet som förut, bara utan låsskärmen. Koden är **inte verifierad på iPhone** här, eftersom den inte går att bygga utan Xcode.

## 1. Kör skriptet

```sh
npm run ios
```

Det sätter `NSSupportsLiveActivities` = YES och länken `gamerun://` i appens Info. Länken behövs för **Avsluta pass** och **Avsluta och lås**.

## 2. Lägg till tillägget i Xcode

1. **File → New → Target → Widget Extension**. Namnge det **GameRunPassWidget**.
   - Bocka i **Include Live Activity**.
   - Bocka ur **Include Configuration App Intent**.
   - Använd samma team.
   - Svara **Activate** om Xcode frågar om schemat.
2. Sätt **Minimum Deployments** på GameRunPassWidget-targeten till **iOS 16.2**.
3. Ta bort de Swift-filer Xcode skapade i mappen GameRunPassWidget (Bundle, LiveActivity, Widget). Välj **Move to Trash**.
4. Lägg till de här två befintliga filerna via **Add Files to…**, utan att göra nya kopior:
   - `plugins/gamerun-motion/ios/LiveActivity/GameRunPassWidget.swift`
   - `plugins/gamerun-motion/ios/Sources/GameRunMotionPlugin/GameRunPassAttributes.swift`

   Markera **bara GameRunPassWidget** som target membership. Pluginpaketet kompilerar redan den andra filen för appen.
5. I tilläggets Info ska `NSExtension → NSExtensionPointIdentifier` vara `com.apple.widgetkit-extension`. Xcode sätter det. `plugins/gamerun-motion/ios/LiveActivity/Info.plist` visar nyckeln.
6. Kontrollera att **App → Build Phases → Embed Foundation Extensions** innehåller `GameRunPassWidget.appex`. Appen letar efter exakt det namnet.
7. Välj iPhone och kör **Product → Clean Build Folder**, därefter **Run**.

## 3. Testa

1. Starta ett pass och lås telefonen. Passet ska synas på låsskärmen med tiden som går.
2. Gå en bit. Steg, sträcka och minuter ska uppdateras inom några sekunder.
3. Tryck på **Avsluta pass**. Lås upp, så öppnas GameRun och passet sparas. Låsskärmen visar resultatet.
4. Lås upp appar med skärmtid på Hem och lås telefonen. Tiden som är kvar ska räkna ner på låsskärmen.
5. Tryck på **Avsluta och lås**. GameRun öppnas, apparna låses och minuterna som var kvar kommer tillbaka. Låt en annan upplåsning gå ut i stället: den ska försvinna från låsskärmen vid sluttiden.

**Om ingenting visas:**

- Kontrollera **Inställningar → GameRun → Live Activities** och **Inställningar → Face ID och kod → Live Activities** (tillåtet när telefonen är låst).
- Kontrollera att tillägget finns i Embed Foundation Extensions och heter exakt `GameRunPassWidget`.
- Ta bort appen från telefonen och kör igen.
