// @ts-nocheck -- imported code written for a looser TypeScript config
// Health data on the phone: HealthKit (Hälsa) on iPhone, Health Connect on Android.
// Uses the Capacitor 8-compatible Health plugin for real device data
import { Capacitor } from '@capacitor/core';
import { Health, type HealthDataType } from '@capgo/capacitor-health';
import { earnedScreenMinutes } from '@/lib/pass-metrics';

export interface HealthData {
  steps: number;
  distance: number; // in meters
  activeMinutes: number;
}

// Sample names for querying HealthKit. Exercise time exists only in Apple Health.
const READ_PERMISSIONS: HealthDataType[] = ['steps', 'distance', 'exerciseTime'];
const ANDROID_READ_PERMISSIONS: HealthDataType[] = ['steps', 'distance'];

export interface DailyHealthData {
  day: string;
  steps: number;
  distance: number;
  screenTime: number;
}

class HealthKitService {
  private isNative: boolean = false;
  private isAndroid: boolean = false;
  private plugin: typeof Health | null = null;
  /** Android: whether Health Connect's permission screen has been opened in this app run. */
  private askedThisRun = false;

  constructor() {
    // Check if we're running in a Capacitor native environment
    const platform = Capacitor.getPlatform();
    this.isAndroid = platform === 'android';
    this.isNative = Capacitor.isNativePlatform() && (platform === 'ios' || this.isAndroid);
    this.initPlugin();
  }

  private async initPlugin() {
    if (this.isNative) {
      try {
        // Dynamic import to avoid issues in web environment
        this.plugin = Health;
      } catch (error) {
        console.log('HealthKit plugin not available:', error);
        this.plugin = null;
      }
    }
  }

  /**
   * Asks for read access. On Android the permission screen leaves GameRun, so it opens at most once per
   * app run on its own; `prompt: true` (the child tapped to start or sync) opens it again.
   */
  async requestAuthorization(options: { prompt?: boolean } = {}): Promise<boolean> {
    if (!this.isNative) {
      console.log('HealthKit is only available on native iOS devices');
      return false;
    }

    try {
      // Ensure plugin is initialized
      if (!this.plugin) {
        await this.initPlugin();
      }

      if (!this.plugin) {
        console.log('HealthKit plugin could not be loaded');
        return false;
      }

      if (this.isAndroid) {
        // Health Connect reports what was granted; without steps there is nothing to earn from.
        if (!(await this.plugin.isAvailable()).available) return false;
        // Already allowed: no screen at all.
        const current = await this.plugin.checkAuthorization({ read: ANDROID_READ_PERMISSIONS, write: [] });
        if (current.readAuthorized.includes('steps')) return true;
        if (this.askedThisRun && !options.prompt) return false;
        this.askedThisRun = true;
        const status = await this.plugin.requestAuthorization({ read: ANDROID_READ_PERMISSIONS, write: [] });
        return status.readAuthorized.includes('steps');
      }

      await this.plugin.requestAuthorization({
        read: READ_PERMISSIONS,
        write: [],
      });

      console.log('HealthKit authorization granted');
      return true;
    } catch (error) {
      console.error('HealthKit authorization error:', error);
      return false;
    }
  }

  async getTodayData(): Promise<HealthData> {
    if (!this.isNative) {
      return {
        steps: 0,
        distance: 0,
        activeMinutes: 0,
      };
    }

    try {
      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      const queryOptions = {
        startDate: startOfDay.toISOString(),
        endDate: now.toISOString(),
        limit: 0, // No limit
      };

      // Query steps
      const stepsResult = await this.querySamples({
        ...queryOptions,
        sampleName: 'stepCount',
      });

      // Query distance (walking + running)
      const distanceResult = await this.querySamples({
        ...queryOptions,
        sampleName: 'distanceWalkingRunning',
      });

      // Query exercise time (Apple Health only)
      const exerciseResult = this.isAndroid ? null : await this.querySamples({
        ...queryOptions,
        sampleName: 'appleExerciseTime',
      });

      // Sum up the results
      const steps = this.sumQuantity(stepsResult?.resultData);
      const distance = this.sumQuantity(distanceResult?.resultData);
      const activeMinutes = this.sumQuantity(exerciseResult?.resultData);

      return {
        steps: Math.round(steps),
        distance: Math.round(distance), // in meters
        activeMinutes: Math.round(activeMinutes),
      };
    } catch (error) {
      console.error('Error fetching HealthKit data:', error);
      throw error;
    }
  }

