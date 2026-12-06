import { Capacitor } from "@capacitor/core";
import { Health } from "@capgo/capacitor-health";
import { SOURCE_DAYS, summarizeSources, type StepSource } from "@/lib/wearables";

/** Whether this is the app on a phone, where Hälsa or Health Connect can be read. */
export const stepSourcesAvailable = () => Capacitor.isNativePlatform();

/**
 * Who saved steps in Hälsa or Health Connect during the last week (the phone, a watch, an app), watches
 * first. Null when they cannot be read: in a browser, without Health Connect or without permission on
 * Android. On iPhone a missing permission reads as no steps at all (Hälsa never says it said no).
 */
export async function readStepSources(now = Date.now()): Promise<StepSource[] | null> {
  if (!stepSourcesAvailable()) return null;
  try {
    const { samples } = await Health.readSamples({
      dataType: "steps",
      startDate: new Date(now - SOURCE_DAYS * 86_400_000).toISOString(),
      endDate: new Date(now).toISOString(),
      limit: 5000,
      ascending: false,
    });
    return summarizeSources(samples, now);
  } catch {
    return null;
  }
}
