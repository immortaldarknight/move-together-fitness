import React from 'react';
import { useEffect, useState } from 'react';
import { Alert, AppState, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Pedometer } from 'expo-sensors';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { MotionPressable } from './src/MotionPressable';
import BottomTabBar, { type BottomTab } from './src/BottomTabBar';
import { dayNumber, healthEarnings, rollingPoints, workoutEarnings, type Earnings } from './src/statPoints';
import { readHealthKitData } from './src/healthKit';
import type { HealthKitData } from './src/healthKit';
import ActivityScreen from './src/ActivityScreen';
import CoachScreen from './src/CoachScreen';
import ProfileScreen, { ProfileGate, type Profile } from './src/ProfileScreen';
import { AccountGate } from './src/AccountGate';
import { supabase } from './src/supabase';
import StatPointsGauge from './src/StatPointsGauge';
import { darkColors, darkStyles, metricShadows, ThemeProvider, useAppTheme } from './src/AppTheme';
import MonthActivityCalendar from './src/MonthActivityCalendar';
import { loadActivityHistory, saveActivityRecord, syncActivities, uploadActivities } from './src/activityHistory';
import type { ActivityRecord } from './src/activityHistory';

type StepState = 'not-connected' | 'loading' | 'connected' | 'unavailable' | 'denied' | 'error';
type HealthKitState = 'not-connected' | 'loading' | 'connected' | 'needs-build' | 'error';
type DaySteps = { date: Date; steps: number };
type DetailMetricKey = 'activeCalories' | 'distanceKm' | 'sleepHours';
const detailMetricInfo: Record<DetailMetricKey, { title: string; unit: string; label: string }> = {
  activeCalories: { title: 'Active calories', unit: 'kcal', label: 'calories burned' },
  distanceKm: { title: 'Distance', unit: 'km', label: 'distance walked or run' },
  sleepHours: { title: 'Sleep', unit: 'hrs', label: 'hours slept' },
};

function startOfToday() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return start;
}

function useToday() {
  const [today, setToday] = useState(startOfToday);
  useEffect(() => {
    const update = () => setToday(startOfToday());
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const timer = setTimeout(update, Math.max(1, tomorrow.getTime() - Date.now()));
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') update();
    });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [today]);
  return today;
}

function useTodaySteps() {
  const [steps, setSteps] = useState<number | null>(null);
  const [week, setWeek] = useState<DaySteps[]>([]);
  const [state, setState] = useState<StepState>('not-connected');

  const refreshSteps = async () => {
    try {
      const result = await Pedometer.getStepCountAsync(startOfToday(), new Date());
      setSteps(result.steps);
      setState('connected');
    } catch {
      setState('error');
    }
  };

  const refreshWeek = async () => {
    try {
      const today = startOfToday();
      const days = await Promise.all(Array.from({ length: 7 }, async (_, index) => {
        const date = new Date(today);
        date.setDate(today.getDate() - (6 - index));
        const end = new Date(date);
        end.setDate(date.getDate() + 1);
        if (index === 6) end.setTime(Date.now());
        const result = await Pedometer.getStepCountAsync(date, end);
        return { date, steps: result.steps };
      }));
      setWeek(days);
    } catch {
      setWeek([]);
    }
  };

  const connect = async () => {
    setState('loading');
    try {
      if (!(await Pedometer.isAvailableAsync())) {
        setState('unavailable');
        return;
      }
      const permission = await Pedometer.requestPermissionsAsync();
      if (permission.status !== 'granted') {
        setState('denied');
        return;
      }
      await refreshSteps();
      await refreshWeek();
    } catch {
      setState('error');
    }
  };

  useEffect(() => {
    if (state !== 'connected') return;
    const timer = setInterval(refreshSteps, 60_000);
    return () => clearInterval(timer);
  }, [state]);

  return { steps, week, state, connect };
}

type MetricProps = {
  label: string;
  value: string;
  unit: string;
  progress?: number;
  onPress?: () => void;
  columns: number;
  featured?: boolean;
  spanRow?: boolean;
};

function Metric({ label, value, unit, progress, onPress, columns, featured, spanRow }: MetricProps) {
  const { isDark } = useAppTheme();
  const full = columns === 1 || (columns === 2 && (featured || spanRow));
  return (
    <MotionPressable
      motion={full ? 'card' : 'button'}
      style={[
        styles.metricCard,
        columns === 3 && styles.metricThird,
        full && styles.metricFull,
        featured && styles.metricCardFeatured,
        isDark && styles.metricCardDark,
        isDark ? metricShadows.dark : metricShadows.light,
      ]}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <View pointerEvents="none" style={styles.metricGlass}>
        <BlurView intensity={18} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View style={[styles.metricTint, isDark && styles.metricTintDark]} />
      </View>
      <View style={[styles.metricContent, featured && styles.metricContentFeatured]}>
        <View style={styles.metricHeading}>
          <Text style={[styles.metricLabel, styles.metricLabelFlex, isDark && styles.secondaryDark]}>{label}</Text>
          {onPress && <Ionicons name="chevron-forward" size={17} color={isDark ? darkColors.accent : '#315D46'} accessibilityElementsHidden />}
        </View>
        <View style={styles.metricReading}>
          <Text style={[styles.metricValue, featured && styles.metricValueFeatured, isDark && styles.textDark]}>{value}</Text>
          <Text style={[styles.metricUnit, isDark && styles.secondaryDark]}>{unit}</Text>
        </View>
        {progress != null && (
          <View style={[styles.track, isDark && styles.trackDark]}>
            <View style={[styles.fill, isDark && styles.fillDark, { width: `${Math.min(progress, 100)}%` }]} />
          </View>
        )}
      </View>
    </MotionPressable>
  );
}

