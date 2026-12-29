import { AndroidGlass } from './AndroidGlass';
import { useLanguage } from './Language';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Modal, ScrollView, SectionList, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Pedometer } from 'expo-sensors';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { MotionPressable } from './MotionPressable';
import TabScreen, { type BottomTab } from './BottomTabBar';
import WorkoutRecap from './WorkoutRecap';
import { ACTIVITY_OPTIONS } from './activityHistory';
import type { ActivityRecord, ActivityType, RoutePoint } from './activityHistory';
import WorkoutMotion from './WorkoutMotion';
import { RouteMap, RouteThumbnail } from './RouteMap';
import { darkColors, darkStyles, metricShadows, useAppTheme } from './AppTheme';

type ActivityScreenProps = {
  today: Date;
  history: ActivityRecord[];
  onSave: (record: ActivityRecord) => void;
  activeTab: BottomTab;
  onTabPress: (tab: BottomTab) => void;
};

const pad = (value: number) => String(value).padStart(2, '0');
const formatTime = (seconds: number) => `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
const groups: { title: string; types: ActivityType[] }[] = [
  { title: 'Cardio', types: ['walking', 'jogging', 'running', 'cycling'] },
  { title: 'Strength & recovery', types: ['strength', 'yoga', 'meditating'] },
];

function activityLabel(type: ActivityType) {
  return ACTIVITY_OPTIONS.find(option => option.type === type)?.label ?? type;
}

function ActivityIcon({ type }: { type: ActivityType }) {
  const { isDark } = useAppTheme();
  const cardio = groups[0].types.includes(type);
  return (
    <View style={[activityStyles.icon, !cardio && activityStyles.recoveryIcon, isDark && (cardio ? activityStyles.insetDark : activityStyles.recoveryIconDark)]}>
      <MaterialCommunityIcons name={ACTIVITY_OPTIONS.find(option => option.type === type)!.icon} size={25}
        color={cardio ? (isDark ? darkColors.accent : '#256346') : (isDark ? '#D6C9FF' : '#67528F')} />
    </View>
  );
}

const toRadians = (value: number) => (value * Math.PI) / 180;
function distanceBetween(a: RoutePoint, b: RoutePoint) {
  const earthRadiusKm = 6371;
  const lat = toRadians(b.latitude - a.latitude);
  const lon = toRadians(b.longitude - a.longitude);
  const value = Math.sin(lat / 2) ** 2 + Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(lon / 2) ** 2;
  return 2 * earthRadiusKm * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export default function ActivityScreen({ history, today, onSave, activeTab, onTabPress }: ActivityScreenProps) {
  const { t, locale } = useLanguage();
  const { isDark } = useAppTheme();
  const [selected, setSelected] = useState<(typeof ACTIVITY_OPTIONS)[number] | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [steps, setSteps] = useState(0);
  const [distanceKm, setDistanceKm] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [stepAccess, setStepAccess] = useState(false);
  const [locationAccess, setLocationAccess] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [completedRecord, setCompletedRecord] = useState<ActivityRecord | null>(null);
  const stepBase = useRef(0);
  const route = useRef<RoutePoint[][]>([]);
  const sessionStartedAt = useRef<number | null>(null);

  useEffect(() => {
    if (!showHistory && !completedRecord) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (completedRecord) setCompletedRecord(null);
      else setShowHistory(false);
      return true;
    });
    return () => back.remove();
  }, [showHistory, completedRecord]);

  useEffect(() => {
    if (!selected) return;
    const timer = setInterval(() => { if (!paused) setSeconds((value) => value + 1); }, 1000);
    return () => clearInterval(timer);
  }, [selected, paused]);

  useEffect(() => {
    if (!selected || (!selected.tracksMovement && !selected.needsLocation)) return;
    let cancelled = false;
    // Android presents one runtime permission dialog at a time.
    void (async () => {
      if (selected.tracksMovement) {
        const permission = await Pedometer.requestPermissionsAsync().catch(() => null);
        if (!cancelled) setStepAccess(permission?.granted === true);
      }
      if (selected.needsLocation && !cancelled) {
        const permission = await Location.requestForegroundPermissionsAsync().catch(() => null);
        if (!cancelled) setLocationAccess(permission?.granted === true);
      }
    })();
    return () => { cancelled = true; };
  }, [selected?.type]);

  useEffect(() => {
    if (!selected?.tracksMovement || paused || !stepAccess) return;
    const subscription = Pedometer.watchStepCount(result => setSteps(stepBase.current + result.steps));
    return () => subscription.remove();
  }, [selected, paused, stepAccess]);

  useEffect(() => {
    if (!selected?.needsLocation || paused || !locationAccess) return;
    let locationSubscription: Location.LocationSubscription | null = null;
    let cancelled = false;
    const startedAt = Date.now();
    let lastFix = 0;
    let segment: RoutePoint[] = [];

    Location.watchPositionAsync({
      accuracy: Location.Accuracy.High, timeInterval: 1000, distanceInterval: 3,
    }, ({ coords, timestamp }) => {
      if (cancelled || timestamp < startedAt || timestamp <= lastFix) return;
      const { latitude, longitude, accuracy, speed } = coords;
      if (accuracy == null || accuracy < 0 || accuracy > 35 ||
          !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
          Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;

      if (speed != null && speed >= 0) setSpeedKmh(speed * 3.6);
      const point = { latitude, longitude };
      const previous = segment[segment.length - 1];
      const km = previous ? distanceBetween(previous, point) : 0;
      // A new subscription after a pause, a lost fix or a GPS jump starts a separate line.
      if (!previous || timestamp - lastFix > 30000 || km >= 0.2) {
        segment = [point];
      } else {
        if (km < 0.003) return;
        segment.push(point);
        if (segment.length === 2) route.current.push(segment);
        setDistanceKm(total => total + km);
      }
      lastFix = timestamp;
    }).then(subscription => {
      if (cancelled) subscription.remove();
      else locationSubscription = subscription;
    }).catch(() => {
      if (!cancelled) setLocationAccess(false);
    });

    return () => {
      cancelled = true;
      locationSubscription?.remove();
    };
  }, [selected, paused, locationAccess]);

  const start = (type: ActivityType) => {
    const option = ACTIVITY_OPTIONS.find((item) => item.type === type);
    if (!option) return;
    setSeconds(0);
    setSteps(0);
    setDistanceKm(0);
    setSpeedKmh(0);
    stepBase.current = 0;
    route.current = [];
    setStepAccess(false);
    setLocationAccess(false);
    setPaused(false);
    setCompletedRecord(null);
    sessionStartedAt.current = Date.now();
    setSelected(option);
  };

  const confirmStart = (type: ActivityType) => {
    const option = ACTIVITY_OPTIONS.find((item) => item.type === type);
    if (!option) return;
    Alert.alert(
      t("Start {activity}?", { activity: t(option.label).toLowerCase() }),
      option.needsLocation
        ? t("With location access, saved routes sync privately to your account. Keep the app open while you move.")
        : t("The timer will begin after you confirm."),
      [
        { text: t("Cancel"), style: 'cancel' },
        { text: t("Start"), onPress: () => {
          start(type);
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        } },
      ],
      { cancelable: true },
    );
  };

  const togglePause = () => {
    if (!paused) {
      stepBase.current = steps;
      setSpeedKmh(0);
    }
    setPaused((value) => !value);
  };

  const finish = () => {
    if (!selected) return;
    if (seconds < 60) {
      // Keep decision time out of the workout, preserving any manual pause.
      if (!paused) togglePause();
      const keepSession = () => setPaused(paused);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      Alert.alert(
        t("Activity too short to save"),
        t("You need at least 1 minute of active time. If you stop now, this activity will be discarded."),
        [
          { text: paused ? t("Keep paused") : t("Continue"), style: 'cancel', onPress: keepSession },
          {
            text: t("Discard activity"),
            style: 'destructive',
            onPress: () => {
              route.current = [];
              setSelected(null);
              setPaused(false);
            },
          },
        ],
        { cancelable: true, onDismiss: keepSession },
      );
      return;
    }
    const record: ActivityRecord = {
      id: `${Date.now()}-${selected.type}`,
      type: selected.type,
      startedAt: new Date(sessionStartedAt.current ?? Date.now()).toISOString(),
      durationSeconds: seconds,
      steps: selected.tracksMovement && stepAccess ? steps : null,
      distanceKm: selected.needsLocation && locationAccess ? distanceKm : null,
      averageSpeedKmh: selected.needsLocation && locationAccess ? distanceKm / (seconds / 3600) : null,
      route: route.current.length ? route.current.map(segment => segment.slice()) : undefined,
    };
    route.current = [];
    onSave(record);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setSelected(null);
    setPaused(false);
    setCompletedRecord(record);
  };

  if (selected) {
    return (
      <SafeAreaView style={[activityStyles.safe, isDark && activityStyles.safeDark]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <ScrollView contentContainerStyle={activityStyles.session}>
          <Text style={[activityStyles.sessionTitle, isDark && activityStyles.textDark]}>{t(selected.label)}</Text>
          <Text style={[activityStyles.timer, isDark && activityStyles.accentDark]} numberOfLines={1} adjustsFontSizeToFit>{formatTime(seconds)}</Text>
          <WorkoutMotion type={selected.type} paused={paused} seconds={seconds} />
          {(selected.tracksMovement || selected.needsLocation) && <View style={[activityStyles.liveStats, isDark && activityStyles.surfaceDark, isDark ? metricShadows.dark : metricShadows.light]}>
            {selected.tracksMovement && <View style={activityStyles.liveStat}><Text style={[activityStyles.liveLabel, isDark && activityStyles.secondaryDark]}>{t("STEPS")}</Text><Text style={[activityStyles.liveValue, isDark && activityStyles.textDark]}>{stepAccess ? steps.toLocaleString(locale) : '—'}</Text></View>}
            <View style={activityStyles.liveStat}><Text style={[activityStyles.liveLabel, isDark && activityStyles.secondaryDark]}>{t("DISTANCE")}</Text><Text style={[activityStyles.liveValue, isDark && activityStyles.textDark]}>{locationAccess ? distanceKm.toFixed(2) : '—'}<Text style={[activityStyles.liveUnit, isDark && activityStyles.secondaryDark]}> {t("km")}</Text></Text></View>
            <View style={activityStyles.liveStat}><Text style={[activityStyles.liveLabel, isDark && activityStyles.secondaryDark]}>{t("SPEED")}</Text><Text style={[activityStyles.liveValue, isDark && activityStyles.textDark]}>{locationAccess ? speedKmh.toFixed(1) : '—'}<Text style={[activityStyles.liveUnit, isDark && activityStyles.secondaryDark]}> {t("km/h")}</Text></Text></View>
          </View>}
          {selected.needsLocation && !locationAccess && <Text style={[activityStyles.permissionHint, isDark && activityStyles.secondaryDark]}>{t("Location permission is needed to measure distance and speed. The activity timer and step count still work without it.")}</Text>}
          <View style={activityStyles.controls}>
            <MotionPressable haptic="light" accessibilityRole="button" style={[activityStyles.pauseButton, isDark && activityStyles.pauseButtonDark]} onPress={togglePause}>
              <Text style={[activityStyles.pauseText, isDark && activityStyles.textDark]}>{paused ? t("Resume") : t("Pause")}</Text>
            </MotionPressable>
            <MotionPressable style={activityStyles.stopButton} onPress={finish}><Text style={activityStyles.stopText}>{t("Stop & save")}</Text></MotionPressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const openHistory = () => {
    setShowHistory(true);
    setCompletedRecord(null);
  };
  const closeSummary = () => setCompletedRecord(null);
  const safe = [activityStyles.safe, isDark && activityStyles.safeDark];
  const status = <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />;

  if (showHistory) {
    return (
      <SafeAreaView style={safe}>
        {status}
        <History history={history} today={today}
          onBack={() => setShowHistory(false)} onSelect={setCompletedRecord} />
        {completedRecord && <SavedWorkout record={completedRecord} onClose={closeSummary} origin="History" />}
      </SafeAreaView>
    );
  }

  return (
    <TabScreen style={safe} activeTab={activeTab} onTabPress={tab => {
        if (tab === 'Activity') setCompletedRecord(null);
        onTabPress(tab);
      }}>
      {status}
      {completedRecord
        ? <ActivitySummary record={completedRecord} onHistory={openHistory} />
        : <ActivityPicker history={history} onHistory={openHistory} onStart={confirmStart} />}
      </TabScreen>
  );
}

function BackButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { t } = useLanguage();
  const { isDark } = useAppTheme();
  return (
    <MotionPressable style={activityStyles.back} onPress={onPress} accessibilityRole="button" accessibilityLabel={t("Back to {screen}", { screen: t(label) })}>
      <Ionicons name="chevron-back" size={21} color={isDark ? darkColors.accent : '#315D46'} />
      <Text style={[activityStyles.backText, isDark && activityStyles.accentDark]}>{t(label)}</Text>
    </MotionPressable>
  );
}

function ActivityPicker({ history, onHistory, onStart }: {
  history: ActivityRecord[];
  onHistory: () => void;
  onStart: (type: ActivityType) => void;
}) {
  const { t } = useLanguage();
  const { isDark } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const available = (Math.min(width, 900) - 44) / Math.max(1, fontScale);
  const countLabel = history.length === 1 ? t("activity") : t("activities");
  return (
    <ScrollView contentContainerStyle={[activityStyles.page, activityStyles.pageWide]}>
      <Text style={[activityStyles.title, isDark && activityStyles.textDark]} accessibilityRole="header">{t("Activity")}</Text>
      <MotionPressable
        motion="card"
        style={[activityStyles.monthCard, isDark ? metricShadows.dark : metricShadows.light]}
        accessibilityRole="button"
        accessibilityLabel={t("{n} {label} this month. View history", { n: history.length, label: countLabel })}
        onPress={onHistory}
      >
        <View style={activityStyles.monthHeader}>
          <Text style={activityStyles.monthLabel}>{t("THIS MONTH")}</Text>
          <View style={activityStyles.historyLink}>
            <Text style={activityStyles.historyLinkText}>{t("History")}</Text>
            <Ionicons name="chevron-forward" color="#CBF4D6" size={16} />
          </View>
        </View>
        <View style={activityStyles.countRow}>
          <Text style={activityStyles.count}>{history.length}</Text>
          <Text style={activityStyles.countLabel}>{countLabel}</Text>
        </View>
      </MotionPressable>
      {groups.map(group => (
        <View key={t(group.title)}>
          <Text accessibilityRole="header" style={[activityStyles.sectionTitle, isDark && activityStyles.textDark]}>{t(group.title)}</Text>
          <View style={activityStyles.options}>
            {group.types.map((type, index) => {
              const full = available < 294 || (group.types.length % 2 === 1 && index === group.types.length - 1);
              const size = available >= 664
                ? (group.types.length === 4 ? activityStyles.quarter : activityStyles.third)
                : full ? activityStyles.full : activityStyles.half;
              return (
                <MotionPressable key={type} motion={size === activityStyles.full ? 'card' : 'tile'} accessibilityRole="button" onPress={() => onStart(type)}
                  style={[activityStyles.option, size, isDark && activityStyles.surfaceDark]}>
                  <AndroidGlass dark={isDark} />
                  <ActivityIcon type={type} />
                  <Text style={[activityStyles.optionLabel, isDark && activityStyles.textDark]}>{t(activityLabel(type))}</Text>
                </MotionPressable>
              );
            })}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

function History({ history, today, onBack, onSelect }: {
  history: ActivityRecord[];
  today: Date;
  onBack: () => void;
  onSelect: (record: ActivityRecord) => void;
}) {
  const { t, locale } = useLanguage();
  const { isDark } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const stackDuration = width / fontScale < 365;
  const sections = React.useMemo(() => {
    const byDate = new Map<number, ActivityRecord[]>();
    for (const record of history) {
      const key = new Date(record.startedAt).getDate();
      const rows = byDate.get(key);
      if (rows) rows.push(record);
      else byDate.set(key, [record]);
    }
    return Array.from(byDate, ([key, data]) => ({
      key: String(key),
      title: key === today.getDate() ? t("Today") : new Date(data[0].startedAt).toLocaleDateString(locale, {
        weekday: 'short', day: 'numeric', month: 'short',
      }),
      data,
    }));
  }, [history, today, locale, t]);
  return (
    <View style={[activityStyles.historyPage, activityStyles.pageWide]}>
      <BackButton label={t("Activity")} onPress={onBack} />
      <View style={[activityStyles.historyHeader, isDark && activityStyles.historyHeaderDark]}>
        <Text accessibilityRole="header" style={[activityStyles.title, activityStyles.historyTitle, isDark && activityStyles.textDark]}>{t("History")}</Text>
        <View style={activityStyles.monthStamp}>
          <Ionicons name="calendar-outline" size={16} color={isDark ? darkColors.muted : '#526557'} accessible={false} />
          <Text style={[activityStyles.monthName, isDark && activityStyles.secondaryDark]}>
            {today.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
          </Text>
        </View>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={record => record.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={activityStyles.historyContent}
        ListEmptyComponent={
          <View style={activityStyles.empty}>
            <Ionicons name="calendar-outline" size={32} color={isDark ? darkColors.accent : '#315D46'} />
            <Text style={[activityStyles.emptyText, isDark && activityStyles.secondaryDark]}>
              {t("No activities recorded this month.")}
            </Text>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={[activityStyles.dayTitle, isDark && activityStyles.secondaryDark]}>{section.title}</Text>
        )}
        renderItem={({ item }) => (
          <MotionPressable motion="card" style={[activityStyles.historyItem, isDark && activityStyles.surfaceDark]}
            accessibilityRole="button" accessibilityHint={t("Opens activity summary")} onPress={() => onSelect(item)}>
            {item.route?.length ? <RouteThumbnail route={item.route} /> : <ActivityIcon type={item.type} />}
            <View style={[activityStyles.historyDetails, stackDuration && activityStyles.stackedDetails]}>
              <View style={!stackDuration && activityStyles.historyCopy}>
                <Text style={[activityStyles.historyName, isDark && activityStyles.textDark]}>{t(activityLabel(item.type))}</Text>
                <Text style={[activityStyles.historyDate, isDark && activityStyles.secondaryDark]}>
                  {new Date(item.startedAt).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}
                  {item.distanceKm != null && ` · ${item.distanceKm.toFixed(2)} ${t("km")}`}
                </Text>
              </View>
              <Text style={[activityStyles.duration, isDark && activityStyles.accentDark]}>{formatTime(item.durationSeconds)}</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={isDark ? darkColors.muted : '#596D61'} />
          </MotionPressable>
        )}
      />
    </View>
  );
}

export function SavedWorkout({ record, onClose, origin }: {
  record: ActivityRecord;
  onClose: () => void;
  origin: 'History' | 'Calendar';
}) {
  const { isDark, reduceMotion } = useAppTheme();
  return (
    <Modal animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={[activityStyles.safe, isDark && activityStyles.safeDark]}>
          <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
          <View style={activityStyles.summaryNav}><BackButton label={origin} onPress={onClose} /></View>
          <ActivitySummary record={record} onHistory={onClose} origin={origin} />
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

function ActivitySummary({ record, onHistory, origin }: {
  record: ActivityRecord;
  onHistory: () => void;
  origin?: 'History' | 'Calendar';
}) {
  const { t, locale } = useLanguage();
  const fromHistory = !!origin;
  const { isDark } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const summaryStats = [
    { label: t("Duration"), value: formatTime(record.durationSeconds), icon: 'time-outline' as const },
    ...(record.steps === null ? [] : [{ label: t("Steps"), value: record.steps.toLocaleString(locale), icon: 'footsteps-outline' as const }]),
    ...(record.distanceKm === null ? [] : [{ label: t("Distance"), value: `${record.distanceKm.toFixed(2)} ${t("km")}`, icon: 'navigate-outline' as const }]),
    ...(record.averageSpeedKmh === null ? [] : [{ label: t("Average speed"), value: `${record.averageSpeedKmh.toFixed(1)} ${t("km/h")}`, icon: 'speedometer-outline' as const }]),
  ];
  return (
    <ScrollView contentContainerStyle={[activityStyles.page, activityStyles.pageWide]}>
      <View style={activityStyles.summaryHeader}>
        {fromHistory ? <ActivityIcon type={record.type} /> : (
          <View style={activityStyles.summaryCheck}><Ionicons name="checkmark" size={25} color="#FFFFFF" /></View>
        )}
        <Text style={[activityStyles.summaryEyebrow, isDark && activityStyles.secondaryDark]}>{fromHistory ? t("ACTIVITY SUMMARY") : t("SESSION SAVED")}</Text>
        <Text style={[activityStyles.summaryTitle, isDark && activityStyles.textDark]}>{t(activityLabel(record.type))}{!fromHistory && ' ' + t("complete")}</Text>
        <Text style={[activityStyles.summaryDate, isDark && activityStyles.secondaryDark]}>{new Date(record.startedAt).toLocaleString(locale, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</Text>
      </View>
      {!!record.route?.length && <RouteMap route={record.route} />}
      <View style={activityStyles.summaryGrid}>
        {summaryStats.map((stat, index) => <View key={stat.label} style={[
          activityStyles.summaryStat,
          ((index === 0 && summaryStats.length % 2 === 1) || width / fontScale < 360) && activityStyles.full,
          isDark && activityStyles.surfaceDark,
          isDark ? metricShadows.dark : metricShadows.light,
        ]}>
          <View style={[activityStyles.summaryIcon, isDark && activityStyles.insetDark]}><Ionicons name={stat.icon} size={19} color={isDark ? darkColors.accent : '#315D46'} /></View>
          <Text style={[activityStyles.summaryLabel, isDark && activityStyles.secondaryDark]}>{stat.label}</Text>
          <Text style={[activityStyles.summaryValue, isDark && activityStyles.textDark]}>{stat.value}</Text>
        </View>)}
      </View>
      <WorkoutRecap key={record.id} record={record} />
      <MotionPressable style={activityStyles.summaryDone} onPress={onHistory} accessibilityRole="button">
        <Text style={activityStyles.summaryDoneText}>{origin ? t("Back to {screen}", { screen: t(origin).toLowerCase() }) : t("View activity history")}</Text>
      </MotionPressable>
    </ScrollView>
  );
}

const activityStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F2F5F2' },
  ...darkStyles, pauseButtonDark: { backgroundColor: '#34473A' },
  page: { padding: 22, paddingBottom: 112 },
  pageWide: { width: '100%', maxWidth: 900, alignSelf: 'center' },
  title: { color: '#1D2D28', fontSize: 32, fontWeight: '700', marginTop: 6, marginBottom: 16 },
  monthCard: { padding: 18, backgroundColor: '#193C35', borderColor: '#335B4D', borderWidth: 1, borderRadius: 16 },
  monthHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  monthLabel: { color: '#C0D8CC', fontSize: 12, letterSpacing: 1, fontWeight: '700' },
  historyLink: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  historyLinkText: { color: '#CBF4D6', fontSize: 15, fontWeight: '600' },
  countRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 9, marginTop: 3 },
  count: { fontSize: 44, color: '#FFFFFF', fontWeight: '700', fontVariant: ['tabular-nums'] },
  countLabel: { fontSize: 18, color: '#E3F2EA', fontWeight: '500' },
  sectionTitle: { color: '#24342D', fontSize: 19, fontWeight: '700', marginTop: 24, marginBottom: 12 },
  options: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  option: {
    minHeight: 72, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 12, gap: 9, flexDirection: 'row',
    alignItems: 'center', borderWidth: 1, borderColor: '#DFE8E0', boxShadow: '0 3px 7px rgba(17,40,28,0.08)',
  },
  full: { width: '100%' },
  half: { width: '48.2%' },
  third: { width: '32%' },
  quarter: { width: '23.5%' },
  icon: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#E3F3E7', alignItems: 'center', justifyContent: 'center' },
  recoveryIcon: { backgroundColor: '#F0EBFB' },
  recoveryIconDark: { backgroundColor: '#443D59' },
  optionLabel: { color: '#24342D', fontSize: 15, fontWeight: '600', flex: 1 },
  historyPage: { flex: 1, paddingHorizontal: 22 },
  back: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingRight: 14 },
  backText: { color: '#315D46', fontSize: 16, fontWeight: '600' },
  historyHeader: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
    columnGap: 14, rowGap: 6, paddingTop: 6, paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#CAD8CE',
  },
  historyHeaderDark: { borderBottomColor: darkColors.border },
  historyTitle: { marginTop: 0, marginBottom: 0 },
  monthStamp: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  monthName: { flexShrink: 1, color: '#526557', fontSize: 14, fontWeight: '600' },
  historyContent: { paddingBottom: 20 },
  dayTitle: { fontWeight: '600', fontSize: 14, color: '#526557', marginTop: 20, marginBottom: 9 },
  empty: { paddingVertical: 48, alignItems: 'center', gap: 14 },
  emptyText: { color: '#55695C', fontSize: 15, textAlign: 'center' },
  historyItem: {
    flexDirection: 'row', gap: 9, alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16,
    padding: 13, marginBottom: 9, borderWidth: 1, borderColor: '#E1E8E1',
  },
  historyDetails: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  stackedDetails: { flexDirection: 'column', alignItems: 'flex-start' },
  historyCopy: { flex: 1 },
  summaryNav: { paddingHorizontal: 18 },
  historyName: { color: '#24342D', fontSize: 16, fontWeight: '600' },
  historyDate: { color: '#55695C', fontSize: 12, marginTop: 4 },
  duration: { color: '#315D46', fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  summaryHeader: { alignItems: 'center', marginTop: 28, marginBottom: 28 },
  summaryCheck: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#315D46', alignItems: 'center', justifyContent: 'center' },
  summaryEyebrow: { marginTop: 16, color: '#55695C', fontSize: 12, letterSpacing: 1, fontWeight: '700' },
  summaryTitle: { color: '#1D2D28', fontSize: 28, fontWeight: '700', marginTop: 7, textAlign: 'center' },
  summaryDate: { color: '#55695C', fontSize: 14, marginTop: 7, textAlign: 'center' },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
  summaryStat: { width: '48%', minHeight: 120, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#E1E8E1' },
  summaryIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#E8F0E9', alignItems: 'center', justifyContent: 'center' },
  summaryLabel: { color: '#55695C', fontSize: 13, marginTop: 12 },
  summaryValue: { color: '#24342D', fontSize: 19, fontWeight: '700', marginTop: 3 },
  summaryDone: { minHeight: 52, justifyContent: 'center', alignItems: 'center', borderRadius: 14, backgroundColor: '#315D46', marginTop: 24 },
  summaryDoneText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  session: { flexGrow: 1, alignItems: 'center', padding: 24, justifyContent: 'center' },
  sessionTitle: { color: '#1D2D28', fontSize: 26, fontWeight: '700', marginTop: 9 }, timer: { color: '#315D46', fontSize: 52, fontWeight: '700', fontVariant: ['tabular-nums'], marginTop: 10 },
  liveStats: { flexDirection: 'row', width: '100%', backgroundColor: '#FFFFFF', borderRadius: 16, paddingVertical: 16, marginTop: 8, borderWidth: 1, borderColor: '#E1E8E1' }, liveStat: { flex: 1, alignItems: 'center' }, liveLabel: { color: '#586C5F', fontSize: 11, fontWeight: '700' }, liveValue: { color: '#24342D', fontSize: 16, fontWeight: '700', marginTop: 6 }, liveUnit: { color: '#55695C', fontSize: 11, fontWeight: '500' },
  permissionHint: { color: '#55695C', textAlign: 'center', fontSize: 13, lineHeight: 19, marginTop: 12 },
  controls: { flexDirection: 'row', gap: 12, width: '100%', marginTop: 24 }, pauseButton: { flex: 1, minHeight: 52, padding: 15, borderRadius: 14, backgroundColor: '#E4EBE5', alignItems: 'center', justifyContent: 'center' }, pauseText: { color: '#24342D', fontSize: 15, fontWeight: '600' }, stopButton: { flex: 1, minHeight: 52, padding: 15, borderRadius: 14, backgroundColor: '#315D46', alignItems: 'center', justifyContent: 'center' }, stopText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});
