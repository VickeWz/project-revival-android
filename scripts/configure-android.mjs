// Settings the generated Android project needs after `npx cap add android` / `cap sync android`.
// Safe to run again: it only adds what is missing. Run through `npm run android`.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const variables = resolve('android/variables.gradle');
const manifest = resolve('android/app/src/main/AndroidManifest.xml');
if (!existsSync(variables) || !existsSync(manifest)) {
  throw new Error('Android-projektet saknas. Kör först: npx cap add android');
}

// The app id (Google Play's package name) is `appId` in capacitor.config.ts. `cap sync` copies it into
// the app's assets but never renames an Android project made with an older id, so this moves the
// project over: applicationId and namespace in app/build.gradle, package_name and custom_url_scheme in
// strings.xml, and MainActivity's package and folder. Old build output is removed when it changes.
const config = readFileSync(resolve('capacitor.config.ts'), 'utf8');
const appId = config.match(/appId:\s*["']([^"']+)["']/)?.[1];
if (!appId || !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(appId)) {
  throw new Error('Hittar inget giltigt appId i capacitor.config.ts.');
}
const appGradle = resolve('android/app/build.gradle');
if (existsSync(appGradle)) {
  const source = readFileSync(appGradle, 'utf8');
  const previous = source.match(/namespace\s*=?\s*["']([^"']+)["']/)?.[1] ?? source.match(/applicationId\s+["']([^"']+)["']/)?.[1];
  const moved = source
    .replace(/(namespace\s*=?\s*)["'][^"']+["']/, `$1"${appId}"`)
    .replace(/(applicationId\s+)["'][^"']+["']/, `$1"${appId}"`);
  let changed = moved !== source;
  if (changed) writeFileSync(appGradle, moved);

  const strings = resolve('android/app/src/main/res/values/strings.xml');
  if (existsSync(strings)) {
    const text = readFileSync(strings, 'utf8');
    const next = text
      .replace(/(<string name="package_name">)[^<]*(<\/string>)/, `$1${appId}$2`)
      .replace(/(<string name="custom_url_scheme">)[^<]*(<\/string>)/, `$1${appId}$2`);
    if (next !== text) { writeFileSync(strings, next); changed = true; }
  }

  // MainActivity follows the namespace (the manifest names it ".MainActivity").
  const javaRoot = resolve('android/app/src/main/java');
  const findActivity = (dir) => {
    if (!existsSync(dir)) return null;
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) { const found = findActivity(path); if (found) return found; }
      else if (/^MainActivity\.(java|kt)$/.test(name)) return path;
    }
    return null;
  };
  const activity = findActivity(javaRoot);
  if (activity) {
    const code = readFileSync(activity, 'utf8');
    const target = join(javaRoot, ...appId.split('.'), activity.split(/[\\/]/).pop());
    const renamed = code.replace(/^package\s+[\w.]+(;?)/m, `package ${appId}$1`);
    if (renamed !== code || resolve(target) !== resolve(activity)) {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, renamed);
      if (resolve(target) !== resolve(activity)) {
        rmSync(activity);
        // Remove the old package folders once they are empty.
        for (let dir = dirname(activity); dir.startsWith(javaRoot) && dir !== javaRoot; dir = dirname(dir)) {
          if (readdirSync(dir).length) break;
          rmdirSync(dir);
        }
      }
      changed = true;
    }
  }
  const manifestText = readFileSync(manifest, 'utf8');
  if (previous && previous !== appId && manifestText.includes(`${previous}.MainActivity`)) {
    writeFileSync(manifest, manifestText.replaceAll(`${previous}.MainActivity`, `${appId}.MainActivity`));
    changed = true;
  }

  if (changed) {
    for (const build of ['android/app/build', 'android/build', 'android/.gradle']) rmSync(resolve(build), { recursive: true, force: true });
    console.log(`Android-projektet har nu app-id ${appId}${previous && previous !== appId ? ` (förut ${previous})` : ''}. Gamla byggfiler är borttagna.`);
  }
  const services = resolve('android/app/google-services.json');
  if (existsSync(services) && !readFileSync(services, 'utf8').includes(`"package_name": "${appId}"`)) {
    console.warn(`google-services.json gäller ett annat paketnamn. Hämta en ny för ${appId} från Firebase.`);
  }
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
