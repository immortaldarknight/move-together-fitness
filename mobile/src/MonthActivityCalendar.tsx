import { useLanguage, type Translate } from './Language';
import React, { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ActivityRecord, ActivityType } from './activityHistory';
import type { Earnings } from './statPoints';
import { calendarData, type CalendarDay } from './calendarData';
import { darkColors, darkStyles, useAppTheme } from './AppTheme';
import { MotionPressable } from './MotionPressable';
import { SavedWorkout } from './ActivityScreen';

const tones: Record<ActivityType, [string, string]> = {
  walking: ['#127454', '#80DEAF'], jogging: ['#047993', '#67D7DF'],
  running: ['#C25128', '#FFA47D'], cycling: ['#365CB9', '#9BB6FF'],
  strength: ['#A33862', '#FF9BBF'], yoga: ['#7753B3', '#C8ABFF'],
  meditating: ['#96600B', '#F6CA77'],
};

function duration(seconds: number, t: Translate) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours && `${hours} ${t("hr")}`, minutes && `${minutes} ${t("min")}`, !hours && seconds % 60 && `${seconds % 60} ${t("sec")}`].filter(Boolean).join(' ') || '0 ' + t('min');
}

const circumference = Math.PI * 28;

const views = ['Rings', 'Streaks', 'Heat', 'Points'] as const;
type CalendarView = typeof views[number];
const signed = (value: number) => value > 0 ? `+${value}` : String(value);
const heatColors = ['#DBF1E3', '#ABE0BE', '#71CA96', '#34805A', '#14543C'];
const heatDark = ['#2F5345', '#396C56', '#428263', '#85D6AC', '#B8F0C9'];
const gold = (dark: boolean) => dark ? '#FAD486' : '#935A06';

function DayMark({ day, view, longest }: { day: CalendarDay; view: CalendarView; longest: number }) {
  const { isDark } = useAppTheme();
  if (view === 'Points') {
    if (day.points == null) return <Text style={[styles.missing, isDark && darkStyles.secondaryDark]}>—</Text>;
    return (
      <View style={styles.points}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.value, isDark && darkStyles.textDark]}>{day.points}</Text>
        {day.delta != null && (
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.change, {
            color: day.delta < 0 ? (isDark ? '#FFBEB1' : '#A23E30') : (isDark ? darkColors.accent : '#226342'),
          }]}>{signed(day.delta)}</Text>
        )}
      </View>
    );
  }
  if (!day.seconds) return null;

  if (view === 'Streaks') {
    const accent = isDark ? darkColors.accent : '#25764F';
    return (
      <View style={styles.trail}>
        {(day.before || day.after) && (
          <View style={[styles.link, {
            left: day.before ? -1 : '50%', right: day.after ? -1 : '50%',
            backgroundColor: accent,
          }]} />
        )}
        <View style={[styles.node, { backgroundColor: accent }]}>
          <Text maxFontSizeMultiplier={1.2} adjustsFontSizeToFit numberOfLines={1}
            style={[styles.small, { color: isDark ? '#123624' : '#FFFFFF' }]}>{day.streak}</Text>
        </View>
      </View>
    );
  }
  if (view === 'Heat') {
    const level = Math.min(4, Math.floor(5 * day.seconds / longest));
    return (
      <View style={[styles.square, { backgroundColor: (isDark ? heatDark : heatColors)[level] }]}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.small, {
          color: (isDark ? level >= 3 : level < 3) ? '#103523' : '#FFFFFF',
        }]}>{day.seconds < 60 ? '<1' : Math.floor(day.seconds / 60)}</Text>
      </View>
    );
  }

  const main = day.parts[0];
  const color = (type: ActivityType) => tones[type][isDark ? 1 : 0];
  let offset = 0;
  return (
    <View style={styles.ring}>
      <Svg width={32} height={32} style={StyleSheet.absoluteFill}>
        <Circle cx={16} cy={16} r={14} stroke={isDark ? '#496355' : '#E2ECE6'} strokeWidth={3} fill="none" />
        {day.parts.map(part => {
          const angle = -90 + offset * 360;
          const fraction = part.seconds / longest;
          offset += fraction;
          return <Circle key={part.type} cx={16} cy={16} r={14} fill="none" strokeWidth={3}
            stroke={color(part.type)} transform={`rotate(${angle} 16 16)`}
            strokeDasharray={[fraction * circumference, circumference]} />;
        })}
      </Svg>
      <MaterialCommunityIcons name={main.icon} size={17} color={color(main.type)} />
    </View>
  );
}

