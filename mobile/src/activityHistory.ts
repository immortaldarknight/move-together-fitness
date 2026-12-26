import { supabase } from './supabase';
import type { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ActivityType = 'walking' | 'jogging' | 'running' | 'cycling' | 'yoga' | 'strength' | 'meditating';

export type RoutePoint = { latitude: number; longitude: number };

export type ActivityRecord = {
  id: string;
  type: ActivityType;
  startedAt: string;
  durationSeconds: number;
  steps: number | null;
  distanceKm: number | null;
  averageSpeedKmh: number | null;
  route?: RoutePoint[][];
};

export const ACTIVITY_OPTIONS: { type: ActivityType; label: string; icon: keyof typeof MaterialCommunityIcons.glyphMap; tracksMovement: boolean; needsLocation: boolean }[] = [
  { type: 'walking', label: 'Walking', icon: 'walk', tracksMovement: true, needsLocation: true },
  { type: 'jogging', label: 'Jogging', icon: 'run', tracksMovement: true, needsLocation: true },
  { type: 'running', label: 'Running', icon: 'run-fast', tracksMovement: true, needsLocation: true },
  { type: 'cycling', label: 'Cycling', icon: 'bike', tracksMovement: false, needsLocation: true },
  { type: 'yoga', label: 'Yoga', icon: 'yoga', tracksMovement: false, needsLocation: false },
  { type: 'strength', label: 'Strength', icon: 'dumbbell', tracksMovement: false, needsLocation: false },
  { type: 'meditating', label: 'Meditating', icon: 'meditation', tracksMovement: false, needsLocation: false },
];

// Legacy unscoped history cannot be attributed to a particular account.
const keyFor = (userId: string) => 'move-together.activity-history.v2:' + userId;

export async function loadActivityHistory(userId: string): Promise<ActivityRecord[]> {
  const stored = await AsyncStorage.getItem(keyFor(userId));
  return stored ? JSON.parse(stored) as ActivityRecord[] : [];
}

// Serialize local merges so a sync completing during a workout save cannot
// overwrite that workout. Only immutable records with distinct IDs are added.
let pending = Promise.resolve();
function merge(userId: string, records: ActivityRecord[]) {
  const task = pending.then(async () => {
    const history = await loadActivityHistory(userId);
    const byId = new Map(history.map(record => [record.id, record]));
    for (const record of records) byId.set(record.id, record);
    const updated = [...byId.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    await AsyncStorage.setItem(keyFor(userId), JSON.stringify(updated));
    return updated;
  });
  pending = task.then(() => {}, () => {});
  return task;
}

export function saveActivityRecord(userId: string, record: ActivityRecord) {
  return merge(userId, [record]);
}

export async function uploadActivities(userId: string, records: ActivityRecord[]) {
  if (!supabase || !records.length) return;
  const rows = records.map(activity => ({ user_id: userId, id: activity.id, activity }));
  const { error } = await supabase.from('workouts').upsert(rows, {
    onConflict: 'user_id,id', ignoreDuplicates: true,
  });
  if (error) throw error;
}

export async function syncActivities(userId: string) {
  if (!supabase) return loadActivityHistory(userId);
  const remote: ActivityRecord[] = [];
  const page = 100;
  for (let offset = 0; ; offset += page) {
    const { data, error } = await supabase.from('workouts').select('activity')
      .eq('user_id', userId).order('id').range(offset, offset + page - 1);
    if (error) throw error;
    for (const { activity } of data) {
      if (typeof activity?.startedAt === 'string' && ACTIVITY_OPTIONS.some(item => item.type === activity.type)) {
        remote.push(activity);
      }
    }
    if (data.length < page) break;
  }
  const merged = await merge(userId, remote);
  const synced = new Set(remote.map(record => record.id));
  await uploadActivities(userId, merged.filter(item => !synced.has(item.id)));
  return merged;
}
