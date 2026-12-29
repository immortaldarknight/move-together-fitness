import { DemoProfiles } from './DemoProfiles';
import { LanguageProvider, LanguagePicker, useLanguage } from './Language';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, KeyboardAvoidingView, Linking, Platform, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Path } from 'react-native-svg';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import type { Session } from '@supabase/supabase-js';
import { MotionPressable } from './MotionPressable';
import { supabase } from './supabase';
import { finishSignIn, isAuthCallback, redirectUri, signInError } from './emailSignIn';

WebBrowser.maybeCompleteAuthSession();

type Screen = 'welcome' | 'signup' | 'login' | 'confirm';
const mint = '#CCF779';

function Track() {
  return (
    <View accessible={false} style={s.track}>
      <Svg width="100%" height="100%" viewBox="0 0 360 224">
        <Circle cx="258" cy="74" r="53" fill="#FFE19A" />
        <Path d="M0 112 Q62 65 130 98 T268 94 Q316 71 360 88 V224 H0Z" fill="#265547" />
        <Path d="M0 99 Q64 146 156 123 T360 106 V224 H0Z" fill="#37705B" />
        <Path d="M0 151 Q92 109 202 129 T360 138 V224 H0Z" fill="#59916D" />
        <Path d="M-10 240 C45 137 355 176 245 117 C410 159 234 169 210 240Z" fill={mint}/>
        <Path d="M45 232 C105 161 365 165 249 119 M116 232 C174 165 387 163 249 119" stroke="#649456" strokeWidth="1.6" fill="none"/>
        <Path d="M123 185 L155 156 L165 119 L194 129 L216 165" stroke="#102F28" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
        <Path d="M123 185 L135 188 M216 165 L230 164" stroke="#FFF9E5" strokeWidth="8" strokeLinecap="round"/>
        <Path d="M142 97 L162 77 L189 80 L205 102 L231 84" stroke="#EFA578" strokeWidth="9" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
        <Path d="M152 118 L174 75 Q183 65 198 81 L181 127Z" fill="#FF8056"/>
        <Circle cx="198" cy="58" r="13" fill="#F7AF81"/>
        <Path d="M184 62 C177 45 193 35 205 44 L218 50 L199 53 L194 62Z" fill="#0A241E"/>
        <Path d="M83 107 H129 M101 121 H135 M110 93 H131" stroke="#CCEAB9" strokeWidth="2.5" strokeLinecap="round"/>
      </Svg>
    </View>
  );
}

export function AccountGate({ children }: { children: (session: Session) => React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  const [incoming, setIncoming] = useState<string | null>(null);
  const googleOpen = useRef(false);
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let live = true;
    let received = false;
    const receive = (url?: string | null) => {
      if (live && !googleOpen.current && url && isAuthCallback(url, redirectUri)) setIncoming(url);
    };
    const links = Linking.addEventListener('url', ({ url }) => { received = true; receive(url); });
    void Linking.getInitialURL().then(url => { if (!received) receive(url); }).catch(() => {});
    const { data } = client.auth.onAuthStateChange((event, next) => {
      if (!live) return;
      if (next || event === 'SIGNED_OUT') { received = true; setIncoming(null); }
      setSession(next);
    });
    const refresh = (state: string) => {
      if (state === 'active') client.auth.startAutoRefresh();
      else client.auth.stopAutoRefresh();
    };
    refresh(AppState.currentState ?? 'active');
    const appState = AppState.addEventListener('change', refresh);
    return () => {
      live = false;
      appState.remove();
      links.remove();
      data.subscription.unsubscribe();
      client.auth.stopAutoRefresh();
    };
  }, []);
  if (session === undefined) return <View style={s.loading}><ActivityIndicator color={mint} /></View>;
  if (session) return <LanguageProvider key={session.user.id} user={session.user}>{children(session)}</LanguageProvider>;
  return <LanguageProvider key="welcome"><Welcome incoming={incoming} clear={() => setIncoming(null)} googleOpen={googleOpen} /></LanguageProvider>;
}

