import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const plist = resolve('ios/App/App/Info.plist');
if (process.platform !== 'darwin' || !existsSync(plist)) {
  throw new Error('Run this on your Mac after adding the iOS project (npx cap add ios).');
}
const descriptions = {
  NSMotionUsageDescription: 'GameRun använder rörelsedata för att räkna steg och uppskatta distansen under aktivitetspass.',
  NSHealthShareUsageDescription: 'GameRun läser steg och gångdistans från Hälsa för att beräkna intjänad skärmtid.',
  NSLocationWhenInUseUsageDescription: 'GameRun mäter sträckan med GPS under ett pass, så att steg på stället inte ger skärmtid. Bara sträckan sparas, inte var du har varit.',
};
for (const [key, value] of Object.entries(descriptions)) {
  // Preserve descriptions already customized in Xcode.
  let existing = '';
  try { existing = execFileSync('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plist], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim(); } catch {}
  if (existing) continue;
  try { execFileSync('/usr/libexec/PlistBuddy', ['-c', `Delete :${key}`, plist], { stdio: 'pipe' }); } catch {}
  execFileSync('/usr/libexec/PlistBuddy', ['-c', `Add :${key} string ${value}`, plist]);
}
// A pass keeps measuring its GPS distance with the screen off ("location" background mode).
let modes = '';
try { modes = execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print :UIBackgroundModes', plist], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }); } catch {}
if (!modes) execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Add :UIBackgroundModes array', plist]);
if (!/^\s*location\s*$/m.test(modes)) execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Add :UIBackgroundModes:0 string location', plist]);
// The running pass on the lock screen (Live Activity) and its "Avsluta pass" link, gamerun://pass/avsluta.
const plistGet = (key) => { try { return execFileSync('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plist], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim(); } catch { return ''; } };
if (plistGet('NSSupportsLiveActivities') !== 'true') {
  try { execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Delete :NSSupportsLiveActivities', plist], { stdio: 'pipe' }); } catch {}
  execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Add :NSSupportsLiveActivities bool true', plist]);
}
if (!/^\s*gamerun\s*$/m.test(plistGet('CFBundleURLTypes'))) {
  if (!plistGet('CFBundleURLTypes')) execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Add :CFBundleURLTypes array', plist]);
  const index = (plistGet('CFBundleURLTypes').match(/^\s{4}Dict \{/gm) ?? []).length;
  execFileSync('/usr/libexec/PlistBuddy', ['-c', `Add :CFBundleURLTypes:${index} dict`, plist]);
  execFileSync('/usr/libexec/PlistBuddy', ['-c', `Add :CFBundleURLTypes:${index}:CFBundleURLName string com.axel.gamerun.pass`, plist]);
  execFileSync('/usr/libexec/PlistBuddy', ['-c', `Add :CFBundleURLTypes:${index}:CFBundleURLSchemes array`, plist]);
  execFileSync('/usr/libexec/PlistBuddy', ['-c', `Add :CFBundleURLTypes:${index}:CFBundleURLSchemes:0 string gamerun`, plist]);
}
console.log('Motion, Apple Health and location privacy descriptions and the location background mode are configured. Enable HealthKit in Xcode Signing & Capabilities.');
console.log('Passet på låsskärmen: NSSupportsLiveActivities och länken gamerun:// är satta. Lägg till tillägget enligt docs/iphone-live-activity.md.');
console.log('Skärmtid: följ docs/iphone-screen-time.md för Family Controls, App Groups och monitor-tillägget. Dessa kräver Xcode och korrekt signering.');
// Screen Time requires iOS 16; cap sync regenerates CapApp-SPM with iOS 15.
import { readFileSync, writeFileSync } from 'node:fs';
const spm = resolve('ios/App/CapApp-SPM/Package.swift');
if (existsSync(spm)) {
  const src = readFileSync(spm, 'utf8');
  const next = src.replace(/\.iOS\(\.v1[0-5]\)/g, '.iOS(.v16)');
  if (next !== src) { writeFileSync(spm, next); console.log('CapApp-SPM: lägsta iOS-version satt till 16.'); }
}
