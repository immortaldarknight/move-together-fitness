import { ACTIVITY_OPTIONS } from './activityHistory';
import { useLanguage } from './Language';
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { MotionPressable } from './MotionPressable';
import { askCoach, recapPrompt, type CoachMessage, type CoachMetrics, type WorkoutFacts } from './chatService';
import { useDictation } from './useDictation';
import { isAudioStopRequest, useReplyAudio } from './useReplyAudio';
import { darkColors, darkStyles, useAppTheme } from './AppTheme';

const starterPrompts = [
  'How can I earn more Stat Points today?',
  'Make me a beginner 3-day gym schedule.',
  'How can I build a steady fitness routine?',
];

type CoachScreenProps = {
  metrics?: CoachMetrics;
  workout?: WorkoutFacts;
  recap?: string;
  onBack: () => void;
};

export default function CoachScreen({ metrics, onBack, workout, recap }: CoachScreenProps) {
  const { t, language } = useLanguage();
  const { isDark, reduceMotion } = useAppTheme();
  const [messages, setMessages] = useState<CoachMessage[]>([
    { role: 'assistant', content: recap || t("Hi, I’m your Move Together coach. Ask how Stat Points work, how to make progress today, or for a realistic gym schedule.") },
  ]);
  const [draft, setDraft] = useState('');
  const [includeMetrics, setIncludeMetrics] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const audio = useReplyAudio(language);
  const voice = useDictation(text => {
    const combined = [draft.trim(), text].filter(Boolean).join(' ');
    setDraft(combined.slice(0, 1600));
    if (combined.length > 1600) setError(t("Draft shortened to 1,600 characters. Review before sending."));
  }, setError);
  const canSend = !!draft.trim() && !sending && !voice.busy;
  const scrollRef = useRef<any>(null);

  useEffect(() => { scrollRef.current?.scrollToEnd({ animated: !reduceMotion }); }, [messages, sending, error, reduceMotion]);

  const sendMessage = async (text = draft) => {
    const content = text.trim();
    if (!content || sending || voice.busy) return;
    if (audio.current && isAudioStopRequest(content)) {
      audio.stop();
      setDraft('');
      setError('');
      return;
    }
    const nextMessages: CoachMessage[] = [...messages, { role: 'user', content }];
    setMessages(nextMessages);
    setDraft('');
    setError('');
    setSending(true);
    try {
      const reply = await askCoach(workout ? [recapPrompt, ...nextMessages] : nextMessages, includeMetrics ? metrics : undefined, workout, language);
      setMessages([...nextMessages, { role: 'assistant', content: reply }]);
    } catch (reason) {
      setMessages(messages);
      setDraft(content);
      setError(reason instanceof Error ? reason.message : t("The coach could not reply. Try again."));
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, isDark && styles.safeDark]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <KeyboardAvoidingView style={styles.layout} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={6}>
        <View style={[styles.header, isDark && styles.headerDark]}>
          <MotionPressable motion="icon" style={styles.back} onPress={onBack} accessibilityRole="button" accessibilityLabel={workout ? t("Back to summary") : t("Back to home")}>
            <Ionicons name="chevron-back" size={23} color={isDark ? darkColors.accent : '#315D46'} />
          </MotionPressable>
          <View style={styles.titleWrap}>
            <Text style={[styles.eyebrow, isDark && styles.secondaryDark]}>SARVAM 105B</Text>
            <Text style={[styles.title, isDark && styles.textDark]}>{workout ? t("Workout coach") : t("Fitness coach")}</Text>
          </View>
          <View style={[styles.badge, isDark && styles.insetDark]}><Ionicons name="sparkles" size={19} color={isDark ? darkColors.accent : '#315D46'} /></View>
        </View>

        <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled">
          {workout ? <Text style={[styles.privacyCopy, isDark && styles.secondaryDark]}>{t("Talking about your {activity} session. Only its recorded stats and this conversation are shared with the coach.", { activity: t(ACTIVITY_OPTIONS.find(option => option.type === workout.type)?.label ?? workout.type).toLowerCase() })}</Text> :
          <View style={[styles.privacyCard, isDark && styles.surfaceDark]}>
            <View style={styles.privacyText}>
              <Text style={[styles.privacyTitle, isDark && styles.textDark]}>{t("Personalize with today’s activity")}</Text>
              <Text style={[styles.privacyCopy, isDark && styles.secondaryDark]}>{t("When on, this sends your Stat Points, steps, active calories, and distance to Sarvam for the reply. Weight, sleep, and heart rate are never included.")}</Text>
            </View>
            <Switch value={includeMetrics} onValueChange={setIncludeMetrics} trackColor={{ false: '#CDD8CE', true: '#83B68D' }} thumbColor="#FFFFFF" accessibilityLabel={t("Include today's activity metrics")} />
          </View>}

          {messages.map((message, index) => {
            const selected = audio.current?.index === index;
            const loading = selected && audio.current?.loading;
            const label = loading ? t('Cancel audio') : selected ? t('Stop audio') : t('Listen');
            const color = isDark ? darkColors.accent : '#315D46';
            return (
            <View key={`${index}-${message.role}`} style={[styles.bubble, message.role === 'user' ? styles.userBubble : isDark ? styles.assistantBubbleDark : styles.assistantBubble]}>
              <Text style={[styles.messageText, message.role === 'user' ? styles.userText : isDark && styles.textDark]}>{message.content}</Text>
              {message.role === 'assistant' && (
                <MotionPressable accessibilityRole="button" accessibilityLabel={label}
                  accessibilityHint={selected ? undefined : t('Read this reply aloud with Sarvam Bulbul')}
                  motion="button" haptic="selection" disabled={voice.busy}
                  onPress={() => audio.toggle(index, message.content)}
                  style={[styles.listen, isDark && styles.insetDark, voice.busy && styles.sendDisabled]}>
                  <Ionicons name={loading ? 'hourglass-outline' : selected ? 'stop-circle' : 'volume-medium-outline'}
                    color={color} size={19} />
                  <Text style={[styles.listenText, { color }]}>{label}</Text>
                </MotionPressable>
              )}
              {audio.error?.index === index && <Text accessibilityRole="alert"
                style={[styles.error, isDark && styles.errorDark]}>{t(audio.error.message)}</Text>}
            </View>
            );
          })}

          {messages.length === 1 && (
            <View style={styles.promptList}>
              {(workout ? [t("What should I try next time?"), t("How can I build on this during the week?")] : starterPrompts.map(key => t(key))).map((prompt) => (
                <MotionPressable key={prompt} motion="card" accessibilityRole="button" style={[styles.prompt, isDark && styles.insetDark]} onPress={() => sendMessage(prompt)}>
                  <Text style={[styles.promptText, isDark && styles.accentDark]}>{prompt}</Text>
                  <Ionicons name="arrow-up" size={17} color={isDark ? darkColors.accent : '#315D46'} />
                </MotionPressable>
              ))}
            </View>
          )}
          {sending && <View style={[styles.bubble, isDark ? styles.assistantBubbleDark : styles.assistantBubble]}><Text style={[styles.typing, isDark && styles.secondaryDark]}>{t("Thinking…")}</Text></View>}
          {!!error && <Text style={[styles.error, isDark && styles.errorDark]}>{t(error)}</Text>}
        </ScrollView>

        <View style={styles.voice}>
          <MotionPressable accessibilityRole="button" disabled={sending || (voice.busy && !voice.recording)}
            onPress={() => {
              audio.stop();
              return voice.recording ? voice.finish() : voice.start();
            }} style={styles.voiceAction}>
            <Ionicons name={voice.recording ? 'stop-circle' : 'mic-outline'} size={20}
              color={voice.recording ? '#DD514A' : isDark ? darkColors.accent : '#315D46'} />
            <Text style={[styles.promptText, { flex: 0 }, isDark && styles.accentDark]}>
              {voice.recording ? t("Stop & transcribe") : voice.phase === 'starting' ? t("Starting…") : voice.busy ? t("Transcribing…") : t("Dictate")}
            </Text>
          </MotionPressable>
          {voice.recording ? <MotionPressable style={styles.voiceAction} onPress={() => voice.finish(true)} accessibilityRole="button">
            <Text style={[styles.error, isDark && styles.errorDark]}>{t("Cancel")}</Text>
          </MotionPressable> : <Text style={[styles.privacyCopy, isDark && styles.secondaryDark]}>{t("Sarvam · 27 sec max")}</Text>}
        </View>
        <View style={[styles.composer, { marginTop: 0 }, isDark && styles.surfaceDark]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            editable={!voice.busy && !sending}
            submitBehavior="submit"
            placeholder={voice.recording ? t("Listening…") : workout ? t("Ask about this session") : t("Ask about your score or routine")}
            placeholderTextColor={isDark ? darkColors.placeholder : '#5D7164'}
            style={[styles.input, isDark && styles.textDark]}
            multiline
            maxLength={1600}
            returnKeyType="send"
            onSubmitEditing={() => sendMessage()}
            accessibilityLabel={t("Message the fitness coach")}
          />
          <MotionPressable motion="icon" haptic="light" style={[styles.send, !canSend && styles.sendDisabled]} disabled={!canSend} onPress={() => sendMessage()} accessibilityRole="button" accessibilityLabel={t("Send message")}>
            <Ionicons name="arrow-up" size={20} color="#FFFFFF" />
          </MotionPressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F2F5F2' },
  ...darkStyles,
  layout: { flex: 1 },
  listen: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44,
    paddingHorizontal: 12, marginTop: 9, borderRadius: 16, backgroundColor: '#EAF3EC' },
  listenText: { flexShrink: 1, fontSize: 14, fontWeight: '600' },
  voice: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 19 },
  voiceAction: { flexDirection: 'row', gap: 5, alignItems: 'center', minHeight: 44 },
  header: { minHeight: 72, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#D8E1D9' },
  headerDark: { borderBottomColor: '#344B3C' },
  back: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  titleWrap: { flex: 1, marginLeft: 4 },
  eyebrow: { color: '#66766D', fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  title: { color: '#1D2D28', fontSize: 21, fontWeight: '700', marginTop: 2 },
  badge: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#E4EEE5', alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  messages: { padding: 17, paddingBottom: 18, gap: 11 },
  privacyCard: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 13, marginBottom: 7, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.72)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.96)' },
  privacyText: { flex: 1 },
  privacyTitle: { color: '#26372E', fontSize: 13, fontWeight: '700' },
  privacyCopy: { color: '#55695C', fontSize: 11, lineHeight: 16, marginTop: 4 },
  bubble: { maxWidth: '88%', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16 },
  assistantBubble: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF', borderBottomLeftRadius: 5, borderWidth: 1, borderColor: '#E3EAE3' },
  assistantBubbleDark: { alignSelf: 'flex-start', backgroundColor: '#263930', borderBottomLeftRadius: 5, borderWidth: 1, borderColor: '#344B3C' },
  userBubble: { alignSelf: 'flex-end', backgroundColor: '#315D46', borderBottomRightRadius: 5 },
  messageText: { color: '#26372E', fontSize: 14, lineHeight: 20 },
  userText: { color: '#FFFFFF' },
  typing: { color: '#55695C', fontSize: 13 },
  promptList: { gap: 8, marginTop: 4 },
  prompt: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 14, backgroundColor: 'rgba(232,240,233,0.68)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.94)' },
  promptText: { flex: 1, color: '#315D46', fontSize: 13, fontWeight: '600' },
  error: { color: '#A43F37', fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 9, margin: 13, padding: 8, paddingLeft: 13, borderRadius: 19, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DDE6DE' },
  input: { flex: 1, maxHeight: 110, minHeight: 42, color: '#24342D', fontSize: 14, lineHeight: 20, paddingTop: 10, paddingBottom: 8 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#315D46', alignItems: 'center', justifyContent: 'center' },
  sendDisabled: { opacity: 0.45 },
});