function StepsDetailScreen({
  steps,
  week,
  state,
  onBack,
  onConnect,
}: {
  steps: number | null;
  week: DaySteps[];
  state: StepState;
  onBack: () => void;
  onConnect: () => void;
}) {
  const { isDark } = useAppTheme();
  const maxSteps = week.length ? Math.max(...week.map((day) => day.steps)) : 0;
  const minSteps = week.length ? Math.min(...week.map((day) => day.steps)) : 0;
  const meanSteps = week.length ? Math.round(week.reduce((sum, day) => sum + day.steps, 0) / week.length) : 0;
  const firstSteps = week[0]?.steps ?? 0;
  const latestSteps = week[week.length - 1]?.steps ?? 0;
  const growth = firstSteps === 0 ? '—' : `${latestSteps - firstSteps >= 0 ? '+' : ''}${Math.round(((latestSteps - firstSteps) / firstSteps) * 100)}%`;
  const mood = meanSteps === 0
    ? { emoji: '🙂', title: 'Your step history is getting started', detail: 'A weekly comparison will appear as step data builds.' }
    : latestSteps >= meanSteps * 1.15
      ? { emoji: '😄', title: 'You’re above your weekly average', detail: `${Math.round(latestSteps - meanSteps).toLocaleString()} steps above your 7-day average.` }
      : latestSteps >= meanSteps * 0.85
        ? { emoji: '🙂', title: 'You’re close to your weekly average', detail: `Your 7-day average is ${meanSteps.toLocaleString()} steps per day.` }
        : { emoji: '😕', title: 'You’re below your weekly average so far', detail: `Today is still in progress. Your 7-day average is ${meanSteps.toLocaleString()} steps per day.` };

  return (
    <SafeAreaView style={[styles.safe, isDark && styles.safeDark]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <ScrollView contentContainerStyle={styles.detailPage}>
        <MotionPressable onPress={onBack} style={styles.backButton} accessibilityRole="button">
          <Text style={[styles.backText, isDark && styles.accentDark]}>‹  Home</Text>
        </MotionPressable>
        <Text style={[styles.eyebrow, isDark && styles.secondaryDark]}>ACTIVITY DETAIL</Text>
        <Text style={[styles.detailTitle, isDark && styles.textDark]}>Steps</Text>
        <Text style={[styles.detailSubtitle, isDark && styles.secondaryDark]}>Your movement over the last seven days</Text>

        <View style={styles.todayCard}>
          <Text style={[styles.metricLabel, styles.todayLabel]}>TODAY</Text>
          <Text style={styles.todaySteps}>{steps === null ? '—' : Math.round(steps).toLocaleString()}</Text>
          <Text style={styles.todayCaption}>steps · today is still in progress</Text>
        </View>

        {state === 'connected' && week.length > 0 && (
          <View style={[styles.moodCard, isDark && styles.surfaceDark]}>
            <Text style={styles.moodEmoji}>{mood.emoji}</Text>
            <View style={styles.moodCopy}>
              <Text style={[styles.moodTitle, isDark && styles.textDark]}>{mood.title}</Text>
              <Text style={[styles.moodDetail, isDark && styles.secondaryDark]}>{mood.detail}</Text>
            </View>
          </View>
        )}

        {state === 'connected' && week.length > 0 ? (
          <View style={[styles.chartCard, isDark && styles.surfaceDark]}>
            <Text style={[styles.chartTitle, isDark && styles.textDark]}>Daily steps</Text>
            <View style={styles.chart}>
              {week.map((day, index) => {
                const height = maxSteps === 0 ? 3 : Math.max(3, (day.steps / maxSteps) * 112);
                return <View key={day.date.toISOString()} style={styles.chartColumn}>
                  <Text style={[styles.barValue, isDark && styles.secondaryDark]}>{day.steps >= 1000 ? `${(day.steps / 1000).toFixed(1)}k` : day.steps}</Text>
                  <View style={[styles.barTrack, isDark && styles.trackDark]}><View style={[styles.bar, isDark && styles.fillDark, { height }]} /></View>
                  <Text style={[styles.barLabel, isDark && styles.secondaryDark]}>{index === 6 ? 'Today' : day.date.toLocaleDateString(undefined, { weekday: 'short' })}</Text>
                </View>;
              })}
            </View>
            <Text style={[styles.chartFootnote, isDark && styles.secondaryDark]}>Today’s count may increase as you move.</Text>
            <View style={[styles.statGrid, isDark && styles.statGridDark]}>
              <View style={styles.statItem}><Text style={[styles.statLabel, isDark && styles.secondaryDark]}>MAX</Text><Text style={[styles.statValue, isDark && styles.textDark]}>{maxSteps.toLocaleString()}</Text></View>
              <View style={styles.statItem}><Text style={[styles.statLabel, isDark && styles.secondaryDark]}>MIN</Text><Text style={[styles.statValue, isDark && styles.textDark]}>{minSteps.toLocaleString()}</Text></View>
              <View style={styles.statItem}><Text style={[styles.statLabel, isDark && styles.secondaryDark]}>MEAN</Text><Text style={[styles.statValue, isDark && styles.textDark]}>{meanSteps.toLocaleString()}</Text></View>
              <View style={styles.statItem}><Text style={[styles.statLabel, isDark && styles.secondaryDark]}>CHANGE</Text><Text style={[styles.statValue, isDark && styles.textDark]}>{growth}</Text></View>
            </View>
            <Text style={[styles.changeFootnote, isDark && styles.secondaryDark]}>Change compares the first day with today.</Text>
          </View>
        ) : (
          <View style={[styles.connectCard, isDark && styles.surfaceDark]}>
            <Text style={[styles.connectTitle, isDark && styles.textDark]}>{state === 'denied' ? 'Step access is off' : state === 'unavailable' ? 'Step counter unavailable' : 'Connect iPhone steps'}</Text>
            <Text style={[styles.connectCopy, isDark && styles.secondaryDark]}>Allow motion access to load your daily counts and build the seven-day graph.</Text>
            <MotionPressable style={styles.connectButton} onPress={onConnect} disabled={state === 'loading'}>
              <Text style={styles.connectButtonText}>{state === 'loading' ? 'Connecting…' : state === 'denied' ? 'Try again' : 'Allow step access'}</Text>
            </MotionPressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function HealthMetricDetailScreen({
  metric,
  data,
  state,
  onBack,
  onConnect,
}: {
  metric: DetailMetricKey;
  data: HealthKitData | null;
  state: HealthKitState;
  onBack: () => void;
  onConnect: () => void;
}) {
  const { isDark } = useAppTheme();
  const info = detailMetricInfo[metric];
  const days = data?.days.slice(-7) ?? [];
  const values = days.map((day) => day[metric]);
  const availableValues = values.filter((value): value is number => value !== null);
  const latestValue = values[values.length - 1] ?? null;
  const mean = availableValues.length ? availableValues.reduce((sum, value) => sum + value, 0) / availableValues.length : null;
  const max = availableValues.length ? Math.max(...availableValues) : null;
  const min = availableValues.length ? Math.min(...availableValues) : null;
  const firstValue = values.find((value) => value !== null) ?? null;
  const lastValue = [...values].reverse().find((value) => value !== null) ?? null;
  const formatValue = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: metric === 'distanceKm' || metric === 'sleepHours' ? 1 : 0 });
  const change = firstValue === null || lastValue === null || firstValue === 0
    ? '—'
    : `${lastValue - firstValue >= 0 ? '+' : ''}${Math.round(((lastValue - firstValue) / firstValue) * 100)}%`;
  const mood = latestValue === null || mean === null || mean === 0
    ? { emoji: '🙂', title: 'Your history is getting started', detail: `Apple Health can show your weekly ${info.label} here.` }
    : latestValue >= mean * 1.15
      ? { emoji: '😄', title: `You’re above your weekly ${info.title.toLowerCase()} average`, detail: `${formatValue(latestValue - mean)} ${info.unit} above your daily average.` }
      : latestValue >= mean * 0.85
        ? { emoji: '🙂', title: `You’re close to your weekly ${info.title.toLowerCase()} average`, detail: `Your average is ${formatValue(mean)} ${info.unit} per day.` }
        : { emoji: '😕', title: `You’re below your weekly ${info.title.toLowerCase()} average so far`, detail: metric === 'sleepHours' ? `Last night was below your 7-day average of ${formatValue(mean)} hours.` : `Today is still in progress. Your average is ${formatValue(mean)} ${info.unit} per day.` };

  return (
    <SafeAreaView style={[styles.safe, isDark && styles.safeDark]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <ScrollView contentContainerStyle={styles.detailPage}>
        <MotionPressable onPress={onBack} style={styles.backButton} accessibilityRole="button"><Text style={[styles.backText, isDark && styles.accentDark]}>‹  Home</Text></MotionPressable>
        <Text style={[styles.eyebrow, isDark && styles.secondaryDark]}>ACTIVITY DETAIL</Text>
        <Text style={[styles.detailTitle, isDark && styles.textDark]}>{info.title}</Text>
        <Text style={[styles.detailSubtitle, isDark && styles.secondaryDark]}>Your {info.label} over the last seven days</Text>

        <View style={styles.todayCard}>
          <Text style={[styles.metricLabel, styles.todayLabel]}>{metric === 'sleepHours' ? 'LAST NIGHT' : 'TODAY'}</Text>
          <Text style={styles.todaySteps}>{latestValue === null ? '—' : formatValue(latestValue)}</Text>
          <Text style={styles.todayCaption}>{metric === 'sleepHours' ? 'hours asleep' : `${info.unit} · today is still in progress`}</Text>
        </View>

        {state === 'connected' && availableValues.length > 0 ? (
          <>
            <View style={[styles.moodCard, isDark && styles.surfaceDark]}>
              <Text style={styles.moodEmoji}>{mood.emoji}</Text>
              <View style={styles.moodCopy}><Text style={[styles.moodTitle, isDark && styles.textDark]}>{mood.title}</Text><Text style={[styles.moodDetail, isDark && styles.secondaryDark]}>{mood.detail}</Text></View>
            </View>
            <View style={[styles.chartCard, isDark && styles.surfaceDark]}>
              <Text style={[styles.chartTitle, isDark && styles.textDark]}>Daily {info.title.toLowerCase()}</Text>
              <View style={styles.chart}>
                {days.map((day, index) => {
                  const value = day[metric];
                  const height = value === null || max === null || max === 0 ? 3 : Math.max(3, (value / max) * 112);
                  return <View key={day.date.toISOString()} style={styles.chartColumn}>
                    <Text style={[styles.barValue, isDark && styles.secondaryDark]}>{value === null ? '—' : value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value.toFixed(metric === 'distanceKm' || metric === 'sleepHours' ? 1 : 0)}</Text>
                    <View style={[styles.barTrack, isDark && styles.trackDark]}><View style={[styles.bar, isDark && styles.fillDark, { height }]} /></View>
                    <Text style={[styles.barLabel, isDark && styles.secondaryDark]}>{index === days.length - 1 ? 'Today' : day.date.toLocaleDateString(undefined, { weekday: 'short' })}</Text>
                  </View>;
                })}
              </View>
              <Text style={[styles.chartFootnote, isDark && styles.secondaryDark]}>Today’s value may change as the day continues.</Text>
              <View style={[styles.statGrid, isDark && styles.statGridDark]}>
                <View style={styles.statItem}><Text style={[styles.statLabel, isDark && styles.secondaryDark]}>MAX</Text><Text style={[styles.statValue, isDark && styles.textDark]}>{max === null ? '—' : formatValue(max)}</Text></View>
                <View style={styles.statItem}><Text style={[styles.statLabel, isDark && styles.secondaryDark]}>MIN</Text><Text style={[styles.statValue, isDark && styles.textDark]}>{min === null ? '—' : formatValue(min)}</Text></View>
                <View style={styles.statItem}><Text style={[styles.statLabel, isDark && styles.secondaryDark]}>MEAN</Text><Text style={[styles.statValue, isDark && styles.textDark]}>{mean === null ? '—' : formatValue(mean)}</Text></View>
                <View style={styles.statItem}><Text style={[styles.statLabel, isDark && styles.secondaryDark]}>CHANGE</Text><Text style={[styles.statValue, isDark && styles.textDark]}>{change}</Text></View>
              </View>
              <Text style={[styles.changeFootnote, isDark && styles.secondaryDark]}>Change compares the first and latest available days. Units: {info.unit}.</Text>
            </View>
          </>
        ) : (
          <View style={[styles.connectCard, isDark && styles.surfaceDark]}>
            <Text style={[styles.connectTitle, isDark && styles.textDark]}>{state === 'needs-build' ? 'HealthKit needs a development build' : state === 'error' ? 'Could not read Apple Health' : 'Connect Apple Health'}</Text>
            <Text style={[styles.connectCopy, isDark && styles.secondaryDark]}>{state === 'needs-build' ? 'Expo Go cannot load HealthKit. This metric needs an iOS development build.' : `Allow Apple Health to share ${info.label} so the weekly graph can be calculated.`}</Text>
            {state !== 'needs-build' && <MotionPressable style={styles.connectButton} onPress={onConnect} disabled={state === 'loading'}><Text style={styles.connectButtonText}>{state === 'loading' ? 'Connecting…' : state === 'error' ? 'Try again' : 'Connect Apple Health'}</Text></MotionPressable>}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AccountGate>{session => (
        <ThemeProvider userId={session.user.id}>
          <ProfileGate session={session}>{account => <AppContent {...account} />}</ProfileGate>
        </ThemeProvider>
      )}</AccountGate>
    </SafeAreaProvider>
  );
}

function useEarnings(history: ActivityRecord[], health: HealthKitData | null, userId: string) {
  const earningsKey = 'move-together.health-earnings.v1:' + userId;
  const [saved, setSaved] = useState<Earnings | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(earningsKey).then(value => {
      setSaved(value ? JSON.parse(value) : {});
    }).catch(() => setSaved({}));
  }, []);
  useEffect(() => {
    if (!health || !saved) return;
    const updated = healthEarnings(health.days, saved);
    if (Object.keys(updated).every(key => updated[Number(key)] === saved[Number(key)])) return;
    setSaved(updated);
    void AsyncStorage.setItem(earningsKey, JSON.stringify(updated)).catch(() => {});
  }, [health, saved]);
  const local = React.useMemo(() => workoutEarnings(history), [history]);
  const partial = !saved || Object.keys(saved).length === 0;
  return { ledger: partial ? local : saved, partial };
}

function mergeHistory(current: ActivityRecord[], incoming: ActivityRecord[]) {
  const byId = new Map([...current, ...incoming].map(item => [item.id, item]));
  return [...byId.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

function AppContent({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const { isDark } = useAppTheme();
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const wideLayout = screenWidth >= 760;
  const availableWidth = (Math.min(900, screenWidth) - 44) / Math.max(1, fontScale);
  const metricColumns = wideLayout && availableWidth >= 540 ? 3 : availableWidth >= 324 ? 2 : 1;
  const [activeTab, setActiveTab] = useState<BottomTab>('Home');
  const [activityHistory, setActivityHistory] = useState<ActivityRecord[]>([]);
  const today = useToday();
  const todayHeading = today.toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric',
  }).toUpperCase();
  const monthHistory = React.useMemo(() => activityHistory.filter(record => {
    const start = new Date(record.startedAt);
    return start.getFullYear() === today.getFullYear() && start.getMonth() === today.getMonth();
  }), [activityHistory, today]);
  const { steps, week, state, connect } = useTodaySteps();
  const [showStepsDetail, setShowStepsDetail] = useState(false);
  const [showCoach, setShowCoach] = useState(false);
  const [selectedMetric, setSelectedMetric] = useState<DetailMetricKey | null>(null);
  const [healthKitState, setHealthKitState] = useState<HealthKitState>('not-connected');
  const [healthData, setHealthData] = useState<HealthKitData | null>(null);
  useEffect(() => {
    let live = true;
    let syncing = false;
    const sync = async () => {
      if (syncing) return;
      syncing = true;
      try {
        const merged = await syncActivities(profile.id);
        if (live) setActivityHistory(current => mergeHistory(current, merged));
      } catch {
        // Keep the local account cache and retry on the next foreground event.
      } finally { syncing = false; }
    };
    void loadActivityHistory(profile.id).then(history => {
      if (live) setActivityHistory(current => mergeHistory(current, history));
    }).catch(() => {}).finally(() => { if (live) void sync(); });
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void sync(); });
    return () => { live = false; listener.remove(); };
  }, [profile.id]);
  const todayHealth = healthData?.days.find(day => day.date.getTime() === today.getTime());
  const displayedSteps = todayHealth?.steps ?? steps;
  const stepsLabel = displayedSteps === null ? '—' : Math.round(displayedSteps).toLocaleString();
  const stepProgress = displayedSteps === null ? 0 : Math.min(100, (displayedSteps / 10_000) * 100);
  const { ledger, partial } = useEarnings(activityHistory, healthData, profile.id);
  const weekScore = rollingPoints(ledger, dayNumber(today));
  const score = weekScore.points;
  useEffect(() => {
    if (!supabase || partial || score == null || profile.stat_points === score) return;
    void supabase.from('profiles').update({ stat_points: score }).eq('id', profile.id);
  }, [profile.id, profile.stat_points, score, partial]);
  const connected = healthKitState === 'connected';

  useEffect(() => {
    if (Constants.appOwnership === 'expo' || (!connected && (partial || healthKitState !== 'not-connected'))) return;
    let active = true;
    const refresh = () => {
      void readHealthKitData(false).then(data => {
        if (active) {
          setHealthData(data);
          setHealthKitState('connected');
        }
      }).catch(() => {});
    };
    const timer = setInterval(refresh, 5 * 60_000);
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    if (!todayHealth) refresh();
    return () => { active = false; clearInterval(timer); listener.remove(); };
  }, [healthKitState, partial, today.getTime()]);

  const connectHealthKit = async () => {
    if (Constants.appOwnership === 'expo') {
      setHealthKitState('needs-build');
      return;
    }
    setHealthKitState('loading');
    try {
      const data = await readHealthKitData();
      setHealthData(data);
      setHealthKitState('connected');
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const lowerMessage = message.toLowerCase();
      setHealthKitState(lowerMessage.includes('native') || lowerMessage.includes('nitro') || lowerMessage.includes('turbomodule') ? 'needs-build' : 'error');
    }
  };

  const saveActivity = async (record: ActivityRecord) => {
    try {
      const updated = await saveActivityRecord(profile.id, record);
      setActivityHistory(current => mergeHistory(current, updated));
    } catch {
      Alert.alert('Workout could not be saved on this phone.');
      return;
    }
    try {
      await uploadActivities(profile.id, [record]);
    } catch {
      Alert.alert('Workout saved on this phone', 'Cloud backup will retry when you reopen the app.');
    }
  };
  const handleTabPress = (tab: BottomTab) => {
    if (tab === 'Home' || tab === 'Activity' || tab === 'Profile') setActiveTab(tab);
  };

  if (activeTab === 'Profile') {
    return <ProfileScreen score={score} partial={partial} onTabPress={handleTabPress}
      profile={profile} onSaved={onSaved} />;
  }

  if (activeTab === 'Activity') {
    return <ActivityScreen history={monthHistory} today={today} onSave={saveActivity} activeTab="Activity" onTabPress={handleTabPress} />;
  }

  if (showCoach) {
    return <CoachScreen
      metrics={{
        statPoints: partial ? null : score,
        steps: displayedSteps,
        activeCalories: todayHealth?.activeCalories ?? null,
        distanceKm: todayHealth?.distanceKm ?? null,
      }}
      onBack={() => setShowCoach(false)}
    />;
  }

  if (showStepsDetail) {
    return <StepsDetailScreen steps={steps} week={week} state={state} onBack={() => setShowStepsDetail(false)} onConnect={connect} />;
  }
  if (selectedMetric) {
    return <HealthMetricDetailScreen metric={selectedMetric} data={healthData} state={healthKitState} onBack={() => setSelectedMetric(null)} onConnect={connectHealthKit} />;
  }

  return (
    <SafeAreaView style={[styles.safe, isDark && styles.safeDark]} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <ScrollView contentContainerStyle={[styles.page, wideLayout && styles.pageWide]}>
          <View style={styles.header}>
          <View><Text style={[styles.eyebrow, isDark && styles.secondaryDark]}>{todayHeading}</Text><Text style={[styles.title, isDark && styles.textDark]}>Your day</Text></View>
        </View>

        <View style={styles.scoreCard}>
          <View style={styles.scoreTop}><Text style={styles.cardEyebrow}>LAST 7 DAYS</Text><Text style={styles.demoTag}>{score === null ? 'Waiting for data' : partial ? 'Workout subtotal' : connected ? 'Apple Health' : 'Last sync'}</Text></View>
          <StatPointsGauge value={score} light />
          <Text style={styles.scoreHint}>{score === null
            ? 'Record a walk or connect Apple Health to start earning points.'
            : `${weekScore.earned} earned today · ${weekScore.expired} expired\n${weekScore.expiresTomorrow} expire tomorrow`}</Text>
          {partial && score != null && <Text style={styles.scoreHint}>Workout steps and distance only. Connect Apple Health for full Stat Points.</Text>}
        </View>

        <MotionPressable motion="card" style={[styles.coachCard, isDark && styles.coachCardDark]} onPress={() => setShowCoach(true)} accessibilityRole="button">
          <View style={styles.coachIcon}><Ionicons name="sparkles" size={19} color="#315D46" /></View>
          <View style={styles.coachCopy}><Text style={[styles.coachTitle, isDark && styles.textDark]}>Your fitness coach</Text><Text style={[styles.coachSubtitle, isDark && styles.secondaryDark]}>Get Stat Points tips or plan a gym routine</Text></View>
          <Ionicons name="chevron-forward" size={19} color={isDark ? darkColors.accent : '#567360'} />
        </MotionPressable>

        <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, isDark && styles.textDark]}>Activity today</Text><Text style={[styles.sectionLink, isDark && styles.accentDark]}>iPhone steps</Text></View>
        <View style={styles.metrics}>
          <Metric columns={metricColumns} featured label="Steps" value={stepsLabel} unit="steps" progress={stepProgress} onPress={() => setShowStepsDetail(true)} />
          <Metric columns={metricColumns} label="Active calories" value={todayHealth?.activeCalories == null ? '—' : Math.round(todayHealth.activeCalories).toLocaleString()} unit={todayHealth?.activeCalories == null ? 'HealthKit needed' : 'kcal'} progress={todayHealth?.activeCalories == null ? 0 : Math.min(100, todayHealth.activeCalories / 6)} onPress={() => setSelectedMetric('activeCalories')} />
          <Metric columns={metricColumns} label="Distance" value={todayHealth?.distanceKm == null ? '—' : todayHealth.distanceKm.toFixed(1)} unit={todayHealth?.distanceKm == null ? 'HealthKit needed' : 'km'} progress={todayHealth?.distanceKm == null ? 0 : todayHealth.distanceKm / 8 * 100} onPress={() => setSelectedMetric('distanceKm')} />
          <Metric columns={metricColumns} spanRow label="Sleep" value={todayHealth?.sleepHours == null ? '—' : todayHealth.sleepHours.toFixed(1)} unit={todayHealth?.sleepHours == null ? 'HealthKit needed' : 'hrs'} progress={todayHealth?.sleepHours == null ? 0 : Math.min(100, todayHealth.sleepHours / 8 * 100)} onPress={() => setSelectedMetric('sleepHours')} />
          <Metric columns={metricColumns} label="Weight" value={healthData?.weightKg == null ? '—' : healthData.weightKg.toFixed(1)} unit={healthData?.weightKg == null ? 'HealthKit needed' : 'kg'} />
          <Metric columns={metricColumns} label="Height" value={healthData?.heightCm == null ? '—' : Math.round(healthData.heightCm).toString()} unit={healthData?.heightCm == null ? 'HealthKit needed' : 'cm'} />
        </View>

        {healthKitState !== 'connected' && (
          <View style={[styles.connectCard, isDark && styles.surfaceDark]}>
            <Text style={[styles.connectTitle, isDark && styles.textDark]}>{healthKitState === 'needs-build' ? 'HealthKit needs a development build' : healthKitState === 'error' ? 'Could not read Apple Health' : 'Connect Apple Health'}</Text>
            <Text style={[styles.connectCopy, isDark && styles.secondaryDark]}>{healthKitState === 'needs-build' ? 'Expo Go cannot load HealthKit. The native integration is configured, but needs an iOS development build.' : 'Read steps, active calories, walking distance, height, and weight from Apple Health. You choose which data to allow.'}</Text>
            {healthKitState !== 'needs-build' && <MotionPressable style={styles.connectButton} onPress={connectHealthKit} disabled={healthKitState === 'loading'}>
              <Text style={styles.connectButtonText}>{healthKitState === 'loading' ? 'Connecting…' : healthKitState === 'error' ? 'Try again' : 'Connect Apple Health'}</Text>
            </MotionPressable>}
          </View>
        )}

        {state !== 'connected' && (
          <View style={[styles.connectCard, isDark && styles.surfaceDark]}>
            <Text style={[styles.connectTitle, isDark && styles.textDark]}>{state === 'denied' ? 'Step access is off' : state === 'unavailable' ? 'Step counter unavailable' : state === 'error' ? 'Could not read steps' : 'Connect iPhone steps'}</Text>
            <Text style={[styles.connectCopy, isDark && styles.secondaryDark]}>We’ll ask iOS for permission to read today’s step count. This does not connect Apple Watch health data.</Text>
            <MotionPressable style={styles.connectButton} onPress={connect} disabled={state === 'loading'}>
              <Text style={styles.connectButtonText}>{state === 'loading' ? 'Connecting…' : state === 'denied' ? 'Try again' : 'Allow step access'}</Text>
            </MotionPressable>
          </View>
        )}

        <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, isDark && styles.textDark]}>Activity calendar</Text><Text style={[styles.sectionLink, isDark && styles.accentDark]}>{monthHistory.length} logged</Text></View>
        <MonthActivityCalendar key={today.getMonth()} history={activityHistory} current={today} ledger={ledger} partial={partial} />
        <Text style={[styles.note, isDark && styles.secondaryDark]}>Step counts can come from iPhone motion data. Apple Health may also provide activity and body measurements after the native build is installed.</Text>
      </ScrollView>
      <BottomTabBar activeTab="Home" onTabPress={handleTabPress} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F2F5F2' },
  ...darkStyles,
  page: { padding: 22, paddingBottom: 112 },
  pageWide: { width: '100%', maxWidth: 900, alignSelf: 'center' },
  detailPage: { padding: 22, paddingBottom: 112 },
  backButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingRight: 14, marginBottom: 18 },
  backText: { color: '#315D46', fontSize: 15, fontWeight: '600' },
  detailTitle: { color: '#1D2D28', fontSize: 32, fontWeight: '700', marginTop: 5 },
  detailSubtitle: { color: '#53675A', fontSize: 15, marginTop: 5 },
  todayCard: { backgroundColor: '#193C35', borderRadius: 16, padding: 22, marginTop: 22 },
  todayLabel: { color: '#D4E2D9' },
  todaySteps: { color: '#FFFFFF', fontSize: 46, fontWeight: '700', marginTop: 10 },
  todayCaption: { color: '#D0E0D6', fontSize: 14, marginTop: 4 },
  moodCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#E5EFE7', borderRadius: 16, padding: 16, marginTop: 12 },
  moodEmoji: { fontSize: 34, marginRight: 12 },
  moodCopy: { flex: 1 },
  moodTitle: { color: '#254737', fontSize: 15, fontWeight: '700' },
  moodDetail: { color: '#53695B', fontSize: 13, lineHeight: 19, marginTop: 4 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, marginBottom: 22 },
  eyebrow: { color: '#64746B', fontSize: 12, fontWeight: '700', letterSpacing: 1.05 },
  title: { color: '#1D2D28', fontSize: 32, fontWeight: '700', marginTop: 5 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#E4EBE5', borderWidth: 1, borderColor: '#D4DED5', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#315D46', fontSize: 18, fontWeight: '700' },
  scoreCard: { backgroundColor: '#193C35', borderRadius: 16, padding: 23, marginBottom: 26 },
  scoreTop: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between', alignItems: 'center' },
  cardEyebrow: { color: '#D4E2D9', fontSize: 12, letterSpacing: 0.8, fontWeight: '700' },
  demoTag: { color: '#274332', backgroundColor: '#C6DFC9', overflow: 'hidden', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5, fontSize: 10, fontWeight: '700' },
  score: { color: '#FFFFFF', fontSize: 50, fontWeight: '700', marginTop: 16 },
  scoreMax: { color: '#BBD0C2', fontSize: 16, fontWeight: '500' },
  scoreTrack: { height: 7, borderRadius: 4, backgroundColor: '#426157', marginTop: 14 },
  scoreFill: { height: 7, borderRadius: 4, backgroundColor: '#A8D6AE' },
  scoreHint: { color: '#D4E2D9', fontSize: 14, lineHeight: 20, marginTop: 12 },
  coachCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, marginTop: -13, marginBottom: 25, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.70)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.98)', borderBottomColor: '#D6E1D8', shadowColor: '#254234', shadowOpacity: 0.11, shadowRadius: 11, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  coachCardDark: { backgroundColor: '#263930', borderColor: '#344B3C', borderBottomColor: '#405747' },
  coachIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#E5EFE7', alignItems: 'center', justifyContent: 'center' },
  coachCopy: { flex: 1 },
  coachTitle: { color: '#24342D', fontSize: 15, fontWeight: '700' },
  coachSubtitle: { color: '#53675A', fontSize: 12, marginTop: 3 },
  connectCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginTop: 14, marginBottom: 24, borderWidth: 1, borderColor: '#E0E7E1' },
  connectTitle: { color: '#24342D', fontSize: 16, fontWeight: '700' },
  connectCopy: { color: '#53675A', fontSize: 14, lineHeight: 20, marginTop: 7 },
  connectButton: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', backgroundColor: '#315D46', borderRadius: 12, paddingHorizontal: 17, marginTop: 14 },
  connectButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  sectionHeading: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { color: '#24342D', fontSize: 19, fontWeight: '700' },
  sectionLink: { color: '#315D46', fontSize: 13, fontWeight: '600' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16, marginBottom: 14 },
  metricCard: {
    width: '48%', minHeight: 112, borderRadius: 16, backgroundColor: 'rgba(249,252,250,0.78)',
    borderWidth: 1, borderColor: '#DCE7DF', borderTopColor: '#FFFFFF', borderBottomColor: '#CBDCD0',
  },
  metricCardDark: { backgroundColor: 'rgba(45,68,56,0.8)', borderColor: '#496455', borderTopColor: '#658473', borderBottomColor: '#344F41' },
  metricThird: { width: '32%' },
  metricFull: { width: '100%' },
  metricCardFeatured: { minHeight: 132, backgroundColor: 'rgba(222,243,229,0.84)' },
  metricGlass: { ...StyleSheet.absoluteFill, borderRadius: 15, overflow: 'hidden' },
  metricTint: { flex: 1, backgroundColor: 'rgba(255,255,255,0.36)', borderTopWidth: 1, borderTopColor: '#FFFFFF', borderRadius: 15 },
  metricTintDark: { backgroundColor: 'rgba(46,71,59,0.82)', borderTopColor: 'rgba(226,255,236,0.16)' },
  metricContent: { padding: 14, flex: 1, justifyContent: 'space-between' },
  metricContentFeatured: { padding: 18 },
  metricLabel: { color: '#506457', fontSize: 13, fontWeight: '600' },
  metricLabelFlex: { flex: 1, marginRight: 3 },
  metricHeading: { minHeight: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metricReading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 5, marginTop: 8 },
  metricValue: { color: '#1F3029', fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
  metricValueFeatured: { fontSize: 32 },
  metricUnit: { color: '#506457', fontSize: 12, fontWeight: '500', flexShrink: 1 },
  track: { height: 5, borderRadius: 4, backgroundColor: '#DDE8E0', marginTop: 14 },
  trackDark: { backgroundColor: '#496355' },
  fill: { height: 5, borderRadius: 4, backgroundColor: '#42805C' },
  fillDark: { backgroundColor: '#98E5AF' },
  weekCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, flexDirection: 'row', justifyContent: 'space-between', borderWidth: 1, borderColor: '#E1E8E1' },
  weekEmpty: { color: '#53675A', fontSize: 14, lineHeight: 20 },
  chartCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginTop: 16, borderWidth: 1, borderColor: '#E1E8E1' },
  chartTitle: { color: '#24342D', fontSize: 18, fontWeight: '700' },
  chart: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', minHeight: 154, marginTop: 14 },
  chartColumn: { alignItems: 'center', justifyContent: 'flex-end', flex: 1 },
  barValue: { color: '#53675A', fontSize: 10, marginBottom: 4 },
  barTrack: { height: 112, width: 20, justifyContent: 'flex-end', backgroundColor: '#E6ECE6', borderRadius: 8, overflow: 'hidden' },
  bar: { width: '100%', backgroundColor: '#48865D', borderRadius: 8 },
  barLabel: { color: '#53675A', fontSize: 10, marginTop: 5 },
  chartFootnote: { color: '#596C60', fontSize: 12, marginTop: 8 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#E8EDE8' },
  statGridDark: { borderTopColor: darkColors.border },
  statItem: { flexGrow: 1, flexBasis: '25%', minWidth: 58, alignItems: 'center' },
  statLabel: { color: '#596C60', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  statValue: { color: '#24342D', fontSize: 13, fontWeight: '700', marginTop: 5 },
  changeFootnote: { color: '#596C60', fontSize: 12, marginTop: 10, textAlign: 'center' },
  note: { color: '#596C60', fontSize: 12, lineHeight: 18, marginTop: 14 },
});
