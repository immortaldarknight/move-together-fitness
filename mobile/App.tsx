import React from 'react';
import { useEffect, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Pedometer } from 'expo-sensors';
import Constants from 'expo-constants';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { MotionPressable } from './src/MotionPressable';
import BottomTabBar, { type BottomTab } from './src/BottomTabBar';
import { calculateStatPoints } from './src/statPoints';
import { readHealthKitData } from './src/healthKit';
import type { HealthKitData } from './src/healthKit';
import ActivityScreen from './src/ActivityScreen';
import CoachScreen from './src/CoachScreen';
import ProfileScreen from './src/ProfileScreen';
import StatPointsGauge from './src/StatPointsGauge';
import { ThemeProvider, useAppTheme } from './src/AppTheme';
import { ACTIVITY_OPTIONS, loadActivityHistory, saveActivityRecord } from './src/activityHistory';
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

const todayHeading = new Date().toLocaleDateString(undefined, {
  weekday: 'long', month: 'long', day: 'numeric',
}).toUpperCase();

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

function Metric({ label, value, unit, progress, onPress, wide, featured = false, isDark }: { label: string; value: string; unit: string; progress: number; onPress?: () => void; wide: boolean; featured?: boolean; isDark: boolean }) {
  return (
    <MotionPressable style={[styles.metricCard, wide && styles.metricCardWide, featured && styles.metricCardFeatured, isDark && styles.metricCardDark]} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
      <BlurView intensity={22} tint={isDark ? 'dark' : 'light'} style={styles.metricGlass} />
      <View pointerEvents="none" style={[styles.metricGlassHighlight, isDark && styles.metricGlassHighlightDark]} />
      <View style={[styles.metricContent, featured && styles.metricContentFeatured]}>
        <View style={styles.metricHeading}>
          <Text style={[styles.metricLabel, styles.metricLabelFlex, isDark && styles.secondaryDark]} numberOfLines={1}>{label}</Text>
          {onPress && <Ionicons name="chevron-forward" size={20} color="#315D46" accessibilityElementsHidden />}
        </View>
        <Text style={[styles.metricValue, featured && styles.metricValueFeatured, isDark && styles.textDark]}>{value}<Text style={[styles.metricUnit, isDark && styles.secondaryDark]}> {unit}</Text></Text>
        <View style={styles.track}><View style={[styles.fill, { width: `${Math.min(progress, 100)}%` }]} /></View>
      </View>
    </MotionPressable>
  );
}