  async getPassData(startDate: Date, endDate = new Date()): Promise<HealthData> {
    if (!this.isNative) throw new Error('HealthKit requires an iOS device');
    const options = { startDate: startDate.toISOString(), endDate: endDate.toISOString(), limit: 0 };
    const [steps, distance] = await Promise.all([
      this.querySamples({ ...options, sampleName: 'stepCount' }),
      this.querySamples({ ...options, sampleName: 'distanceWalkingRunning' }),
    ]);
    return {
      steps: Math.max(0, Math.round(this.sumQuantity(steps.resultData))),
      distance: Math.max(0, Math.round(this.sumQuantity(distance.resultData))),
      activeMinutes: Math.max(0, Math.floor((endDate.getTime() - startDate.getTime()) / 60000)),
    };
  }

  /** Total steps in a fixed window, e.g. all of yesterday. */
  async getStepsBetween(startDate: Date, endDate: Date): Promise<number> {
    if (!this.isNative) throw new Error('HealthKit requires an iOS device');
    const { resultData } = await this.querySamples({
      sampleName: 'stepCount',
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      limit: 0,
    });
    return Math.max(0, Math.round(this.sumQuantity(resultData)));
  }

  // Foreground sync: HealthKit may publish new samples in batches, not on each footstep.
  watchData(
    read: () => Promise<HealthData>,
    onData: (data: HealthData) => void,
    onError: (error: unknown) => void = () => {},
    intervalMs = 3000,
  ): () => void {
    let stopped = false;
    let pending = false;
    const update = async () => {
      if (stopped || pending || document.visibilityState === 'hidden') return;
      pending = true;
      try {
        const data = await read();
        if (!stopped) onData(data);
      } catch (error) {
        if (!stopped) onError(error);
      } finally {
        pending = false;
      }
    };
    void update();
    const interval = setInterval(() => void update(), intervalMs);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      stopped = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }

  async getDistanceSince(startDate: Date): Promise<number> {
    if (!this.isNative) {
      throw new Error('Steg kan bara läsas i GameRun-appen på telefonen.');
    }

    try {
      const distanceResult = await this.querySamples({
        sampleName: 'distanceWalkingRunning',
        startDate: startDate.toISOString(),
        endDate: new Date().toISOString(),
        limit: 0,
      });

      return Math.round(this.sumQuantity(distanceResult?.resultData));
    } catch (error) {
      console.error('Error fetching distance:', error);
      return 0;
    }
  }

  private async querySamples(options: { sampleName: string; startDate: string; endDate: string; limit: number }) {
    const types: Record<string, HealthDataType> = {
      stepCount: 'steps',
      distanceWalkingRunning: 'distance',
      appleExerciseTime: 'exerciseTime',
    };
    const dataType = types[options.sampleName];
    if (!dataType) throw new Error('Unsupported health data type');
    const { samples } = await Health.queryAggregated({
      dataType,
      startDate: options.startDate,
      endDate: options.endDate,
      bucket: 'day',
      aggregation: 'sum',
    });
    return { resultData: samples };
  }

  private sumQuantity(data: { value: number }[] | undefined): number {
    if (!data || !Array.isArray(data)) return 0;
    return data.reduce((sum, item) => {
      const value = item.value || 0;
      return sum + value;
    }, 0);
  }

  // Calculate screen time earned based on activity
  calculateScreenTimeEarned(data: HealthData): number {
    return earnedScreenMinutes(data.steps);
  }

  isAvailable(): boolean {
    return this.isNative;
  }

  // Get weekly data for stats
  async getWeeklyData(): Promise<DailyHealthData[]> {
    const days = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
    const result: DailyHealthData[] = [];
    
    if (!this.isNative) {
      return [];
    }

    try {
      const today = new Date();
      
      for (let i = 6; i >= 0; i--) {
        const date = new Date(today);
        date.setDate(date.getDate() - i);
        const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        const endOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59);

        const queryOptions = {
          startDate: startOfDay.toISOString(),
          endDate: endOfDay.toISOString(),
          limit: 0,
        };

        const stepsResult = await this.querySamples({
          ...queryOptions,
          sampleName: 'stepCount',
        });

        const distanceResult = await this.querySamples({
          ...queryOptions,
          sampleName: 'distanceWalkingRunning',
        });

        const steps = Math.round(this.sumQuantity(stepsResult?.resultData));
        const distance = Math.round(this.sumQuantity(distanceResult?.resultData) / 1000); // Convert to km
        const screenTime = this.calculateScreenTimeEarned({ steps, distance: distance * 1000, activeMinutes: 0 });

        result.push({
          day: days[date.getDay()],
          steps,
          distance,
          screenTime,
        });
      }

      return result;
    } catch (error) {
      console.error('Error fetching weekly data:', error);
      // Return empty data on error
      return days.slice(0, 7).map((day) => ({
        day,
        steps: 0,
        distance: 0,
        screenTime: 0,
      }));
    }
  }
}

export const healthKitService = new HealthKitService();
