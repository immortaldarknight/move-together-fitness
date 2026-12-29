import { ACTIVITY_OPTIONS, type ActivityRecord, type ActivityType } from './activityHistory';
import { dayNumber, rollingPoints, type Earnings } from './statPoints';

function summarize(records: ActivityRecord[]) {
  const totals = new Map<ActivityType, number>();
  let seconds = 0;
  for (const record of records) {
    seconds += record.durationSeconds;
    totals.set(record.type, (totals.get(record.type) ?? 0) + record.durationSeconds);
  }
  const parts = ACTIVITY_OPTIONS.filter(option => totals.has(option.type))
    .map(option => ({ ...option, seconds: totals.get(option.type)! }))
    .sort((a, b) => b.seconds - a.seconds);
  return { seconds, parts, sessions: records };
}

export function calendarData(current: Date, history: ActivityRecord[], ledger: Earnings, t: (text: string) => string = text => text) {
  const year = current.getFullYear();
  const month = current.getMonth();
  const first = dayNumber(new Date(year, month, 1));
  const count = new Date(year, month + 1, 0).getDate();
  const today = dayNumber(current);
  const sessions = new Map<number, ActivityRecord[]>();
  for (const record of history) {
    const key = dayNumber(new Date(record.startedAt));
    if (!Number.isFinite(key) || key > today || record.durationSeconds <= 0) continue;
    const group = sessions.get(key);
    if (group) group.push(record);
    else sessions.set(key, [record]);
  }

  // A record is a new single-session best for the same activity, excluding ties.
  const best = new Map<ActivityType, { duration: number; distance: number }>();
  const records = new Map<number, string[]>();
  for (const key of [...sessions.keys()].sort((a, b) => a - b)) {
    const wins = new Set<string>();
    for (const item of sessions.get(key)!) {
      const before = best.get(item.type) ?? { duration: 0, distance: 0 };
      const name = ACTIVITY_OPTIONS.find(option => option.type === item.type)?.label ?? item.type;
      const distance = item.distanceKm ?? 0;
      if (item.durationSeconds > before.duration) wins.add(`${t(name)} · ${t("longest session")}`);
      if (distance > before.distance) wins.add(`${t(name)} · ${t("farthest distance")}`);
      best.set(item.type, { duration: Math.max(before.duration, item.durationSeconds), distance: Math.max(before.distance, distance) });
    }
    if (wins.size && key >= first) records.set(key, [...wins]);
  }

  let streak = 0;
  for (let key = first - 1; sessions.has(key); key--) streak++;
  const days = Array.from({ length: count }, (_, index) => {
    const key = first + index;
    const day = summarize(sessions.get(key) ?? []);
    streak = day.seconds ? streak + 1 : 0;
    const score = rollingPoints(ledger, key);
    return {
      ...day, ...score, points: key <= today ? score.points : null,
      date: index + 1, streak, records: records.get(key) ?? [],
      before: sessions.has(key - 1), after: sessions.has(key + 1),
    };
  });
  return {
    days,
    longest: Math.max(...days.map(day => day.seconds)),
    bestStreak: Math.max(...days.map(day => day.streak)),
    recordDays: days.filter(day => day.records.length),
  };
}

export type CalendarDay = ReturnType<typeof calendarData>['days'][number];