function MonthActivityCalendar({ history, isDark }: { history: ActivityRecord[]; isDark: boolean }) {
  const current = new Date();
  const first = new Date(current.getFullYear(), current.getMonth(), 1);
  const daysInMonth = new Date(current.getFullYear(), current.getMonth() + 1, 0).getDate();
  const cells = [...Array(first.getDay()).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)];
  const activitiesByDay = new Map<string, ActivityRecord[]>();
  history.forEach((record) => {
    const date = new Date(record.startedAt);
    if (date.getFullYear() !== current.getFullYear() || date.getMonth() !== current.getMonth()) return;
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    activitiesByDay.set(key, [...(activitiesByDay.get(key) ?? []), record]);
  });

  return (
    <View style={[styles.calendarCard, isDark && styles.surfaceDark]}>
      <Text style={[styles.calendarMonth, isDark && styles.textDark]}>{current.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
      <View style={styles.calendarGrid}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, index) => <Text key={`${day}-${index}`} style={styles.calendarWeekday}>{day}</Text>)}
        {cells.map((day, index) => {
          if (day === null) return <View key={`empty-${index}`} style={styles.calendarDay} />;
          const key = `${current.getFullYear()}-${current.getMonth()}-${day}`;
          const items = activitiesByDay.get(key) ?? [];
          return <View key={key} style={[styles.calendarDay, day === current.getDate() && styles.calendarToday]}>
            <Text style={[styles.calendarDate, isDark && styles.secondaryDark]}>{day}</Text>
            <View style={styles.calendarIcons}>{[...new Set(items.map((item) => item.type))].slice(0, 3).map((type) => <Text key={type} style={styles.calendarIcon}>{ACTIVITY_OPTIONS.find((option) => option.type === type)?.icon}</Text>)}</View>
          </View>;
        })}
      </View>
    </View>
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
          <Text style={styles.backText}>‹  Home</Text>
        </MotionPressable>
        <Text style={[styles.eyebrow, isDark && styles.secondaryDark]}>ACTIVITY DETAIL</Text>
        <Text style={[styles.detailTitle, isDark && styles.textDark]}>Steps</Text>
        <Text style={[styles.detailSubtitle, isDark && styles.secondaryDark]}>Your movement over the last seven days</Text>

        <View style={styles.todayCard}>
          <Text style={styles.metricLabel}>TODAY</Text>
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
                  <View style={styles.barTrack}><View style={[styles.bar, { height }]} /></View>
                  <Text style={[styles.barLabel, isDark && styles.secondaryDark]}>{index === 6 ? 'Today' : day.date.toLocaleDateString(undefined, { weekday: 'short' })}</Text>
                </View>;
              })}
            </View>
            <Text style={styles.chartFootnote}>Today’s count may increase as you move.</Text>
            <View style={styles.statGrid}>
              <View style={styles.statItem}><Text style={styles.statLabel}>MAX</Text><Text style={styles.statValue}>{maxSteps.toLocaleString()}</Text></View>
              <View style={styles.statItem}><Text style={styles.statLabel}>MIN</Text><Text style={styles.statValue}>{minSteps.toLocaleString()}</Text></View>
              <View style={styles.statItem}><Text style={styles.statLabel}>MEAN</Text><Text style={styles.statValue}>{meanSteps.toLocaleString()}</Text></View>
              <View style={styles.statItem}><Text style={styles.statLabel}>CHANGE</Text><Text style={styles.statValue}>{growth}</Text></View>
            </View>
            <Text style={styles.changeFootnote}>Change compares the first day with today.</Text>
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
  const days = data?.days ?? [];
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
        <MotionPressable onPress={onBack} style={styles.backButton} accessibilityRole="button"><Text style={styles.backText}>‹  Home</Text></MotionPressable>
        <Text style={[styles.eyebrow, isDark && styles.secondaryDark]}>ACTIVITY DETAIL</Text>
        <Text style={[styles.detailTitle, isDark && styles.textDark]}>{info.title}</Text>
        <Text style={[styles.detailSubtitle, isDark && styles.secondaryDark]}>Your {info.label} over the last seven days</Text>

        <View style={styles.todayCard}>
          <Text style={styles.metricLabel}>{metric === 'sleepHours' ? 'LAST NIGHT' : 'TODAY'}</Text>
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
                    <Text style={styles.barValue}>{value === null ? '—' : value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value.toFixed(metric === 'distanceKm' || metric === 'sleepHours' ? 1 : 0)}</Text>
                    <View style={styles.barTrack}><View style={[styles.bar, { height }]} /></View>
                    <Text style={styles.barLabel}>{index === days.length - 1 ? 'Today' : day.date.toLocaleDateString(undefined, { weekday: 'short' })}</Text>
                  </View>;
                })}
              </View>
              <Text style={styles.chartFootnote}>Today’s value may change as the day continues.</Text>
              <View style={styles.statGrid}>
                <View style={styles.statItem}><Text style={styles.statLabel}>MAX</Text><Text style={styles.statValue}>{max === null ? '—' : formatValue(max)}</Text></View>
                <View style={styles.statItem}><Text style={styles.statLabel}>MIN</Text><Text style={styles.statValue}>{min === null ? '—' : formatValue(min)}</Text></View>
                <View style={styles.statItem}><Text style={styles.statLabel}>MEAN</Text><Text style={styles.statValue}>{mean === null ? '—' : formatValue(mean)}</Text></View>
                <View style={styles.statItem}><Text style={styles.statLabel}>CHANGE</Text><Text style={styles.statValue}>{change}</Text></View>
              </View>
              <Text style={styles.changeFootnote}>Change compares the first and latest available days. Units: {info.unit}.</Text>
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
  return <SafeAreaProvider><ThemeProvider><AppContent /></ThemeProvider></SafeAreaProvider>;
}

