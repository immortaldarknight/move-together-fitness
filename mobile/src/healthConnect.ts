import type { HealthKitData, HealthKitDay } from './healthKit';
import type { AggregationGroupResult } from 'react-native-health-connect';

const types = ['Steps', 'Distance', 'ActiveCaloriesBurned', 'SleepSession', 'Weight', 'Height'] as const;
type Metric = typeof types[number];
type Activity = Exclude<Metric, 'Weight' | 'Height'>;
type Client = typeof import('react-native-health-connect');
export type SyncState = 'off' | 'loading' | 'install' | 'unsupported' | 'denied' | 'error' | 'connected';

export async function syncHealthConnect(ask: boolean) {
  const client = await import('react-native-health-connect');
  const status = await client.getSdkStatus();
  if (status === client.SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'install';
  if (status !== client.SdkAvailabilityStatus.SDK_AVAILABLE) return 'unsupported';
  if (!await client.initialize()) return 'error';
  if (ask) await client.requestPermission(types.map(recordType => ({ recordType, accessType: 'read' as const })));
  const permissions = await client.getGrantedPermissions();
  const granted = types.filter(type => permissions.some(p => p.recordType === type && p.accessType === 'read'));
  if (!granted.length) return 'denied';
  return readTotals(client, granted, new Date());
}

function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2, '0'), String(date.getDate()).padStart(2,'0')].join('-');
}

// Period buckets use local calendar dates, including 23- and 25-hour days.
// Read an extra week for the difficulty calculation on the first sync.
export async function readTotals(client: Client, granted: readonly Metric[], now: Date) {
  const days: HealthKitDay[] = Array.from({ length: 14 }, (_, i) => ({
    date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + i - 13),
    steps: null, distanceKm: null, activeCalories: null, sleepHours: null,
  }));
  const byDate = new Map(days.map(day => [dateKey(day.date), day]));
  const endTime = now.toISOString();
  const timeRangeFilter = { operator: 'between' as const, startTime: days[0].date.toISOString(), endTime };
  async function fill<T extends Activity>(recordType: T, field: Exclude<keyof HealthKitDay,'date'>,
    value: (r: AggregationGroupResult<T>['result']) => number) {
    if (!granted.includes(recordType)) return;
    const buckets = await client.aggregateGroupByPeriod({
      recordType, timeRangeFilter, timeRangeSlicer: { period: 'DAYS', length: 1 },
    });
    for (const { startTime, result } of buckets) {
      const day = byDate.get(startTime.slice(0, 10));
      const n = value(result);
      if (day && Number.isFinite(n) && (n > 0 || result.dataOrigins?.length)) day[field] = n;
    }
  }
  const latest = {
    timeRangeFilter: { ...timeRangeFilter, startTime: new Date(now.getTime() - 29 * 86400000).toISOString() },
    ascending: false, pageSize: 1,
  };
  const [weight, height] = await Promise.all([
    granted.includes('Weight') ? client.readRecords('Weight', latest).catch(() => null) : null,
    granted.includes('Height') ? client.readRecords('Height', latest).catch(() => null) : null,
    fill('Steps','steps', r => r.COUNT_TOTAL),
    fill('Distance','distanceKm', r => r.DISTANCE.inKilometers),
    fill('ActiveCaloriesBurned','activeCalories', r => r.ACTIVE_CALORIES_TOTAL.inKilocalories),
    fill('SleepSession','sleepHours', r => r.SLEEP_DURATION_TOTAL / 3600).catch(() => undefined),
  ]);
  const data: HealthKitData = {
    days,
    weightKg: weight?.records[0]?.weight.inKilograms ?? null,
    heightCm: height?.records[0] ? height.records[0].height.inMeters * 100 : null,
  };
  return { data, granted };
}
