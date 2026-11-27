// Settings the generated Android project needs after `npx cap add android` / `cap sync android`.
// Safe to run again: it only adds what is missing. Run through `npm run android`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const variables = resolve('android/variables.gradle');
const manifest = resolve('android/app/src/main/AndroidManifest.xml');
if (!existsSync(variables) || !existsSync(manifest)) {
  throw new Error('Android-projektet saknas. Kör först: npx cap add android');
}

// Health Connect needs Android 8.0 (API 26); Capacitor's template starts at 24.
const gradle = readFileSync(variables, 'utf8');
const raised = gradle.replace(/minSdkVersion\s*=\s*(\d+)/, (line, version) => (Number(version) < 26 ? 'minSdkVersion = 26' : line));
if (raised !== gradle) {
  writeFileSync(variables, raised);
  console.log('variables.gradle: minSdkVersion = 26 (Health Connect).');
}

// The health plugin declares read and write access to every data type. GameRun only reads
// steps and distance, so the rest is removed from the app (Google Play reviews each one).
const KEEP = new Set(['READ_STEPS', 'READ_DISTANCE']);
const pluginManifest = resolve('node_modules/@capgo/capacitor-health/android/src/main/AndroidManifest.xml');
const declared = existsSync(pluginManifest)
  ? [...new Set([...readFileSync(pluginManifest, 'utf8').matchAll(/android\.permission\.health\.([A-Z0-9_]+)/g)].map((m) => m[1]))]
  : [];
let xml = readFileSync(manifest, 'utf8');
const before = xml;
if (!xml.includes('xmlns:tools=')) {
  xml = xml.replace('<manifest xmlns:android="http://schemas.android.com/apk/res/android"', '<manifest xmlns:android="http://schemas.android.com/apk/res/android"\n    xmlns:tools="http://schemas.android.com/tools"');
}
const removals = declared
  .filter((name) => !KEEP.has(name) && !xml.includes(`android.permission.health.${name}"`))
  .map((name) => `    <uses-permission android:name="android.permission.health.${name}" tools:node="remove" />`);
if (removals.length) {
  xml = xml.replace('</manifest>', `\n    <!-- GameRun reads only steps and distance from Health Connect. -->\n${removals.join('\n')}\n</manifest>`);
}
if (xml !== before) {
  writeFileSync(manifest, xml);
  console.log(`AndroidManifest.xml: ${removals.length} hälsobehörigheter som GameRun inte använder är borttagna.`);
}

// The app is always dark. Capacitor's theme follows the phone (DayNight), so with the phone in light
// mode the window behind the status and navigation bars is white. Capacitor shows that window there
// when it pads the app away from the bars (WebView older than 140), and the bars' icons are light.
const styles = resolve('android/app/src/main/res/values/styles.xml');
if (existsSync(styles)) {
  let theme = readFileSync(styles, 'utf8');
  const original = theme;
  theme = theme.replace('<style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">', '<style name="AppTheme.NoActionBar" parent="Theme.AppCompat.NoActionBar">');
  if (!theme.includes('xmlns:tools=')) theme = theme.replace('<resources>', '<resources xmlns:tools="http://schemas.android.com/tools">');
  if (!theme.includes('android:windowBackground')) {
    theme = theme.replace(
      /(<style name="AppTheme\.NoActionBar"[^>]*>[\s\S]*?)(\s*<\/style>)/,
      '$1\n        <!-- GameRun: same near-black as the app, never white behind the system bars. -->' +
        '\n        <item name="android:windowBackground">#FF05070C</item>' +
        '\n        <item name="android:enforceNavigationBarContrast" tools:targetApi="q">false</item>$2',
    );
  }
  if (theme !== original) {
    writeFileSync(styles, theme);
    console.log('styles.xml: mörkt tema och mörk bakgrund bakom status- och navigeringsfältet.');
  }
}

console.log('Android är klart att bygga. Öppna projektet med: npx cap open android');
console.log('Skärmtidslåset och Health Connect slås på i appen. Se docs/android.md.');
