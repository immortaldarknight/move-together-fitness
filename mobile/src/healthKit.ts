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

export async function readHealthKitData(requestAccess = true): Promise<HealthKitData> {
  // Import on demand so Expo Go can still open the rest of the app.
  const healthKit = await import('@kingstinct/react-native-healthkit');
  if (!healthKit.isHealthDataAvailable()) throw new Error('HealthKit is not available on this device.');

  if (requestAccess) await healthKit.requestAuthorization({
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

  // The first of the month needs the prior seven days for its balance and expiry.
  const start = new Date(today.getFullYear(), today.getMonth(), 1 - 7);
  const dailyTotals = async (
    identifier: 'HKQuantityTypeIdentifierStepCount' | 'HKQuantityTypeIdentifierActiveEnergyBurned' | 'HKQuantityTypeIdentifierDistanceWalkingRunning',
    unit: 'count' | 'kcal' | 'km',
  ) => {
    const samples = await healthKit.queryStatisticsCollectionForQuantity(
      identifier, ['cumulativeSum'], start, { day: 1 }, { filter: { date: { startDate: start, endDate: now } }, unit },
    );
    const values = new Map<string, number>();
    for (const sample of samples) {
      if (sample.startDate && sample.sumQuantity) values.set(dayKey(sample.startDate), sample.sumQuantity.quantity);
    }
    return values;
  };
  const [steps, calories, distance] = await Promise.all([
    dailyTotals('HKQuantityTypeIdentifierStepCount', 'count'),
    dailyTotals('HKQuantityTypeIdentifierActiveEnergyBurned', 'kcal'),
    dailyTotals('HKQuantityTypeIdentifierDistanceWalkingRunning', 'km'),
  ]);
  const days: HealthKitDay[] = [];
  for (const date = new Date(start); date <= today; date.setDate(date.getDate() + 1)) {
    const key = dayKey(date);
    days.push({
      date: new Date(date),
      steps: steps.get(key) ?? null,
      activeCalories: calories.get(key) ?? null,
      distanceKm: distance.get(key) ?? null,
      sleepHours: date >= firstDay ? sleepHoursForDay(sleep, date) : null,
    });
  }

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
