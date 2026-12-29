import { useLanguage } from './Language';
import React, { useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { askCoach, recapPrompt } from './chatService';
import type { ActivityRecord } from './activityHistory';
import { darkColors, darkStyles, useAppTheme } from './AppTheme';
import CoachScreen from './CoachScreen';
import { MotionPressable } from './MotionPressable';

export const AccountId = React.createContext('');
const pending = new Map<string, Promise<string>>();

export default function WorkoutRecap({ record }: { record: ActivityRecord }) {
  const { t, language } = useLanguage();
  const owner = useContext(AccountId);
  const key = 'move-together.recap.v1:' + owner + ':' + record.id + (language === 'en' ? '' : ':' + language);
  const { isDark, reduceMotion } = useAppTheme();
  const [summary, setSummary] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chat, setChat] = useState(false);
  const { type, durationSeconds, steps, distanceKm, averageSpeedKmh } = record;
  const facts = { type, durationSeconds, steps, distanceKm, averageSpeedKmh };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setSummary('');
    setError('');
    const existing = pending.get(key) ?? AsyncStorage.getItem(key);
    existing.then(value => { if (active && value) setSummary(value); })
      .catch(() => {}).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [key]);

  async function generate() {
    setLoading(true);
    setError('');
    try {
      if (!pending.has(key)) {
        const request = askCoach([recapPrompt], undefined, facts, language).then(async text => {
          await AsyncStorage.setItem(key, text).catch(() => {});
          return text;
        }).finally(() => pending.delete(key));
        pending.set(key, request);
      }
      setSummary(await pending.get(key)!);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not summarize this session."));
    } finally { setLoading(false); }
  }

  return <View style={[styles.card, isDark && darkStyles.surfaceDark]}>
    <View style={styles.row}>
      <Ionicons name="sparkles" size={18} color={isDark ? darkColors.accent : '#315D46'} />
      <Text style={[styles.title, isDark && darkStyles.textDark]}>{t("Sarvam 105B · Session recap")}</Text>
    </View>
    <Text selectable style={[styles.body, isDark && darkStyles.secondaryDark]}>
      {summary || t("Send the activity type, duration and available movement stats to Sarvam for a short recap. Your route stays private.")}
    </Text>
    {!!error && <Text style={{ color: isDark ? '#FFB4AB' : '#97302A' }}>{t(error)}</Text>}
    <MotionPressable accessibilityRole="button" disabled={loading} style={[styles.row, styles.button, isDark && darkStyles.insetDark]}
      onPress={() => summary ? setChat(true) : generate()}>
      {loading ? <ActivityIndicator color={isDark ? darkColors.accent : '#315D46'} /> :
        <Text style={[styles.action, isDark && darkStyles.accentDark]}>{summary ? t("Continue chat") : error ? t("Retry summary") : t("Summarize with AI")}</Text>}
    </MotionPressable>
    {chat && <Modal animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={() => setChat(false)}>
      <SafeAreaProvider><CoachScreen workout={facts} recap={summary} onBack={() => setChat(false)} /></SafeAreaProvider>
    </Modal>}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFF', borderRadius: 16, marginTop: 18, padding: 17, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontWeight: '700', fontSize: 16, color: '#24342D' },
  body: { lineHeight: 22, fontSize: 15, color: '#44594C' },
  button: { minHeight: 46, backgroundColor: '#E8F2E9', borderRadius: 13, justifyContent: 'center' },
  action: { color: '#315D46', fontWeight: '600', fontSize: 15 },
});
