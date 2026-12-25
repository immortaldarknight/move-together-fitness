export type HealthKitDay = {
  date: Date;
  steps: number | null;
  activeCalories: number | null;
  distanceKm: number | null;
  sleepHours: number | null;
};

export type HealthKitData = {
  days: HealthKitDay[];
  weightKg: number | null;
  heightCm: number | null;
};

const startOfToday = () => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
};

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

function sleepHoursForDay(samples: { value: number; startDate: Date; endDate: Date }[], date: Date) {
  const asleepValues = new Set([1, 3, 4, 5]); // unspecified, core, deep, and REM
  const intervals = samples
    .filter((sample) => asleepValues.has(Number(sample.value)) && dayKey(sample.endDate) === dayKey(date))
    .map((sample) => [sample.startDate.getTime(), sample.endDate.getTime()] as const)
    .sort((a, b) => a[0] - b[0]);

  let totalMs = 0;
  let intervalStart: number | null = null;
  let intervalEnd: number | null = null;
  for (const [start, end] of intervals) {
    if (intervalStart === null) {
      intervalStart = start;
      intervalEnd = end;
    } else if (start <= intervalEnd!) {
      intervalEnd = Math.max(intervalEnd!, end);
    } else {
      totalMs += intervalEnd! - intervalStart;
      intervalStart = start;
      intervalEnd = end;
    }
  }
  if (intervalStart !== null) totalMs += intervalEnd! - intervalStart;
  return intervals.length === 0 ? null : totalMs / 3_600_000;
}

export async function readHealthKitData(): Promise<HealthKitData> {
  // Import on demand so Expo Go can still open the rest of the app.
  const healthKit = await import('@kingstinct/react-native-healthkit');
  if (!healthKit.isHealthDataAvailable()) throw new Error('HealthKit is not available on this device.');

  await healthKit.requestAuthorization({
    toRead: [
      'HKQuantityTypeIdentifierStepCount',
      'HKQuantityTypeIdentifierActiveEnergyBurned',
      'HKQuantityTypeIdentifierDistanceWalkingRunning',
      'HKQuantityTypeIdentifierBodyMass',
      'HKQuantityTypeIdentifierHeight',
      'HKCategoryTypeIdentifierSleepAnalysis',
    ],
  });

  const today = startOfToday();
  const firstDay = new Date(today);
  firstDay.setDate(today.getDate() - 6);
  const now = new Date();
  const sleepSamples = await healthKit.queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', {
    filter: { date: { startDate: firstDay, endDate: now } },
    limit: 0,
  });
  const sleep = sleepSamples as unknown as { value: number; startDate: Date; endDate: Date }[];

  const sum = (result: unknown) =>
    (result as { sumQuantity?: { quantity?: number } } | null)?.sumQuantity?.quantity ?? null;
  const querySum = (identifier: 'HKQuantityTypeIdentifierStepCount' | 'HKQuantityTypeIdentifierActiveEnergyBurned' | 'HKQuantityTypeIdentifierDistanceWalkingRunning', date: Date, unit: 'count' | 'kcal' | 'km') => {
    const startDate = new Date(date);
    const endDate = new Date(date);
    endDate.setDate(endDate.getDate() + 1);
    if (dayKey(date) === dayKey(today)) endDate.setTime(now.getTime());
    return healthKit.queryStatisticsForQuantity(identifier, ['cumulativeSum'], {
      filter: { date: { startDate, endDate } },
      unit,
    });
  };

  const days = await Promise.all(Array.from({ length: 7 }, async (_, index) => {
    const date = new Date(firstDay);
    date.setDate(firstDay.getDate() + index);
    const [steps, activeCalories, distanceKm] = await Promise.all([
      querySum('HKQuantityTypeIdentifierStepCount', date, 'count'),
      querySum('HKQuantityTypeIdentifierActiveEnergyBurned', date, 'kcal'),
      querySum('HKQuantityTypeIdentifierDistanceWalkingRunning', date, 'km'),
    ]);
    return {
      date,
      steps: sum(steps),
      activeCalories: sum(activeCalories),
      distanceKm: sum(distanceKm),
      sleepHours: sleepHoursForDay(sleep, date),
    };
  }));

  const [weightSample, heightSample] = await Promise.all([
    healthKit.getMostRecentQuantitySample('HKQuantityTypeIdentifierBodyMass'),
    healthKit.getMostRecentQuantitySample('HKQuantityTypeIdentifierHeight'),
  ]);
  const toKg = (sample: { quantity: number; unit: string } | null | undefined) => {
    if (!sample) return null;
    if (sample.unit === 'kg') return sample.quantity;
    if (sample.unit === 'lb') return sample.quantity * 0.453592;
    return null;
  };
  const toCm = (sample: { quantity: number; unit: string } | null | undefined) => {
    if (!sample) return null;
    if (sample.unit === 'cm') return sample.quantity;
    if (sample.unit === 'm') return sample.quantity * 100;
    if (sample.unit === 'in') return sample.quantity * 2.54;
    return null;
  };

  return { days, weightKg: toKg(weightSample), heightCm: toCm(heightSample) };
}
