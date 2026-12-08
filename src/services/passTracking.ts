import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { healthKitService, type HealthData } from '@/services/healthKit';
import { parseFastStretches, type FastStretch } from '@/lib/pass-speed';

interface MotionReading { sessionId: string; steps: number; distance?: number | undefined }
/**
 * GPS distance of a pass: meters is -1 when the pass has no GPS; fast lists the stretches faster
 * than 25 km/h as start, end, … in ms (missing in app builds from before the speed limit).
 */
interface DistanceReading { meters: number; fixes: number; running: boolean; fast?: unknown }
interface MotionPlugin {
  start(options: { sessionId: string; startedAt: number }): Promise<void>;
  stop(options: { sessionId: string }): Promise<void>;
  startDistance(options: { sessionId: string }): Promise<{ status: string }>;
  distance(options: { sessionId: string }): Promise<DistanceReading>;
  stopDistance(options: { sessionId: string }): Promise<DistanceReading>;
  addListener(event: 'motionUpdate', callback: (data: MotionReading) => void): Promise<PluginListenerHandle>;
  addListener(event: 'motionError', callback: (data: { sessionId: string }) => void): Promise<PluginListenerHandle>;
}
const motion = registerPlugin<MotionPlugin>('GameRunMotion');
// Core Motion on iPhone, the step counter on Android.
const hasMotion = () => ['ios', 'android'].includes(Capacitor.getPlatform()) && Capacitor.isPluginAvailable('GameRunMotion');

// Both sources report cumulative totals over the SAME pass; never sum them.
export function watchPassData(
  session: { id: string; startTime: Date },
  onData: (data: HealthData) => void,
  onError: () => void,
): () => void {
  let stopped = false;
  let live: MotionReading | undefined;
  let health: HealthData = { steps: 0, distance: 0, activeMinutes: 0 };
  const listeners: PluginListenerHandle[] = [];
  const emit = () => {
    if (stopped) return;
    onData({
      steps: live?.steps ?? health.steps,
      distance: live?.distance ?? health.distance,
      activeMinutes: Math.max(0, Math.floor((Date.now() - session.startTime.getTime()) / 60000)),
    });
  };
  const stopHealth = healthKitService.watchData(
    () => healthKitService.getPassData(session.startTime),
    (data) => { health = data; emit(); },
    () => { if (!live && !stopped) onError(); },
    // Health Connect is the fallback on Android and answers slowly; the step sensor gives the live number.
    Capacitor.getPlatform() === 'android' ? 5000 : 1000,
  );
  const attach = async (handle: PluginListenerHandle) => {
    if (stopped) await handle.remove();
    else listeners.push(handle);
  };
  if (hasMotion()) {
    void (async () => {
      try {
        await attach(await motion.addListener('motionUpdate', (data) => {
          if (stopped || data.sessionId !== session.id || !Number.isFinite(data.steps) || data.steps < 0) return;
          if (live && data.steps < live.steps) return;
          live = {
            sessionId: data.sessionId,
            steps: Math.floor(data.steps),
            distance: typeof data.distance === 'number' && Number.isFinite(data.distance) && data.distance >= 0
              ? data.distance : undefined,
          };
          emit();
        }));
        if (stopped) return;
        await attach(await motion.addListener('motionError', (data) => {
          if (stopped || data.sessionId !== session.id) return;
          live = undefined;
          emit();
        }));
        if (stopped) return;
        await motion.start({ sessionId: session.id, startedAt: session.startTime.getTime() });
        if (stopped) await motion.stop({ sessionId: session.id });
      } catch {
        live = undefined;
        // Missing/denied motion must retain real HealthKit reads, never simulated data.
        emit();
      }
    })();
  }
  return () => {
    stopped = true;
    stopHealth();
    for (const listener of listeners) void listener.remove().catch(() => {});
    if (hasMotion()) {
      void motion.stop({ sessionId: session.id }).catch(() => {});
    }
  };
}
/**
 * GPS during a pass: "running", "denied" (no precise location), "off" (location turned off) or
 * "unavailable" (the web, or an app build without GPS in its motion plugin).
 */
export type PassGpsStatus = 'running' | 'denied' | 'off' | 'unavailable';

const hasGps = () => ['ios', 'android'].includes(Capacitor.getPlatform()) && Capacitor.isPluginAvailable('GameRunMotion');

const metersOf = (reading: DistanceReading | undefined) =>
  reading && typeof reading.meters === 'number' && Number.isFinite(reading.meters) && reading.meters >= 0 ? reading.meters : null;

/**
 * Starts measuring the pass's distance with GPS; the database checks the pass's steps against it,
 * so shaking the phone on the spot earns nothing. Never throws: the pass runs either way.
 */
export async function startPassDistance(sessionId: string): Promise<PassGpsStatus> {
  if (!hasGps()) return 'unavailable';
  try {
    const { status } = await motion.startDistance({ sessionId });
    return status === 'running' || status === 'denied' || status === 'off' ? status : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/**
 * Reads the distance every few seconds while the pass runs (null: no GPS for this pass), with the
 * stretches covered faster than 25 km/h so far.
 */
export function watchPassDistance(
  sessionId: string,
  onReading: (meters: number | null, running: boolean, fast: FastStretch[]) => void,
  everyMs = 3000,
): () => void {
  let stopped = false;
  const read = async () => {
    try {
      const reading = await motion.distance({ sessionId });
      if (!stopped) onReading(metersOf(reading), reading.running === true, parseFastStretches(reading.fast));
    } catch {
      // The next reading tries again.
    }
  };
  void read();
  const timer = setInterval(() => void read(), everyMs);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

/** A pass's GPS result: meters, or null when it had no GPS, and its stretches faster than 25 km/h. */
export interface PassGpsResult {
  meters: number | null;
  fast: FastStretch[];
}

/** Stops the GPS and returns the pass's distance and fast stretches. */
export async function stopPassDistance(sessionId: string): Promise<PassGpsResult> {
  if (!hasGps()) return { meters: null, fast: [] };
  try {
    const reading = await motion.stopDistance({ sessionId });
    return { meters: metersOf(reading), fast: parseFastStretches(reading.fast) };
  } catch {
    return { meters: null, fast: [] };
  }
}
