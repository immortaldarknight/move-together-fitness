import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Pedometer } from 'expo-sensors';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { MotionPressable } from './MotionPressable';
import { useReducedMotion } from './useReducedMotion';
import BottomTabBar, { type BottomTab } from './BottomTabBar';
import { ACTIVITY_OPTIONS } from './activityHistory';
import type { ActivityRecord, ActivityType } from './activityHistory';
import { useAppTheme } from './AppTheme';

type ActivityScreenProps = {
  history: ActivityRecord[];
  onSave: (record: ActivityRecord) => void;
  activeTab: BottomTab;
  onTabPress: (tab: BottomTab) => void;
};

const pad = (value: number) => String(value).padStart(2, '0');
const formatTime = (seconds: number) => `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
const activityGlyph: Record<ActivityType, keyof typeof Ionicons.glyphMap> = {
  walking: 'walk-outline', jogging: 'walk-outline', running: 'walk-outline', cycling: 'bicycle-outline',
  yoga: 'body-outline', strength: 'barbell-outline', meditating: 'leaf-outline',
};
const toRadians = (value: number) => (value * Math.PI) / 180;
function distanceBetween(a: Location.LocationObjectCoords, b: Location.LocationObjectCoords) {
  const earthRadiusKm = 6371;
  const lat = toRadians(b.latitude - a.latitude);
  const lon = toRadians(b.longitude - a.longitude);
  const value = Math.sin(lat / 2) ** 2 + Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(lon / 2) ** 2;
  return 2 * earthRadiusKm * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export default function ActivityScreen({ history, onSave, activeTab, onTabPress }: ActivityScreenProps) {
  const { isDark } = useAppTheme();
  const { width: screenWidth } = useWindowDimensions();
  const wideLayout = screenWidth >= 760;
  const reduceMotion = useReducedMotion();
  const [selected, setSelected] = useState<(typeof ACTIVITY_OPTIONS)[number] | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [steps, setSteps] = useState(0);
  const [distanceKm, setDistanceKm] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [stepAccess, setStepAccess] = useState(false);
  const [locationAccess, setLocationAccess] = useState(false);
  const [phase, setPhase] = useState<'Inhale' | 'Exhale'>('Inhale');
  const [showHistory, setShowHistory] = useState(false);
  const [completedRecord, setCompletedRecord] = useState<ActivityRecord | null>(null);
  const stepBase = useRef(0);
  const distanceBase = useRef(0);
  const sessionStartedAt = useRef<number | null>(null);
  const lastCoordinate = useRef<Location.LocationObjectCoords | null>(null);
  const breathing = useRef(new Animated.Value(1)).current;
  const walking = useRef(new Animated.Value(0)).current;

  const now = new Date();
  const thisMonth = history.filter((item) => {
    const date = new Date(item.startedAt);
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  });

  useEffect(() => {
    if (!selected) return;
    const timer = setInterval(() => { if (!paused) setSeconds((value) => value + 1); }, 1000);
    return () => clearInterval(timer);
  }, [selected, paused]);

  useEffect(() => {
    if (!selected || (!selected.tracksMovement && !selected.needsLocation)) return;
    let cancelled = false;
    if (selected.tracksMovement) {
      Pedometer.requestPermissionsAsync().then((permission) => {
        if (!cancelled) setStepAccess(permission.status === 'granted');
      }).catch(() => { if (!cancelled) setStepAccess(false); });
    }
    if (selected.needsLocation) {
      Location.requestForegroundPermissionsAsync().then((permission) => {
        if (!cancelled) setLocationAccess(permission.status === 'granted');
      }).catch(() => { if (!cancelled) setLocationAccess(false); });
    }
    return () => { cancelled = true; };
  }, [selected?.type]);

  useEffect(() => {
    if (!selected || paused) return;
    let stepSubscription: ReturnType<typeof Pedometer.watchStepCount> | null = null;
    let locationSubscription: Location.LocationSubscription | null = null;
    let cancelled = false;
    let segmentDistance = 0;

    if (selected.tracksMovement && stepAccess) {
      stepSubscription = Pedometer.watchStepCount((result) => setSteps(stepBase.current + result.steps));
    }
    if (selected.needsLocation && locationAccess) {
      lastCoordinate.current = null;
      Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 1000, distanceInterval: 3 }, (position) => {
        const previous = lastCoordinate.current;
        if (previous && position.coords.accuracy !== null && position.coords.accuracy < 50) {
          const segment = distanceBetween(previous, position.coords);
          if (segment < 0.2) {
            segmentDistance += segment;
            setDistanceKm(distanceBase.current + segmentDistance);
          }
        }
        lastCoordinate.current = position.coords;
        if (position.coords.speed !== null && position.coords.speed >= 0) setSpeedKmh(position.coords.speed * 3.6);
      }).then((subscription) => {
        if (cancelled) subscription.remove();
        else locationSubscription = subscription;
      }).catch(() => {});
    }

    return () => {
      cancelled = true;
      stepSubscription?.remove();
      locationSubscription?.remove();
    };
  }, [selected, paused, stepAccess, locationAccess]);

  useEffect(() => {
    if (selected?.type !== 'meditating' || paused) return;
    setPhase('Inhale');
    if (reduceMotion) {
      breathing.setValue(1);
      const phaseTimer = setInterval(() => setPhase((value) => value === 'Inhale' ? 'Exhale' : 'Inhale'), 4000);
      return () => clearInterval(phaseTimer);
    }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(breathing, { toValue: 1.35, duration: 4000, useNativeDriver: true }),
      Animated.timing(breathing, { toValue: 1, duration: 4000, useNativeDriver: true }),
    ]));
    animation.start();
    const phaseTimer = setInterval(() => setPhase((value) => value === 'Inhale' ? 'Exhale' : 'Inhale'), 4000);
    return () => { animation.stop(); clearInterval(phaseTimer); breathing.setValue(1); };
  }, [selected?.type, paused, reduceMotion]);

  useEffect(() => {
    if (!selected || selected.type === 'meditating' || paused) return;
    if (reduceMotion) {
      walking.setValue(0);
      return;
    }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(walking, { toValue: 8, duration: 420, useNativeDriver: true }),
      Animated.timing(walking, { toValue: 0, duration: 420, useNativeDriver: true }),
    ]));
    animation.start();
    return () => { animation.stop(); walking.setValue(0); };
  }, [selected?.type, paused, reduceMotion]);

  const start = (type: ActivityType) => {
    const option = ACTIVITY_OPTIONS.find((item) => item.type === type);
    if (!option) return;
    setSeconds(0);
    setSteps(0);
    setDistanceKm(0);
    setSpeedKmh(0);
    stepBase.current = 0;
    distanceBase.current = 0;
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
      `Start ${option.label.toLowerCase()}?`,
      'The timer will begin after you confirm.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Start', onPress: () => {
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
      distanceBase.current = distanceKm;
      lastCoordinate.current = null;
    }
    setPaused((value) => !value);
  };

  const finish = () => {
    if (!selected) return;
    const record: ActivityRecord = {
      id: `${Date.now()}-${selected.type}`,
      type: selected.type,
      startedAt: new Date(sessionStartedAt.current ?? Date.now()).toISOString(),
      durationSeconds: seconds,
      steps: selected.tracksMovement && stepAccess ? steps : null,
      distanceKm: selected.needsLocation && locationAccess ? distanceKm : null,
      averageSpeedKmh: selected.needsLocation && locationAccess && seconds > 0 ? distanceKm / (seconds / 3600) : null,
    };
    onSave(record);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setSelected(null);
    setPaused(false);
    setShowHistory(true);
    setCompletedRecord(record);
  };

  if (selected) {
    const isMeditation = selected.type === 'meditating';
    const translateX = walking.interpolate({ inputRange: [0, 8], outputRange: [-4, 4] });
    return (
    <SafeAreaView style={[activityStyles.safe, isDark && activityStyles.safeDark]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <View style={activityStyles.session}>
          <Ionicons name={activityGlyph[selected.type]} size={42} color="#315D46" />
          <Text style={[activityStyles.sessionTitle, isDark && activityStyles.textDark]}>{selected.label}</Text>
          <Text style={activityStyles.timer}>{formatTime(seconds)}</Text>
          {isMeditation ? (
            <View style={activityStyles.breathWrap}>
              <Animated.View style={[activityStyles.breathCircle, { transform: [{ scale: breathing }] }]} />
              <Text style={activityStyles.breathText}>{paused ? 'Paused' : phase}</Text>
              <Text style={[activityStyles.breathHint, isDark && activityStyles.secondaryDark]}>Breathe in and out slowly</Text>
            </View>
          ) : selected.tracksMovement || selected.needsLocation ? (
            <View style={activityStyles.walkWrap}>
              <Animated.View style={{ transform: [{ translateX }, { translateY: walking }] }}><Ionicons name={activityGlyph[selected.type]} size={58} color="#315D46" /></Animated.View>
              <Text style={[activityStyles.walkHint, isDark && activityStyles.secondaryDark]}>{paused ? 'Paused' : selected.needsLocation && !locationAccess ? 'Allow location for distance and speed' : 'Keep moving at your own pace'}</Text>
            </View>
          ) : (
            <View style={activityStyles.walkWrap}><Text style={activityStyles.walkIcon}>{selected.icon}</Text><Text style={activityStyles.walkHint}>{paused ? 'Paused' : 'Take your time and focus on the activity'}</Text></View>
          )}
          {(selected.tracksMovement || selected.needsLocation) && <View style={[activityStyles.liveStats, isDark && activityStyles.surfaceDark]}>
            {selected.tracksMovement && <View style={activityStyles.liveStat}><Text style={activityStyles.liveLabel}>STEPS</Text><Text style={activityStyles.liveValue}>{stepAccess ? steps.toLocaleString() : '—'}</Text></View>}
            <View style={activityStyles.liveStat}><Text style={activityStyles.liveLabel}>DISTANCE</Text><Text style={activityStyles.liveValue}>{locationAccess ? distanceKm.toFixed(2) : '—'}<Text style={activityStyles.liveUnit}> km</Text></Text></View>
            <View style={activityStyles.liveStat}><Text style={activityStyles.liveLabel}>SPEED</Text><Text style={activityStyles.liveValue}>{locationAccess ? speedKmh.toFixed(1) : '—'}<Text style={activityStyles.liveUnit}> km/h</Text></Text></View>
          </View>}
          {selected.needsLocation && !locationAccess && <Text style={activityStyles.permissionHint}>Location permission is needed to measure distance and speed. The activity timer and step count still work without it.</Text>}
          <View style={activityStyles.controls}>
            <MotionPressable style={[activityStyles.pauseButton, isDark && activityStyles.pauseButtonDark]} onPress={togglePause}><Text style={[activityStyles.pauseText, isDark && activityStyles.textDark]}>{paused ? 'Resume' : 'Pause'}</Text></MotionPressable>
            <MotionPressable style={activityStyles.stopButton} onPress={finish}><Text style={activityStyles.stopText}>Stop & save</Text></MotionPressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (completedRecord) {
    const completedOption = ACTIVITY_OPTIONS.find((option) => option.type === completedRecord.type);
    const summaryStats = [
      { label: 'Duration', value: formatTime(completedRecord.durationSeconds), icon: 'time-outline' as const },
      ...(completedRecord.steps === null ? [] : [{ label: 'Steps', value: completedRecord.steps.toLocaleString(), icon: 'footsteps-outline' as const }]),
      ...(completedRecord.distanceKm === null ? [] : [{ label: 'Distance', value: `${completedRecord.distanceKm.toFixed(2)} km`, icon: 'navigate-outline' as const }]),
      ...(completedRecord.averageSpeedKmh === null ? [] : [{ label: 'Average speed', value: `${completedRecord.averageSpeedKmh.toFixed(1)} km/h`, icon: 'speedometer-outline' as const }]),
    ];
    return (
      <SafeAreaView style={[activityStyles.safe, isDark && activityStyles.safeDark]} edges={['top', 'left', 'right']}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <ScrollView contentContainerStyle={[activityStyles.page, wideLayout && activityStyles.pageWide]}>
          <View style={activityStyles.summaryHeader}>
            <View style={activityStyles.summaryCheck}><Ionicons name="checkmark" size={25} color="#FFFFFF" /></View>
            <Text style={[activityStyles.summaryEyebrow, isDark && activityStyles.secondaryDark]}>SESSION SAVED</Text>
            <Text style={[activityStyles.summaryTitle, isDark && activityStyles.textDark]}>{completedOption?.label ?? 'Activity'} complete</Text>
            <Text style={[activityStyles.summaryDate, isDark && activityStyles.secondaryDark]}>{new Date(completedRecord.startedAt).toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</Text>
          </View>
          <View style={activityStyles.summaryGrid}>
            {summaryStats.map((stat) => <View key={stat.label} style={[activityStyles.summaryStat, isDark && activityStyles.surfaceDark]}>
              <View style={activityStyles.summaryIcon}><Ionicons name={stat.icon} size={19} color="#315D46" /></View>
              <Text style={[activityStyles.summaryLabel, isDark && activityStyles.secondaryDark]}>{stat.label}</Text>
              <Text style={[activityStyles.summaryValue, isDark && activityStyles.textDark]}>{stat.value}</Text>
            </View>)}
          </View>
          <MotionPressable style={activityStyles.summaryDone} onPress={() => setCompletedRecord(null)} accessibilityRole="button">
            <Text style={activityStyles.summaryDoneText}>View activity history</Text>
          </MotionPressable>
        </ScrollView>
        <BottomTabBar activeTab={activeTab} onTabPress={onTabPress} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[activityStyles.safe, isDark && activityStyles.safeDark]} edges={['top', 'left', 'right']}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <ScrollView contentContainerStyle={[activityStyles.page, wideLayout && activityStyles.pageWide]}>
        <View style={activityStyles.header}><Text style={[activityStyles.title, isDark && activityStyles.textDark]}>Activity</Text><Text style={[activityStyles.subtitle, isDark && activityStyles.secondaryDark]}>A walk, a run, or a few quiet minutes.</Text></View>
        <MotionPressable style={activityStyles.monthCard} onPress={() => setShowHistory((value) => !value)} accessibilityRole="button">
          <Text style={activityStyles.monthLabel}>ACTIVITIES THIS MONTH</Text>
          <Text style={activityStyles.monthCount}>{thisMonth.length}</Text>
          <Text style={activityStyles.monthCaption}>{showHistory ? 'Tap to hide history' : 'Tap to view this month’s history'}</Text>
        </MotionPressable>
        <Text style={[activityStyles.sectionTitle, isDark && activityStyles.textDark]}>Choose an activity</Text>
        <View style={[activityStyles.options, wideLayout && activityStyles.optionsWide]}>
          {ACTIVITY_OPTIONS.map((option) => <MotionPressable key={option.type} style={[activityStyles.option, isDark && activityStyles.surfaceDark, wideLayout && activityStyles.optionWide]} onPress={() => confirmStart(option.type)} accessibilityRole="button" accessibilityLabel={`Choose ${option.label}`}>
            <View style={activityStyles.optionIconWrap}><Ionicons name={activityGlyph[option.type]} size={22} color="#315D46" /></View><Text style={[activityStyles.optionLabel, isDark && activityStyles.textDark]}>{option.label}</Text><Ionicons name="chevron-forward" size={18} color="#718077" />
          </MotionPressable>)}
        </View>
        {showHistory && <>
        <View style={activityStyles.historyHeader}><Text style={[activityStyles.sectionTitle, isDark && activityStyles.textDark]}>This month’s history</Text><Text style={activityStyles.historyCount}>{thisMonth.length}</Text></View>
        {thisMonth.length === 0 ? <Text style={[activityStyles.empty, isDark && activityStyles.surfaceDark, isDark && activityStyles.secondaryDark]}>Your completed activities will appear here.</Text> : thisMonth.map((item) => {
          const option = ACTIVITY_OPTIONS.find((entry) => entry.type === item.type);
          return <View key={item.id} style={[activityStyles.historyItem, isDark && activityStyles.surfaceDark]}>
            <View style={activityStyles.historyGlyph}><Ionicons name={activityGlyph[item.type]} size={20} color="#315D46" /></View>
            <View style={activityStyles.historyCopy}><Text style={[activityStyles.historyName, isDark && activityStyles.textDark]}>{option?.label ?? item.type}</Text><Text style={[activityStyles.historyDate, isDark && activityStyles.secondaryDark]}>{new Date(item.startedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {formatTime(item.durationSeconds)}</Text></View>
            {item.distanceKm !== null && <Text style={activityStyles.historyDistance}>{item.distanceKm.toFixed(2)} km</Text>}
          </View>;
        })}
        </>}
      </ScrollView>
      <BottomTabBar activeTab={activeTab} onTabPress={onTabPress} />
    </SafeAreaView>
  );
}

const activityStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F2F5F2' },
  safeDark: { backgroundColor: '#182720' }, surfaceDark: { backgroundColor: '#263930', borderColor: '#344B3C' }, textDark: { color: '#EFF6F0' }, secondaryDark: { color: '#B7C6BA' }, pauseButtonDark: { backgroundColor: '#34473A' },
  page: { padding: 22, paddingBottom: 112 },
  pageWide: { width: '100%', maxWidth: 900, alignSelf: 'center' },
  header: { marginTop: 12, marginBottom: 20 },
  title: { color: '#1D2D28', fontSize: 32, fontWeight: '700' },
  subtitle: { color: '#68766F', fontSize: 15, marginTop: 6 },
  monthCard: { backgroundColor: '#193C35', borderRadius: 16, padding: 22, marginBottom: 25 },
  monthLabel: { color: '#D4E2D9', fontSize: 12, letterSpacing: 0.8, fontWeight: '700' },
  monthCount: { color: '#fff', fontSize: 44, fontWeight: '700', marginTop: 7 },
  monthCaption: { color: '#D4E2D9', fontSize: 13, marginTop: 2 },
  sectionTitle: { color: '#24342D', fontSize: 19, fontWeight: '700' },
  options: { marginTop: 12, marginBottom: 22 },
  optionsWide: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  option: { width: '100%', minHeight: 68, backgroundColor: '#FFFFFF', borderRadius: 16, paddingHorizontal: 13, paddingVertical: 11, marginBottom: 9, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#E1E8E1' },
  optionWide: { width: '48%' },
  optionIconWrap: { width: 42, height: 42, borderRadius: 13, backgroundColor: '#E8F0E9', alignItems: 'center', justifyContent: 'center' }, optionLabel: { color: '#24342D', fontSize: 15, fontWeight: '600', marginLeft: 12, flex: 1 },
  historyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  historyCount: { color: '#315D46', fontSize: 14, fontWeight: '700' },
  empty: { color: '#68766F', fontSize: 14, lineHeight: 20, padding: 18, backgroundColor: '#FFFFFF', borderRadius: 16 },
  historyItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 15, marginBottom: 9, borderWidth: 1, borderColor: '#E1E8E1' },
  historyGlyph: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8F0E9' }, historyCopy: { flex: 1 }, historyName: { color: '#24342D', fontSize: 14, fontWeight: '600' }, historyDate: { color: '#68766F', fontSize: 12, marginTop: 4 }, historyDistance: { color: '#315D46', fontSize: 13, fontWeight: '700' },
  summaryHeader: { alignItems: 'center', marginTop: 28, marginBottom: 28 },
  summaryCheck: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#315D46', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  summaryEyebrow: { color: '#68766F', fontSize: 12, letterSpacing: 1, fontWeight: '700' },
  summaryTitle: { color: '#1D2D28', fontSize: 28, fontWeight: '700', marginTop: 7, textAlign: 'center' },
  summaryDate: { color: '#68766F', fontSize: 14, marginTop: 7, textAlign: 'center' },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  summaryStat: { width: '48%', minHeight: 120, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#E1E8E1' },
  summaryIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#E8F0E9', alignItems: 'center', justifyContent: 'center' },
  summaryLabel: { color: '#68766F', fontSize: 13, marginTop: 12 },
  summaryValue: { color: '#24342D', fontSize: 19, fontWeight: '700', marginTop: 3 },
  summaryDone: { minHeight: 52, justifyContent: 'center', alignItems: 'center', borderRadius: 14, backgroundColor: '#315D46', marginTop: 24 },
  summaryDoneText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  session: { flex: 1, alignItems: 'center', padding: 24, justifyContent: 'center' },
  back: { position: 'absolute', left: 22, top: 16, minHeight: 44, justifyContent: 'center' }, backText: { color: '#315D46', fontSize: 15, fontWeight: '600' },
  sessionIcon: { fontSize: 42 }, sessionTitle: { color: '#1D2D28', fontSize: 26, fontWeight: '700', marginTop: 9 }, timer: { color: '#315D46', fontSize: 52, fontWeight: '700', fontVariant: ['tabular-nums'], marginTop: 10 },
  walkWrap: { height: 160, alignItems: 'center', justifyContent: 'center' }, walkIcon: { fontSize: 58 }, walkHint: { color: '#68766F', fontSize: 14, marginTop: 12 },
  breathWrap: { height: 200, width: '100%', alignItems: 'center', justifyContent: 'center' }, breathCircle: { position: 'absolute', width: 154, height: 154, borderRadius: 77, backgroundColor: '#E5EFE7', borderWidth: 1, borderColor: '#D5E3D7' }, breathText: { color: '#315D46', fontSize: 22, fontWeight: '700' }, breathHint: { color: '#68766F', fontSize: 14, marginTop: 8 },
  liveStats: { flexDirection: 'row', width: '100%', backgroundColor: '#FFFFFF', borderRadius: 16, paddingVertical: 16, marginTop: 8, borderWidth: 1, borderColor: '#E1E8E1' }, liveStat: { flex: 1, alignItems: 'center' }, liveLabel: { color: '#718077', fontSize: 11, fontWeight: '700' }, liveValue: { color: '#24342D', fontSize: 16, fontWeight: '700', marginTop: 6 }, liveUnit: { color: '#68766F', fontSize: 11, fontWeight: '500' },
  permissionHint: { color: '#68766F', textAlign: 'center', fontSize: 13, lineHeight: 19, marginTop: 12 },
  controls: { flexDirection: 'row', gap: 12, width: '100%', marginTop: 24 }, pauseButton: { flex: 1, minHeight: 52, padding: 15, borderRadius: 14, backgroundColor: '#E4EBE5', alignItems: 'center', justifyContent: 'center' }, pauseText: { color: '#24342D', fontSize: 15, fontWeight: '600' }, stopButton: { flex: 1, minHeight: 52, padding: 15, borderRadius: 14, backgroundColor: '#315D46', alignItems: 'center', justifyContent: 'center' }, stopText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});
