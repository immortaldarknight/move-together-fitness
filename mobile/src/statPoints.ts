export type DailyMetrics = {
  steps: number;
  activeCalories: number;
  distanceKm: number;
  weightModifier: number;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export function calculateStatPoints(previous: number | null, metrics: DailyMetrics) {
  const stepScore = Math.min(1.2, metrics.steps / 10_000);
  const calorieScore = Math.min(1.2, metrics.activeCalories / 600);
  const distanceScore = Math.min(1.2, metrics.distanceKm / 8);

  const base = clamp(
    1000 * (0.4 * stepScore + 0.35 * calorieScore + 0.15 * distanceScore),
    0,
    900,
  );
  const rawDayScore = clamp(base + clamp(metrics.weightModifier, -100, 100), 0, 1000);
  const displayedScore = previous === null ? rawDayScore : 0.7 * previous + 0.3 * rawDayScore;
  return Math.round(clamp(displayedScore, 0, 1000));
}