function AppContent() {
  const { isDark } = useAppTheme();
  const { width: screenWidth } = useWindowDimensions();
  const wideLayout = screenWidth >= 760;
  const [activeTab, setActiveTab] = useState<BottomTab>('Home');
  const [activityHistory, setActivityHistory] = useState<ActivityRecord[]>([]);
  const { steps, week, state, connect } = useTodaySteps();
  const [showStepsDetail, setShowStepsDetail] = useState(false);
  const [showCoach, setShowCoach] = useState(false);
  const [selectedMetric, setSelectedMetric] = useState<DetailMetricKey | null>(null);
  const [healthKitState, setHealthKitState] = useState<HealthKitState>('not-connected');
  const [healthData, setHealthData] = useState<HealthKitData | null>(null);
  useEffect(() => { loadActivityHistory().then(setActivityHistory); }, []);
  const todayHealth = healthData?.days[healthData.days.length - 1];
  const displayedSteps = todayHealth?.steps ?? steps;
  const stepsLabel = displayedSteps === null ? '—' : Math.round(displayedSteps).toLocaleString();
  const stepProgress = displayedSteps === null ? 0 : Math.min(100, (displayedSteps / 10_000) * 100);
  const score = todayHealth?.steps != null && todayHealth.activeCalories != null && todayHealth.distanceKm != null
    ? calculateStatPoints(null, {
        steps: todayHealth.steps,
        activeCalories: todayHealth.activeCalories,
        distanceKm: todayHealth.distanceKm,
        weightModifier: 0,
      })
    : null;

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
    const updated = await saveActivityRecord(record);
    setActivityHistory(updated);
  };
  const handleTabPress = (tab: BottomTab) => {
    if (tab === 'Home' || tab === 'Activity' || tab === 'Profile') setActiveTab(tab);
  };

  if (activeTab === 'Profile') {
    return <ProfileScreen score={score} onTabPress={handleTabPress} />;
  }

  if (activeTab === 'Activity') {
    return <ActivityScreen history={activityHistory} onSave={saveActivity} activeTab="Activity" onTabPress={handleTabPress} />;
  }

  if (showCoach) {
    return <CoachScreen
      metrics={{
        statPoints: score,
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
          <View style={styles.scoreTop}><Text style={styles.cardEyebrow}>DAILY SCORE</Text><Text style={styles.demoTag}>{score === null ? 'Waiting for data' : 'Updated today'}</Text></View>
          <StatPointsGauge value={score} light />
          <Text style={styles.scoreHint}>{score === null ? 'Connect Apple Health for calories and distance to calculate your score.' : 'Today’s score uses steps, active calories, and distance.'}</Text>
        </View>

        <MotionPressable style={[styles.coachCard, isDark && styles.coachCardDark]} onPress={() => setShowCoach(true)} accessibilityRole="button">
          <View style={styles.coachIcon}><Ionicons name="sparkles" size={19} color="#315D46" /></View>
          <View style={styles.coachCopy}><Text style={[styles.coachTitle, isDark && styles.textDark]}>Your fitness coach</Text><Text style={[styles.coachSubtitle, isDark && styles.secondaryDark]}>Get Stat Points tips or plan a gym routine</Text></View>
          <Ionicons name="chevron-forward" size={19} color="#567360" />
        </MotionPressable>

        <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, isDark && styles.textDark]}>Activity today</Text><Text style={[styles.sectionLink, isDark && styles.sectionLinkDark]}>iPhone steps</Text></View>
        <View style={styles.metrics}>
          <Metric isDark={isDark} wide={wideLayout} featured label="Steps" value={stepsLabel} unit="steps" progress={stepProgress} onPress={() => setShowStepsDetail(true)} />
          <Metric isDark={isDark} wide={wideLayout} label="Active calories" value={todayHealth?.activeCalories == null ? '—' : Math.round(todayHealth.activeCalories).toLocaleString()} unit={todayHealth?.activeCalories == null ? 'HealthKit needed' : 'kcal'} progress={todayHealth?.activeCalories == null ? 0 : Math.min(100, todayHealth.activeCalories / 6)} onPress={() => setSelectedMetric('activeCalories')} />
          <Metric isDark={isDark} wide={wideLayout} label="Distance" value={todayHealth?.distanceKm == null ? '—' : todayHealth.distanceKm.toFixed(1)} unit={todayHealth?.distanceKm == null ? 'HealthKit needed' : 'km'} progress={todayHealth?.distanceKm == null ? 0 : todayHealth.distanceKm / 8 * 100} onPress={() => setSelectedMetric('distanceKm')} />
          <Metric isDark={isDark} wide={wideLayout} label="Sleep" value={todayHealth?.sleepHours == null ? '—' : todayHealth.sleepHours.toFixed(1)} unit={todayHealth?.sleepHours == null ? 'HealthKit needed' : 'hrs'} progress={todayHealth?.sleepHours == null ? 0 : Math.min(100, todayHealth.sleepHours / 8 * 100)} onPress={() => setSelectedMetric('sleepHours')} />
          <Metric isDark={isDark} wide={wideLayout} label="Weight" value={healthData?.weightKg == null ? '—' : healthData.weightKg.toFixed(1)} unit={healthData?.weightKg == null ? 'HealthKit needed' : 'kg'} progress={0} />
          <Metric isDark={isDark} wide={wideLayout} label="Height" value={healthData?.heightCm == null ? '—' : Math.round(healthData.heightCm).toString()} unit={healthData?.heightCm == null ? 'HealthKit needed' : 'cm'} progress={0} />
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

        <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, isDark && styles.textDark]}>Activity calendar</Text><Text style={[styles.sectionLink, isDark && styles.sectionLinkDark]}>{activityHistory.length} logged</Text></View>
        <MonthActivityCalendar history={activityHistory} isDark={isDark} />
        <Text style={[styles.note, isDark && styles.secondaryDark]}>Step counts can come from iPhone motion data. Apple Health may also provide activity and body measurements after the native build is installed.</Text>
      </ScrollView>
      <BottomTabBar activeTab="Home" onTabPress={handleTabPress} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F2F5F2' },
  safeDark: { backgroundColor: '#182720' }, surfaceDark: { backgroundColor: '#263930', borderColor: '#344B3C' }, textDark: { color: '#EFF6F0' }, secondaryDark: { color: '#B7C6BA' }, sectionLinkDark: { color: '#A8D6AE' },
  page: { padding: 22, paddingBottom: 112 },
  pageWide: { width: '100%', maxWidth: 900, alignSelf: 'center' },
  detailPage: { padding: 22, paddingBottom: 112 },
  backButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingRight: 14, marginBottom: 18 },
  backText: { color: '#315D46', fontSize: 15, fontWeight: '600' },
  detailTitle: { color: '#1D2D28', fontSize: 32, fontWeight: '700', marginTop: 5 },
  detailSubtitle: { color: '#68766F', fontSize: 15, marginTop: 5 },
  todayCard: { backgroundColor: '#193C35', borderRadius: 16, padding: 22, marginTop: 22 },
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
  scoreTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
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
  coachSubtitle: { color: '#68766F', fontSize: 12, marginTop: 3 },
  connectCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginTop: -10, marginBottom: 24, borderWidth: 1, borderColor: '#E0E7E1' },
  connectTitle: { color: '#24342D', fontSize: 16, fontWeight: '700' },
  connectCopy: { color: '#66766D', fontSize: 14, lineHeight: 20, marginTop: 7 },
  connectButton: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', backgroundColor: '#315D46', borderRadius: 12, paddingHorizontal: 17, marginTop: 14 },
  connectButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { color: '#24342D', fontSize: 19, fontWeight: '700' },
  sectionLink: { color: '#315D46', fontSize: 13, fontWeight: '600' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 25 },
  metricCard: { width: '48%', minHeight: 112, backgroundColor: 'rgba(255,255,255,0.50)', borderRadius: 16, marginBottom: 13, borderWidth: 1, borderColor: 'rgba(255,255,255,0.96)', borderBottomColor: '#D8E2D9', shadowColor: '#254234', shadowOpacity: 0.14, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 5 },
  metricCardDark: { backgroundColor: 'rgba(39,58,47,0.92)', borderColor: '#3A5040', borderBottomColor: '#425A48' },
  metricCardWide: { width: '32%' },
  metricCardFeatured: { width: '100%', minHeight: 132, backgroundColor: 'rgba(232,240,233,0.64)', borderColor: 'rgba(255,255,255,0.98)', borderBottomColor: '#C9D9CC', shadowOpacity: 0.17, shadowRadius: 16, shadowOffset: { width: 0, height: 7 }, elevation: 6 },
  metricGlass: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 16, overflow: 'hidden' },
  metricGlassHighlight: { position: 'absolute', left: 1, right: 1, top: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.95)' },
  metricGlassHighlightDark: { backgroundColor: 'rgba(220,245,225,0.28)' },
  metricContent: { padding: 15, flex: 1, justifyContent: 'space-between' },
  metricContentFeatured: { padding: 19 },
  metricLabel: { color: '#66766D', fontSize: 13, fontWeight: '600' },
  metricLabelFlex: { flex: 1, marginRight: 4 },
  metricHeading: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metricValue: { color: '#1F3029', fontSize: 23, fontWeight: '700', marginTop: 9 },
  metricValueFeatured: { fontSize: 31, marginTop: 11 },
  metricUnit: { color: '#66766D', fontSize: 12, fontWeight: '500' },
  track: { height: 5, borderRadius: 4, backgroundColor: '#E6ECE6', marginTop: 14 },
  fill: { height: 5, borderRadius: 4, backgroundColor: '#6FA87C' },
  weekCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, flexDirection: 'row', justifyContent: 'space-between', borderWidth: 1, borderColor: '#E1E8E1' },
  weekEmpty: { color: '#66766D', fontSize: 14, lineHeight: 20 },
  calendarCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#E1E8E1' },
  calendarMonth: { color: '#24342D', fontSize: 15, fontWeight: '700', marginBottom: 12 },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calendarWeekday: { width: '14.28%', color: '#718077', fontSize: 11, textAlign: 'center', paddingVertical: 6, fontWeight: '700' },
  calendarDay: { width: '14.28%', minHeight: 44, alignItems: 'center', paddingTop: 4, borderRadius: 8 },
  calendarToday: { backgroundColor: '#E6F0E7' },
  calendarDate: { color: '#42544A', fontSize: 11 },
  calendarIcons: { flexDirection: 'row', gap: 1, marginTop: 2 },
  calendarIcon: { fontSize: 10 },
  chartCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginTop: 16, borderWidth: 1, borderColor: '#E1E8E1' },
  chartTitle: { color: '#24342D', fontSize: 18, fontWeight: '700' },
  chart: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 154, marginTop: 14 },
  chartColumn: { alignItems: 'center', justifyContent: 'flex-end', flex: 1, height: '100%' },
  barValue: { color: '#66766D', fontSize: 10, marginBottom: 4 },
  barTrack: { height: 112, width: 20, justifyContent: 'flex-end', backgroundColor: '#E6ECE6', borderRadius: 8, overflow: 'hidden' },
  bar: { width: '100%', backgroundColor: '#78AD84', borderRadius: 8 },
  barLabel: { color: '#66766D', fontSize: 10, marginTop: 5 },
  chartFootnote: { color: '#718077', fontSize: 12, marginTop: 8 },
  statGrid: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#E8EDE8' },
  statItem: { flex: 1, alignItems: 'center' },
  statLabel: { color: '#718077', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  statValue: { color: '#24342D', fontSize: 13, fontWeight: '700', marginTop: 5 },
  changeFootnote: { color: '#718077', fontSize: 12, marginTop: 10, textAlign: 'center' },
  note: { color: '#718077', fontSize: 12, lineHeight: 18, marginTop: 14 },
});
