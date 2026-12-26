import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { MotionPressable } from './MotionPressable';
import { askCoach, type CoachMessage, type CoachMetrics } from './chatService';
import { darkColors, darkStyles, useAppTheme } from './AppTheme';

const starterPrompts = [
  'How can I earn more Stat Points today?',
  'Make me a beginner 3-day gym schedule.',
  'How can I build a steady fitness routine?',
];

type CoachScreenProps = {
  metrics: CoachMetrics;
  onBack: () => void;
};

export default function CoachScreen({ metrics, onBack }: CoachScreenProps) {
  const { isDark, reduceMotion } = useAppTheme();
  const [messages, setMessages] = useState<CoachMessage[]>([
    { role: 'assistant', content: 'Hi, I’m your Move Together coach. Ask how Stat Points work, how to make progress today, or for a realistic gym schedule.' },
  ]);
  const [draft, setDraft] = useState('');
  const [includeMetrics, setIncludeMetrics] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef<any>(null);

  useEffect(() => { scrollRef.current?.scrollToEnd({ animated: !reduceMotion }); }, [messages, sending, error, reduceMotion]);

  const sendMessage = async (text = draft) => {
    const content = text.trim();
    if (!content || sending) return;
    const nextMessages: CoachMessage[] = [...messages, { role: 'user', content }];
    setMessages(nextMessages);
    setDraft('');
    setError('');
    setSending(true);
    try {
      const reply = await askCoach(nextMessages, includeMetrics ? metrics : undefined);
      setMessages([...nextMessages, { role: 'assistant', content: reply }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The coach could not reply. Try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, isDark && styles.safeDark]} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <KeyboardAvoidingView style={styles.layout} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={6}>
        <View style={[styles.header, isDark && styles.headerDark]}>
          <MotionPressable motion="icon" style={styles.back} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to home">
            <Ionicons name="chevron-back" size={23} color={isDark ? darkColors.accent : '#315D46'} />
          </MotionPressable>
          <View style={styles.titleWrap}>
            <Text style={[styles.eyebrow, isDark && styles.secondaryDark]}>SARVAM 105B</Text>
            <Text style={[styles.title, isDark && styles.textDark]}>Fitness coach</Text>
          </View>
          <View style={[styles.badge, isDark && styles.insetDark]}><Ionicons name="sparkles" size={19} color={isDark ? darkColors.accent : '#315D46'} /></View>
        </View>

        <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled">
          <View style={[styles.privacyCard, isDark && styles.surfaceDark]}>
            <View style={styles.privacyText}>
              <Text style={[styles.privacyTitle, isDark && styles.textDark]}>Personalize with today’s activity</Text>
              <Text style={[styles.privacyCopy, isDark && styles.secondaryDark]}>When on, this sends your Stat Points, steps, active calories, and distance to Sarvam for the reply. Weight, sleep, and heart rate are never included.</Text>
            </View>
            <Switch value={includeMetrics} onValueChange={setIncludeMetrics} trackColor={{ false: '#CDD8CE', true: '#83B68D' }} thumbColor="#FFFFFF" accessibilityLabel="Include today's activity metrics" />
          </View>

          {messages.map((message, index) => (
            <View key={`${index}-${message.role}`} style={[styles.bubble, message.role === 'user' ? styles.userBubble : isDark ? styles.assistantBubbleDark : styles.assistantBubble]}>
              <Text style={[styles.messageText, message.role === 'user' ? styles.userText : isDark && styles.textDark]}>{message.content}</Text>
            </View>
          ))}

          {messages.length === 1 && (
            <View style={styles.promptList}>
              {starterPrompts.map((prompt) => (
                <MotionPressable key={prompt} motion="card" accessibilityRole="button" style={[styles.prompt, isDark && styles.insetDark]} onPress={() => sendMessage(prompt)}>
                  <Text style={[styles.promptText, isDark && styles.accentDark]}>{prompt}</Text>
                  <Ionicons name="arrow-up" size={17} color={isDark ? darkColors.accent : '#315D46'} />
                </MotionPressable>
              ))}
            </View>
          )}
          {sending && <View style={[styles.bubble, isDark ? styles.assistantBubbleDark : styles.assistantBubble]}><Text style={[styles.typing, isDark && styles.secondaryDark]}>Thinking…</Text></View>}
          {!!error && <Text style={[styles.error, isDark && styles.errorDark]}>{error}</Text>}
        </ScrollView>

        <View style={[styles.composer, isDark && styles.surfaceDark]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Ask about your score or routine"
            placeholderTextColor={isDark ? darkColors.placeholder : '#5D7164'}
            style={[styles.input, isDark && styles.textDark]}
            multiline
            maxLength={1600}
            returnKeyType="send"
            onSubmitEditing={() => sendMessage()}
            accessibilityLabel="Message the fitness coach"
          />
          <MotionPressable motion="icon" haptic="light" style={[styles.send, (!draft.trim() || sending) && styles.sendDisabled]} disabled={!draft.trim() || sending} onPress={() => sendMessage()} accessibilityRole="button" accessibilityLabel="Send message">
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
