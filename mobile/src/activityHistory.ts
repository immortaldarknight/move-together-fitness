import AsyncStorage from '@react-native-async-storage/async-storage';

export type ActivityType = 'walking' | 'jogging' | 'running' | 'cycling' | 'yoga' | 'strength' | 'meditating';

export type ActivityRecord = {
  id: string;
  type: ActivityType;
  startedAt: string;
  durationSeconds: number;
  steps: number | null;
  distanceKm: number | null;
  averageSpeedKmh: number | null;
};

export const ACTIVITY_OPTIONS: { type: ActivityType; label: string; icon: string; tracksMovement: boolean; needsLocation: boolean }[] = [
  { type: 'walking', label: 'Walking', icon: '🚶', tracksMovement: true, needsLocation: true },
  { type: 'jogging', label: 'Jogging', icon: '🏃', tracksMovement: true, needsLocation: true },
  { type: 'running', label: 'Running', icon: '🏃‍♀️', tracksMovement: true, needsLocation: true },
  { type: 'cycling', label: 'Cycling', icon: '🚴', tracksMovement: false, needsLocation: true },
  { type: 'yoga', label: 'Yoga', icon: '🧘', tracksMovement: false, needsLocation: false },
  { type: 'strength', label: 'Strength', icon: '🏋️', tracksMovement: false, needsLocation: false },
  { type: 'meditating', label: 'Meditating', icon: '🪷', tracksMovement: false, needsLocation: false },
];

const STORAGE_KEY = 'move-together.activity-history.v1';

export async function loadActivityHistory(): Promise<ActivityRecord[]> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) as ActivityRecord[] : [];
  } catch {
    return [];
  }
}

export async function saveActivityRecord(record: ActivityRecord): Promise<ActivityRecord[]> {
  const history = await loadActivityHistory();
  const updated = [record, ...history].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}
