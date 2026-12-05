# Appikon och startskärm

GameRuns logga (ringen med pilen) finns som vektor i `src/components/GameRunLogo.tsx` och
`public/favicon.svg`. Bilderna nedan är ritade från samma former.

## Webben (finns redan i `public/`)

- `favicon.svg`, `favicon.ico` (16, 32 och 48 px)
- `apple-touch-icon.png` (180 px, utan rundade hörn: iPhone rundar själv)
- `pwa-192x192.png`, `pwa-512x512.png` (rundade) och `pwa-maskable-512x512.png` (utan hörn, för Android)
- `splash-*.png`: startbilder när appen läggs på hemskärmen från Safari

## Telefonapparna (Android och iPhone)

Mappen `android/` och `ios/` skapas på er egen dator och finns inte i repot, så appikonen och
startskärmen genereras där från bilderna i `assets/`:

- `assets/icon-only.png` (1024 px, hela ikonen)
- `assets/icon-foreground.png` och `assets/icon-background.png` (Androids adaptiva ikon)
- `assets/splash.png` och `assets/splash-dark.png` (2732 px)

Kör en gång efter `npx cap add android` / `npx cap add ios` (och igen om loggan ändras):

```
npx @capacitor/assets generate --iconBackgroundColor "#0a0a1c" --iconBackgroundColorDark "#0a0a1c" --splashBackgroundColor "#0a0a1c" --splashBackgroundColorDark "#0a0a1c"
```

Bygg sedan appen som vanligt (`npm run android`, eller i Xcode).