type Props = { current: Date; history: ActivityRecord[]; ledger: Earnings; partial: boolean };

export default React.memo(function MonthActivityCalendar({ current, history, ledger, partial }: Props) {
  const { t, locale } = useLanguage();
  const { isDark } = useAppTheme();
  const [selection, setSelection] = useState<number | null>(null);
  const [view, setView] = useState<CalendarView>('Rings');
  const [workout, setWorkout] = useState<ActivityRecord | null>(null);
  const { days, longest, bestStreak, recordDays } = React.useMemo(
    () => calendarData(current, history, ledger, t), [current, history, ledger, t],
  );
  const year = current.getFullYear();
  const month = current.getMonth();
  const today = current.getDate();
  const start = new Date(year, month, 1).getDay();
  const latest = days.filter(day => view === 'Points' ? day.points != null : day.seconds > 0).pop();
  const active = selection ?? latest?.date ?? today;
  const chosen = days[active - 1];
  const nextRecord = recordDays.find(day => day.date > active) ?? recordDays[0];
  const ink = isDark && darkStyles.textDark;
  const muted = isDark && darkStyles.secondaryDark;
  const hint = {
    Rings: longest ? t("Full ring = {time} · Tap a day for details", { time: duration(longest, t) }) : t("Save a workout to start your first ring."),
    Streaks: bestStreak ? t("Best streak reached this month · {n} {days}", { n: bestStreak, days: bestStreak === 1 ? t("day") : t("days") }) : t("Log workouts on consecutive days to build a streak."),
    Heat: t("Workout minutes · Stronger color means more time."),
    Points: partial
      ? Platform.OS === "android" ? t("Includes only steps and distance recorded during workouts.") : t("7-day subtotal from workout steps and distance. Full Stat Points need Apple Health.")
      : t("Each total includes that day and the six days before it."),
  };
  return (
    <View style={[styles.card, isDark && darkStyles.surfaceDark]}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, ink]}>{current.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</Text>
        {nextRecord && (
          <MotionPressable style={styles.crownButton} accessibilityRole="button"
            accessibilityLabel={t("{n} record days. Jump to the next personal best", { n: recordDays.length })}
            haptic="selection" onPress={() => { setView('Rings'); setSelection(nextRecord.date); }}>
            <MaterialCommunityIcons name="crown" size={18} color={gold(isDark)} />
            <Text style={[styles.badgeText, { color: gold(isDark) }]}>{recordDays.length} {recordDays.length === 1 ? t("record day") : t("record days")}</Text>
          </MotionPressable>
        )}
      </View>
      <View style={[styles.tabs, isDark && styles.tabsDark]} accessibilityRole="tablist">
        {views.map(name => {
          const selected = name === view;
          return (
            <MotionPressable key={name} motion="tile" haptic={selected ? undefined : 'selection'}
              accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => setView(name)}
              style={[styles.tab, selected && (isDark ? styles.activeDark : styles.active)]}>
              <Text style={[styles.tabText, muted, selected && styles.tabSelected, selected && ink]}>{t(name)}</Text>
            </MotionPressable>
          );
        })}
      </View>
      <Text style={[styles.hint, muted]}>{hint[view]}</Text>
      <View style={styles.grid}>
        {Array.from({ length: 7 }, (_, index) => <Text key={index} style={[styles.weekday, muted]}>{new Date(2024, 0, 7 + index).toLocaleDateString(locale, { weekday: 'narrow' })}</Text>)}
        {Array.from({ length: start }, (_, index) => <View key={`blank-${index}`} style={styles.cell} />)}
        {days.map(day => {
          const selected = day.date === active;
          const future = day.date > today;
          const record = view === 'Rings' && day.records.length > 0;
          const summary = view === 'Points'
            ? day.points == null ? t("No score") : `${day.points} ${partial ? t("partial points") : t("Stat Points")}${day.delta == null ? '' : ', ' + t('change') + ' ' + signed(day.delta)}`
            : view === 'Streaks' ? t("{n} consecutive days", { n: day.streak })
            : day.parts.map(p => t(p.label) + ' ' + duration(p.seconds, t)).join(', ') || t("No workouts");
          return (
            <MotionPressable key={day.date} motion="tile" disabled={future} haptic={selected ? undefined : 'selection'}
              style={[styles.cell, selected && (isDark ? darkStyles.insetDark : styles.selected), future && styles.future]}
              accessibilityRole="button" accessibilityState={{ selected, disabled: future }}
              accessibilityLabel={`${new Date(year, month, day.date).toLocaleDateString(locale)}. ${future ? '' : summary}${record ? '. ' + t('Personal best') : ''}`}
              onPress={() => setSelection(day.date)}>
              <View style={styles.dateRow}>
                <Text maxFontSizeMultiplier={1.35} style={[styles.number, muted, day.date === today && styles.today]}>{day.date}</Text>
                {record && <MaterialCommunityIcons name="crown" color={gold(isDark)} size={13} />}
              </View>
              {!future && <DayMark view={view} day={day} longest={longest} />}
            </MotionPressable>
          );
        })}
      </View>
      <View style={[styles.detail, isDark && { borderTopColor: darkColors.border }]}>
        <View style={styles.dateNav}>
          <MotionPressable accessibilityRole="button" accessibilityLabel={t("Previous day")} disabled={active === 1}
            style={[styles.arrow, active === 1 && styles.future]} motion="icon" haptic="selection" onPress={() => setSelection(active - 1)}>
            <MaterialCommunityIcons name="chevron-left" size={23} color={isDark ? darkColors.accent : '#286044'} />
          </MotionPressable>
          <View style={styles.dayHeading} accessibilityLiveRegion="polite">
            <Text style={[styles.label, ink]}>{new Date(year, month, active).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })}</Text>
            <Text style={[styles.total, isDark && darkStyles.accentDark]}>
              {chosen.seconds ? duration(chosen.seconds, t) + ' ' + t("active") : t("No workouts logged")}
            </Text>
          </View>
          <MotionPressable accessibilityRole="button" accessibilityLabel={t("Next day")} disabled={active >= today}
            style={[styles.arrow, active >= today && styles.future]} motion="icon" haptic="selection" onPress={() => setSelection(active + 1)}>
            <MaterialCommunityIcons name="chevron-right" size={23} color={isDark ? darkColors.accent : '#286044'} />
          </MotionPressable>
        </View>
        {view === 'Points' && (
          <Text style={[styles.insight, ink]}>
            {chosen.points == null ? t("No point data for this day") :
              t("{points} {label}\n{earned} earned · {expired} expired", { points: chosen.points, label: partial ? t("partial points") : t("Stat Points"), earned: chosen.earned, expired: chosen.expired })}
          </Text>
        )}
        {view === 'Streaks' && chosen.streak > 0 && (
          <Text style={[styles.insight, ink]}>{t("Day {n} of your streak", { n: chosen.streak })}</Text>
        )}
        {view === 'Rings' && chosen.records.map(win => (
          <View key={win} style={styles.row}>
            <MaterialCommunityIcons name="crown" size={19} color={gold(isDark)} />
            <Text style={[styles.record, { color: gold(isDark) }]}>{win}</Text>
          </View>
        ))}
        {chosen.sessions.map(item => {
          const part = chosen.parts.find(option => option.type === item.type)!;
          return (
            <MotionPressable key={item.id} motion="card" style={[styles.row, styles.session]} onPress={() => setWorkout(item)}
              accessibilityRole="button" accessibilityHint={t("Opens the saved workout")}>
              <MaterialCommunityIcons name={part.icon} size={21} color={tones[part.type][isDark ? 1 : 0]} />
              <View style={styles.sessionName}>
                <Text style={[styles.activity, ink]}>{t(part.label)}</Text>
                <Text style={[styles.startTime, muted]}>{new Date(item.startedAt).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}</Text>
              </View>
              <Text style={[styles.time, ink]}>{duration(item.durationSeconds, t)}</Text>
              <MaterialCommunityIcons name="chevron-right" size={18} color={isDark ? darkColors.muted : '#526557'} />
            </MotionPressable>
          );
        })}
      </View>
      {workout && <SavedWorkout record={workout} origin="Calendar" onClose={() => setWorkout(null)} />}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, paddingHorizontal: 8, paddingTop: 6, paddingBottom: 14, borderWidth: 1, borderColor: '#E1E8E1' },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 8, minHeight: 44 },
  title: { fontSize: 17, fontWeight: '700', color: '#22392C', paddingVertical: 8 },
  crownButton: { minHeight: 44, flexDirection: 'row', gap: 4, alignItems: 'center' },
  badgeText: { fontSize: 12, fontWeight: '600' },
  tabs: { flexDirection: 'row', borderRadius: 13, padding: 3, backgroundColor: '#EDF2EF' },
  tabsDark: { backgroundColor: '#182A22' },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  active: { backgroundColor: '#FFFFFF', boxShadow: '0 1px 4px rgba(17,40,28,0.14)' },
  activeDark: { backgroundColor: '#3B594A' },
  tabText: { fontWeight: '500', fontSize: 13, color: '#526557', textAlign: 'center' },
  tabSelected: { fontWeight: '700', color: '#1B5437' },
  hint: { fontSize: 12, lineHeight: 17, color: '#526557', marginTop: 10, marginHorizontal: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 6, rowGap: 2 },
  weekday: { width: '14.28%', textAlign: 'center', fontSize: 11, fontWeight: '600', color: '#576D60', paddingVertical: 5 },
  cell: { width: '14.28%', borderRadius: 12, minHeight: 59, paddingVertical: 3, gap: 2, alignItems: 'center' },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 1 },
  number: { fontSize: 12, fontWeight: '500', color: '#42584A', minWidth: 19, lineHeight: 19, textAlign: 'center' },
  today: { backgroundColor: '#286044', color: '#FFFFFF', borderRadius: 9, overflow: 'hidden', fontWeight: '700' },
  selected: { backgroundColor: '#E7F2EB' },
  future: { opacity: 0.42 },
  ring: { height: 32, width: 32, alignItems: 'center', justifyContent: 'center' },
  square: { height: 31, width: 31, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  small: { fontSize: 12, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  trail: { height: 32, width: '100%', justifyContent: 'center', alignItems: 'center' },
  link: { position: 'absolute', top: 14, height: 4, boxShadow: '0 0 6px rgba(67,206,140,0.55)' },
  node: { width: 25, height: 25, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  points: { minHeight: 32, width: '96%', alignItems: 'center', justifyContent: 'center' },
  value: { color: '#22392C', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  change: { fontSize: 10, fontWeight: '600' },
  missing: { fontSize: 13, color: '#63756A', lineHeight: 30 },
  detail: { marginTop: 12, marginHorizontal: 8, borderTopColor: '#DFE8E1', borderTopWidth: 1, paddingTop: 10, gap: 10 },
  dateNav: { flexDirection: 'row', alignItems: 'center' },
  arrow: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center' },
  dayHeading: { flex: 1, alignItems: 'center', gap: 3 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  label: { color: '#22392C', fontWeight: '700', fontSize: 15 },
  total: { color: '#286044', fontSize: 13, fontWeight: '600' },
  insight: { fontSize: 14, textAlign: 'center', color: '#22392C', fontWeight: '600' },
  record: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  session: { minHeight: 44 },
  sessionName: { flex: 1 },
  activity: { fontWeight: '600', color: '#22392C', fontSize: 14 },
  startTime: { color: '#526557', fontSize: 12, marginTop: 2 },
  time: { color: '#22392C', fontSize: 14, fontVariant: ['tabular-nums'] },
});
