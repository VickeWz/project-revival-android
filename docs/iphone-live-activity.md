# Passet på låsskärmen (iPhone)

När barnet startar ett pass visas det på låsskärmen och i Dynamic Island som en Live Activity:

- tiden som går,
- minuterna passet har gett hittills,
- steg och sträcka,
- skärmtiden nu och ungefär hur mycket det blir efter passet,
- knappen **Avsluta pass**.

**Avsluta pass** öppnar GameRun (efter Face ID eller kod), som avslutar och sparar passet som vanligt. Därefter visar låsskärmen resultatet i 15 minuter. Ett pass som aldrig sparas, till exempel när appen stängs, tas bort direkt.

Telefonen räknar minuterna själv från sina egna steg och GPS:en, med barnets formel. Därför hänger låsskärmen med också när GameRun ligger i bakgrunden. Det slutliga antalet minuter räknas fortfarande av databasen när passet sparas.

Koden finns i GameRunMotion-pluginen:

- `ios/Sources/GameRunMotionPlugin/PassLiveActivity.swift`: startar, uppdaterar och avslutar.
- `ios/Sources/GameRunMotionPlugin/GameRunPassAttributes.swift`: vad som visas. Delas med tillägget.
- `ios/LiveActivity/GameRunPassWidget.swift`: hur det ser ut.

Det kräver iOS 16.2 eller senare och ett Widget-tillägg i Xcode. Utan tillägget fungerar passet som förut, bara utan låsskärmen. Koden är **inte verifierad på iPhone** här, eftersom den inte går att bygga utan Xcode.

## 1. Kör skriptet

```sh
npm run ios
```

Det sätter `NSSupportsLiveActivities` = YES och länken `gamerun://` i appens Info. Länken behövs för **Avsluta pass**.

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

**Om ingenting visas:**

- Kontrollera **Inställningar → GameRun → Live Activities** och **Inställningar → Face ID och kod → Live Activities** (tillåtet när telefonen är låst).
- Kontrollera att tillägget finns i Embed Foundation Extensions och heter exakt `GameRunPassWidget`.
- Ta bort appen från telefonen och kör igen.
