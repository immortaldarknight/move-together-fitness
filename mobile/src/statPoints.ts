import type { ActivityRecord } from './activityHistory';
import type { HealthKitDay } from './healthKit';

export type DailyMetrics = {
  steps: number;
  activeCalories: number;
  distanceKm: number;
  weightModifier: number;
};

// Consecutive local dates stay one day apart across daylight saving changes.
export const dayNumber = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

export type Earnings = Record<number, number>;
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function sumDays(ledger: Earnings, first: number, last: number) {
  let sum = 0;
  for (let key = first; key <= last; key++) sum += ledger[key] ?? 0;
  return sum;
}

// Each day's cumulative metrics replace its entry. Repeated syncs cannot
// award the same steps twice. Difficulty starts at the six-day balance.
export function earnedPoints(ledger: Earnings, key: number, metrics: DailyMetrics) {
  const steps = clamp(metrics.steps / 10000, 0, 1.2);
  const calories = clamp(metrics.activeCalories / 600, 0, 1.2);
  const distance = clamp(metrics.distanceKm / 8, 0, 1.2);
  const base = Math.min(900, 1000 * (0.4 * steps + 0.35 * calories + 0.15 * distance));
  const effort = clamp(base + clamp(metrics.weightModifier, -100, 100), 0, 1000);
  const balance = sumDays(ledger, key - 6, key - 1);
  // Each unit of effort earns (1 - current points / 2000) / 4 points.
  // Integrate that rate so even later activity today earns less, regardless
  // of how many times the phone syncs. Round once per date.
  const gain = (2000 - balance) * -Math.expm1(-effort / 8000);
  return Math.min(1000 - balance, Math.round(gain));
}

export function rollingPoints(ledger: Earnings, key: number) {
  const earned = ledger[key] ?? 0;
  const expired = ledger[key - 7] ?? 0;
  const known = Object.keys(ledger).some(day => Number(day) <= key);
  return {
    points: known ? sumDays(ledger, key - 6, key) : null,
    earned, expired, delta: known ? earned - expired : null,
    expiresTomorrow: ledger[key - 6] ?? 0,
  };
}

// HealthKit returns chronologically ordered totals. Close the last sync day
// once its final metrics arrive, keeping earlier awards at their original rate.
export function healthEarnings(days: HealthKitDay[], saved: Earnings) {
  const ledger = { ...saved };
  const lastSync = Math.max(...Object.keys(saved).map(Number));
  for (const day of days) {
    const key = dayNumber(day.date);
    const { steps, activeCalories, distanceKm } = day;
    if (key < lastSync || steps == null || activeCalories == null || distanceKm == null) continue;
    ledger[key] = earnedPoints(ledger, key, { steps, activeCalories, distanceKm, weightModifier: 0 });
  }
  return ledger;
}

// Expo Go can show a local subtotal using recorded sessions. Never add these
// metrics to Apple Health totals, which can already include the same workout.
export function workoutEarnings(history: ActivityRecord[]) {
  const totals = new Map<number, DailyMetrics>();
  for (const item of history) {
    if (item.steps == null && item.distanceKm == null) continue;
    const key = dayNumber(new Date(item.startedAt));
    if (!Number.isFinite(key)) continue;
    const metrics = totals.get(key) ?? { steps: 0, activeCalories: 0, distanceKm: 0, weightModifier: 0 };
    metrics.steps += item.steps ?? 0;
    metrics.distanceKm += item.distanceKm ?? 0;
    totals.set(key, metrics);
  }
  const ledger: Earnings = {};
  for (const [key, metrics] of [...totals].sort(([a], [b]) => a - b)) {
    ledger[key] = earnedPoints(ledger, key, metrics);
  }
  return ledger;
}

// Recompute the open week when a tracker syncs late. Missing metrics earn
// nothing, and a day without activity records cannot replace a saved score.
export function androidEarnings(days: HealthKitDay[], saved: Earnings) {
  const ledger = { ...saved };
  if (!days.length) return ledger;
  const first = dayNumber(days[days.length - 1].date) - 6;
  for (const { date, steps, activeCalories, distanceKm } of days) {
    const key = dayNumber(date);
    if (key < first && ledger[key] != null) continue;
    if (steps == null && activeCalories == null && distanceKm == null) continue;
    ledger[key] = earnedPoints(ledger, key, {
      steps: steps ?? 0, activeCalories: activeCalories ?? 0, distanceKm: distanceKm ?? 0, weightModifier: 0,
    });
  }
  return ledger;
}