function Welcome({ incoming, clear, googleOpen }: {
  incoming: string | null; clear: () => void; googleOpen: React.MutableRefObject<boolean>;
}) {
  const { t, language } = useLanguage();
  const [screen, setScreen] = useState<Screen>('welcome');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState('');
  const [note, setNote] = useState('');
  const [wait, setWait] = useState(0);
  const exchanging = useRef(false);
  const signup = screen === 'signup';
  const welcome = screen === 'welcome';
  const confirm = screen === 'confirm';
  const address = email.trim().toLowerCase();
  const disabled = busy || !supabase;
  const navigate = (to: Screen) => {
    setPassword(''); setVisible(false); setIssue(''); setNote(''); setScreen(to);
  };

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(n => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const finish = async (url: string) => {
    if (exchanging.current) return;
    exchanging.current = true;
    setBusy(true);
    setNote('');
    try {
      const error = await finishSignIn(url, t);
      if (error) {
        navigate('login');
        setIssue(t(error) + ' ' + t("If you confirmed your email, log in with your password."));
      }
    } finally {
      exchanging.current = false;
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!incoming) return;
    clear();
    void finish(incoming);
  }, [incoming]);

  const submit = async () => {
    if (!supabase || busy) return;
    setIssue(''); setNote('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return setIssue(t("Enter a valid email address."));
    if (!confirm && !password) return setIssue(t("Enter your password."));
    if (signup && password.length < 8) return setIssue(t("Use at least 8 characters for your password."));
    setBusy(true);
    try {
      if (confirm) {
        if (wait > 0) return;
        const { error } = await supabase.auth.resend({ type: 'signup', email: address, options: { emailRedirectTo: redirectUri } });
        if (error) { setIssue(t(signInError(error, t))); return; }
        setWait(60); setNote(t("Email requested. Use only the newest message."));
        return;
      }
      const { data, error } = signup
        ? await supabase.auth.signUp({ email: address, password, options: { emailRedirectTo: redirectUri, data: { app_language: language } } })
        : await supabase.auth.signInWithPassword({ email: address, password });
      if (error) {
        if (error.code === 'email_not_confirmed') { navigate('confirm'); return; }
        if (error.code === 'invalid_credentials') setIssue(t("Email or password is incorrect. If you signed up with Google, continue with Google."));
        else if (error.code === 'weak_password') setIssue(t("Choose a stronger password with letters, numbers and symbols."));
        else if (error.code === 'user_already_exists') { navigate('login'); setNote(t("Already registered? Log in with your password.")); }
        else setIssue(t(signInError(error, t)));
        return;
      }
      if (signup && !data.session) { navigate('confirm'); setWait(60); }
    } catch {
      setIssue(t("Could not connect. Please try again."));
    } finally { setBusy(false); }
  };

  const google = async () => {
    if (!supabase || busy) return;
    setIssue(''); setNote(''); setBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google', options: { redirectTo: redirectUri, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
      });
      if (error || !data.url) { setIssue(error ? t(signInError(error, t)) : t("Google sign-in is unavailable.")); return; }
      if (Constants.appOwnership === 'expo') {
        // Google returns to Supabase. Safari can then hand the Expo URL to the project.
        await Linking.openURL(data.url);
        setNote(t("Return to Expo Go after Google sign-in. If the browser cannot return, use email or an installed build."));
      } else {
        googleOpen.current = true;
        const result = await WebBrowser.openAuthSessionAsync(data.url, redirectUri);
        if (result.type === 'success' && isAuthCallback(result.url, redirectUri)) await finish(result.url);
        else if (result.type === 'success') setIssue(t("Google did not return a sign-in code."));
      }
    } catch { setIssue(t("Could not open Google sign-in. Try again or use email.")); }
    finally { googleOpen.current = false; setBusy(false); }
  };

  const googleButton = (
    <MotionPressable accessibilityRole="button" style={s.google} disabled={disabled} onPress={google}>
      <Ionicons name="logo-google" size={20} color="#31574D" /><Text style={s.googleText}>{t("Continue with Google")}</Text>
    </MotionPressable>
  );
  return (
    <SafeAreaView style={s.safe}>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>
          <View style={s.header}>
            {!welcome && <MotionPressable accessibilityLabel={t("Back to welcome")} accessibilityRole="button" disabled={busy}
              style={s.icon} onPress={() => navigate('welcome')}><Ionicons name="arrow-back" color="white" size={24}/></MotionPressable>}
            <Ionicons name="pulse" color={mint} size={29}/><Text style={s.brand}>MOVE TOGETHER</Text>
          </View>
          {welcome && <LanguagePicker welcome />}
          <View style={s.center}>
            {welcome ? (
              <>
                <Track />
                <Text style={[s.headline, language !== "en" && { fontSize: 38, lineHeight: 54, letterSpacing: 0 }]}>{language === "en" ? "Move at\nyour pace." : t("Move at your pace.")}</Text>
                <Text style={s.copy}>{t("Track your workouts and see how your seven-day Stat Points stack up.")}</Text>
                <DemoProfiles welcome />
              </>
            ) : confirm ? (
              <>
                <Ionicons name="mail-open-outline" size={52} color={mint}/>
                <Text style={s.title}>{t("Check your inbox")}</Text>
                <Text style={s.copy}>{t("Open the newest confirmation link sent to {address} once on this phone. If you already confirmed, log in with your password.", { address })}</Text>
              </>
            ) : (
              <>
                <Text style={s.title}>{signup ? t("Create your account") : t("Welcome back")}</Text>
                <Text style={s.copy}>{signup ? t("Confirm your email, then set up your profile.") : t("Log in to see your workouts and Stat Points.")}</Text>
                <Text style={s.label}>{t("Email")}</Text>
                <TextInput style={s.field} accessibilityLabel={t("Email")} value={email} onChangeText={setEmail} editable={!disabled}
                  keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} placeholder="you@example.com" placeholderTextColor="#96AFA4"/>
                <Text style={s.label}>{t("Password")}</Text>
                <View style={s.password}>
                  <TextInput key={screen} style={s.passwordInput} accessibilityLabel={t("Password")} value={password} onChangeText={setPassword}
                    secureTextEntry={!visible} editable={!disabled} autoCapitalize="none" autoCorrect={false} autoComplete={signup ? 'new-password' : 'current-password'}
                    returnKeyType="done" onSubmitEditing={submit} placeholder={signup ? t("At least 8 characters") : t("Your password")} placeholderTextColor="#96AFA4"/>
                  <MotionPressable accessibilityRole="button" accessibilityLabel={visible ? t("Hide password") : t("Show password")}
                    style={s.icon} onPress={() => setVisible(v => !v)}><Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} color="#DFEEE5" size={21}/></MotionPressable>
                </View>
              </>
            )}
          </View>
          {!!note && <Text style={s.note}>{note}</Text>}
          {(!supabase || !!issue) && <Text accessibilityRole="alert" style={s.issue}>{!supabase ? t("Configure Supabase to enable sign-in.") : issue}</Text>}
          <MotionPressable style={[s.primary, disabled && s.disabled]} disabled={disabled} accessibilityRole="button" haptic="light"
            onPress={welcome ? () => navigate('signup') : confirm ? () => navigate('login') : submit}>
            {busy ? <ActivityIndicator color="#102F28"/> : <Text style={s.action}>{welcome ? t("Sign up with email") : signup ? t("Create account") : confirm ? t("Continue to login") : t("Log in")}</Text>}
          </MotionPressable>
          {confirm ? (
            <MotionPressable style={s.link} disabled={disabled || wait > 0} accessibilityRole="button" onPress={submit}>
              <Text style={s.linkText}>{wait > 0 ? t("Resend email in {n}s", { n: wait }) : t("Resend confirmation email")}</Text>
            </MotionPressable>
          ) : (
            <>
              {googleButton}
              <MotionPressable accessibilityRole="button" style={s.link} disabled={busy} onPress={() => navigate(screen === 'login' ? 'signup' : 'login')}>
                <Text style={s.caption}>{screen === 'login' ? t("New here?") + ' ' : t("Already have an account?") + ' '}<Text style={s.linkText}>{screen === 'login' ? t("Sign up") : t("Log in")}</Text></Text>
              </MotionPressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#102F28' },
  loading: { flex: 1, backgroundColor: '#102F28', justifyContent: 'center' },
  page: { flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46 },
  brand: { color: '#F5FBED', fontWeight: '800', fontSize: 14, letterSpacing: 1.5 },
  icon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  center: { flexGrow: 1, justifyContent: 'center', paddingVertical: 22 },
  track: { aspectRatio: 360 / 224, width: '100%', maxWidth: 385, alignSelf: 'center', borderRadius: 24, overflow: 'hidden', marginBottom: 24, backgroundColor: '#1B463B' },
  headline: { fontSize: 52, letterSpacing: -2, lineHeight: 54, fontWeight: '800', color: '#F8FCF1' },
  title: { fontSize: 33, letterSpacing: -1, fontWeight: '700', color: '#F8FCF1', marginTop: 16 },
  copy: { fontSize: 16, lineHeight: 23, color: '#C6DAD0', marginTop: 12 },
  label: { color: '#E5F2E8', fontWeight: '600', marginTop: 22, marginBottom: 8, fontSize: 15 },
  field: { borderWidth: 1, borderColor: '#577B70', borderRadius: 16, minHeight: 54, color: 'white', paddingHorizontal: 15, fontSize: 16 },
  password: { borderWidth: 1, borderColor: '#577B70', borderRadius: 16, flexDirection: 'row', alignItems: 'center' },
  passwordInput: { flex: 1, minHeight: 54, color: 'white', paddingHorizontal: 15, fontSize: 16 },
  primary: { minHeight: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: mint, marginTop: 14 },
  disabled: { opacity: 0.6 },
  action: { fontSize: 17, fontWeight: '700', color: '#102F28' },
  google: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 12, minHeight: 54, borderRadius: 16, backgroundColor: '#F6F9F5' },
  googleText: { color: '#152F27', fontSize: 16, fontWeight: '600' },
  caption: { color: '#D0E6DA', fontSize: 15 },
  link: { alignItems: 'center', justifyContent: 'center', minHeight: 52, marginTop: 6 },
  linkText: { color: mint, fontSize: 15, fontWeight: '700' },
  issue: { color: '#FFC2AE', lineHeight: 21, marginBottom: 5 },
  note: { color: '#D0E6DA', lineHeight: 21, marginTop: 7 },
});
