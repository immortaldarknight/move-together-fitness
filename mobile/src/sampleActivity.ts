import { earnedPoints, rollingPoints, type Earnings } from './statPoints';

// Seven synthetic days in chronological order, starting at a zero balance.
// Reuse production scoring so the last day and the total always agree.
export const demoProfiles = [
  { name: 'A', activity: 'Running', steps: [8250, 7020, 10540, 5690, 8040, 11200, 9420], stride: 0.89, burn: 0.059 },
  { name: 'B', activity: 'Hiking', steps: [4020, 6150, 3800, 6920, 4800, 11400, 12080], stride: 0.74, burn: 0.060 },
  { name: 'C', activity: 'Walking', steps: [4700, 5300, 6500, 6250, 7400, 7160, 8470], stride: 0.71, burn: 0.043 },
  { name: 'D', activity: 'Gym', steps: [3500, 3900, 2700, 3600, 5180, 3300, 4990], stride: 0.76, burn: 0.081 },
  { name: 'E', activity: 'Yoga', steps: [1410, 2360, 1350, 2050, 2260, 3040, 3410], stride: 0.68, burn: 0.052 },
].map(({ name, activity, steps, stride, burn }) => {
  const ledger: Earnings = {};
  const days = steps.map((count, i) => {
    const metrics = { steps: count, distanceKm: Math.round(count * stride / 10) / 100,
      activeCalories: Math.round(count * burn), weightModifier: 0 };
    ledger[i] = earnedPoints(ledger, i, metrics);
    return { ...metrics, earned: ledger[i] };
  });
  return { name, activity, days, points: rollingPoints(ledger, 6).points! };
}).sort((a,b) => b.points - a.points);
