import React, { useEffect, useState } from 'react';
import { Alert, Image, Linking, ScrollView, StatusBar, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import type { Session } from '@supabase/supabase-js';
import { MotionPressable } from './MotionPressable';
import BottomTabBar, { type BottomTab } from './BottomTabBar';
import StatPointsGauge from './StatPointsGauge';
import { useAppTheme } from './AppTheme';
import { isSupabaseConfigured, supabase } from './supabase';

WebBrowser.maybeCompleteAuthSession();

type Profile = {
  id: string;
  public_code: string;
  name: string;
  bio: string;
  avatar_url: string | null;
  instagram_url: string;
  x_url: string;
  interests: string[];
  stat_points: number;
};

const emptyProfile = (id: string): Profile => ({ id, public_code: '', name: '', bio: '', avatar_url: null, instagram_url: '', x_url: '', interests: [], stat_points: 0 });
const interestOptions = ['Running', 'Walking', 'Yoga', 'Gym', 'Cycling', 'Meditation', 'Swimming', 'Hiking'];
const redirectUri = makeRedirectUri({ scheme: 'movetogether', path: 'auth/callback' });
let emailRequestAvailableAt = 0;

function Field({ label, value, onChangeText, placeholder, multiline = false, keyboardType }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; multiline?: boolean; keyboardType?: 'default' | 'email-address' }) {
  const { isDark } = useAppTheme();
  const autoCapitalize = keyboardType === 'email-address' ? 'none' : 'sentences';
  return <View style={styles.field}><Text style={[styles.fieldLabel, isDark && styles.secondaryDark]}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={isDark ? '#829188' : '#87948B'} style={[styles.input, multiline && styles.multiline, isDark && styles.inputDark]} multiline={multiline} keyboardType={keyboardType} autoCapitalize={autoCapitalize} autoCorrect={keyboardType === 'email-address' ? false : undefined} /></View>;
}

export default function ProfileScreen({ score, onTabPress }: { score: number | null; onTabPress: (tab: BottomTab) => void }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [emailCooldown, setEmailCooldown] = useState(() => Math.max(0, Math.ceil((emailRequestAvailableAt - Date.now()) / 1000)));
  const [showSettings, setShowSettings] = useState(false);
  const [saving, setSaving] = useState(false);
  const { isDark, setIsDark } = useAppTheme();

  useEffect(() => {
    if (!supabase) return;
    let live = true;
    supabase.auth.getSession().then(({ data }) => { if (live) setSession(data.session); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (live) setSession(nextSession);
    });
    return () => { live = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((emailRequestAvailableAt - Date.now()) / 1000));
      setEmailCooldown(remaining);
      if (remaining <= 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [emailCooldown > 0]);

  useEffect(() => {
    if (!supabase) return;
    let live = true;
    const finishEmailLink = async (url: string | null | undefined) => {
      if (!url || !live) return;
      try {
        const code = new URL(url).searchParams.get('code');
        if (!code) return;
        const { error: exchangeError } = await supabase!.auth.exchangeCodeForSession(code);
        if (live && exchangeError) setError(exchangeError.message);
      } catch {
        if (live) setError('Could not finish email sign-in. Request a fresh email and try again.');
      }
    };
    const subscription = Linking.addEventListener('url', ({ url }) => { void finishEmailLink(url); });
    void Linking.getInitialURL().then(finishEmailLink);
    return () => { live = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (!supabase || !session?.user) { setProfile(null); return; }
    let live = true;
    (async () => {
      const user = session.user;
      const { data: existing, error: readError } = await supabase!.from('profiles').select('*').eq('id', user.id).maybeSingle();
      if (!live) return;
      if (readError) { setError(readError.message); return; }
      if (existing) { setProfile(existing as Profile); return; }
      const { data: created, error: createError } = await supabase!.from('profiles').insert({ id: user.id, name: user.user_metadata?.full_name ?? '' }).select('*').single();
      if (live && createError) setError(createError.message);
      else if (live && created) setProfile(created as Profile);
    })();
    return () => { live = false; };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!supabase || !profile || score == null) return;
    const nextScore = Math.max(0, Math.min(1000, Math.round(score)));
    if (profile.stat_points !== nextScore) {
      void supabase.from('profiles').update({ stat_points: nextScore }).eq('id', profile.id);
    }
  }, [profile?.id, profile?.stat_points, score]);

  const sendCode = async () => {
    if (!supabase || emailCooldown > 0) return;
    setBusy(true); setError('');
    const { error: authError } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: redirectUri },
    });
    setBusy(false);
    if (authError) {
      const message = authError.message.toLowerCase();
      setError(message.includes('rate limit') || message.includes('rate_limit')
        ? 'Supabase temporarily limited sign-in emails. Wait before trying again; the built-in sender may also have an hourly project limit.'
        : authError.message);
    } else {
      emailRequestAvailableAt = Date.now() + 60_000;
      setEmailCooldown(60);
      setOtpSent(true);
    }
  };

  const verifyCode = async () => {
    if (!supabase) return;
    setBusy(true); setError('');
    const { error: authError } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: otp.trim(), type: 'email' });
    setBusy(false);
    if (authError) setError(authError.message);
  };

  const signInWithProvider = async (provider: 'google') => {
    if (!supabase) return;
    if (Constants.appOwnership === 'expo') {
      setError('Google sign-in needs a development build so iPhone can return from Google to Move Together. Use email verification in Expo Go for now.');
      return;
    }
    setBusy(true); setError('');
    const { data, error: authError } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: redirectUri, skipBrowserRedirect: true } });
    if (authError || !data.url) { setBusy(false); setError(authError?.message ?? 'Could not open sign-in.'); return; }
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectUri);
    if (result.type === 'success') {
      const code = new URL(result.url).searchParams.get('code');
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) setError(exchangeError.message);
      }
    }
    setBusy(false);
  };

  const saveProfile = async () => {
    if (!supabase || !profile) return;
    setSaving(true); setError('');
    const { data, error: saveError } = await supabase.from('profiles').update({ name: profile.name.trim(), bio: profile.bio.trim(), instagram_url: profile.instagram_url.trim(), x_url: profile.x_url.trim(), interests: profile.interests, stat_points: Math.max(0, Math.min(1000, Math.round(score ?? profile.stat_points))) }).eq('id', profile.id).select('*').single();
    setSaving(false);
    if (saveError) setError(saveError.message); else { setProfile(data as Profile); setEditing(false); }
  };

  const choosePhoto = async () => {
    if (!supabase || !profile) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { setError('Allow photo-library access to choose a profile picture.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.82 });
    if (result.canceled || !result.assets[0]) return;
    setBusy(true); setError('');
    try {
      const asset = result.assets[0];
      const response = await fetch(asset.uri);
      const buffer = await response.arrayBuffer();
      const extension = asset.mimeType?.split('/')[1] ?? 'jpg';
      const path = `${profile.id}/${Date.now()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from('profile-photos').upload(path, buffer, { contentType: asset.mimeType ?? 'image/jpeg', upsert: true });
      if (uploadError) throw uploadError;
      const avatarUrl = supabase.storage.from('profile-photos').getPublicUrl(path).data.publicUrl;
      const { data, error: updateError } = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', profile.id).select('*').single();
      if (updateError) throw updateError;
      setProfile(data as Profile);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not upload that photo.'); }
    finally { setBusy(false); }
  };

  const patchProfile = (patch: Partial<Profile>) => setProfile((current) => current ? { ...current, ...patch } : current);
  const openSocial = (url: string) => { if (url.trim()) Linking.openURL(url.startsWith('http') ? url : `https://${url}`).catch(() => setError('That link could not be opened.')); };

  return (
    <SafeAreaView style={[styles.safe, isDark && styles.safeDark]} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.header}><View><Text style={[styles.eyebrow, isDark && styles.secondaryDark]}>MOVE TOGETHER</Text><Text style={[styles.title, isDark && styles.textDark]}>Profile</Text></View><MotionPressable style={styles.settingsButton} onPress={() => setShowSettings((open) => !open)} accessibilityRole="button" accessibilityLabel="Profile settings"><Ionicons name="settings-outline" size={21} color="#315D46"/></MotionPressable></View>

        {showSettings && <View style={[styles.settingsCard, isDark && styles.cardDark]}><Text style={[styles.cardTitle, isDark && styles.textDark]}>App settings</Text><View style={styles.settingRow}><View style={styles.settingCopy}><Text style={[styles.settingTitle, isDark && styles.textDark]}>Dark appearance</Text><Text style={[styles.settingHint, isDark && styles.secondaryDark]}>Use dark colors throughout the app</Text></View><Switch value={isDark} onValueChange={setIsDark} trackColor={{ false: '#CDD8CE', true: '#6FA87C' }}/></View><Text style={[styles.settingsFootnote, isDark && styles.secondaryDark]}>Workout and health permissions are managed in iPhone Settings.</Text></View>}

        {!session ? (
          <View style={[styles.authCard, isDark && styles.cardDark]}>
            <View style={styles.authIcon}><Ionicons name="person-add-outline" size={25} color="#315D46"/></View>
            <Text style={[styles.cardTitle, isDark && styles.textDark]}>Create your profile</Text>
            <Text style={[styles.bodyCopy, isDark && styles.secondaryDark]}>Sign in once to keep your profile in the cloud and share it with friends using your unique code.</Text>
            {!isSupabaseConfigured && <View style={styles.setupNotice}><Ionicons name="cloud-outline" size={18} color="#315D46"/><Text style={styles.setupCopy}>Cloud sign-in is waiting for the Supabase project setup and app keys.</Text></View>}
            <Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address"/>
            {otpSent && <><Text style={styles.bodyCopy}>Check your inbox. Enter the code if one is shown, or tap the sign-in link in the email.</Text><Field label="EMAIL CODE (IF SHOWN)" value={otp} onChangeText={setOtp} placeholder="Enter the code from your email" keyboardType="default"/></>}
            <MotionPressable disabled={!isSupabaseConfigured || busy || (otpSent ? !otp : !email.includes('@') || emailCooldown > 0)} style={[styles.primaryButton, (!isSupabaseConfigured || busy || (!otpSent && emailCooldown > 0)) && styles.disabledButton]} onPress={otpSent ? verifyCode : sendCode}><Text style={styles.primaryText}>{busy ? 'Please wait…' : otpSent ? 'Verify email' : emailCooldown > 0 ? `Wait ${emailCooldown}s to send again` : 'Continue with email'}</Text></MotionPressable>
            {otpSent && <MotionPressable disabled={busy || emailCooldown > 0} style={styles.resendButton} onPress={sendCode}><Text style={[styles.resendText, (busy || emailCooldown > 0) && styles.resendDisabled]}>{emailCooldown > 0 ? `Resend email in ${emailCooldown}s` : 'Resend email'}</Text></MotionPressable>}
            <View style={styles.divider}><View style={styles.rule}/><Text style={styles.dividerText}>OR</Text><View style={styles.rule}/></View>
            <MotionPressable disabled={!isSupabaseConfigured || busy} style={styles.providerButton} onPress={() => signInWithProvider('google')}><Ionicons name="logo-google" size={18} color="#4285F4"/><Text style={styles.providerText}>Continue with Google</Text></MotionPressable>
          </View>
        ) : profile ? (
          <>
            <View style={[styles.profileCard, isDark && styles.cardDark]}>
              <MotionPressable style={styles.avatarButton} onPress={choosePhoto} disabled={busy} accessibilityRole="button" accessibilityLabel="Change profile picture">
                {profile.avatar_url ? <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage}/> : <View style={styles.avatarPlaceholder}><Text style={styles.avatarInitial}>{profile.name.trim().charAt(0).toUpperCase() || 'M'}</Text></View>}
                <View style={styles.cameraBadge}><Ionicons name="camera" size={13} color="#FFFFFF"/></View>
              </MotionPressable>
              <Text style={[styles.profileName, isDark && styles.textDark]}>{profile.name || 'Your name'}</Text>
              <Text style={styles.codeLabel}>YOUR UNIQUE CODE</Text>
              <Text selectable style={styles.codeValue}>{profile.public_code || 'Creating your code…'}</Text>
              <Text style={[styles.shareHint, isDark && styles.secondaryDark]}>Friends can search this code to find your public profile.</Text>
              <StatPointsGauge value={score ?? profile.stat_points} light={isDark}/>
              <View style={styles.publicDivider}/>
              <Text style={[styles.bio, isDark && styles.secondaryDark]}>{profile.bio || 'Add a short bio to introduce yourself.'}</Text>
              {!!profile.interests.length && <View style={styles.chips}>{profile.interests.map((interest) => <View key={interest} style={styles.chip}><Text style={styles.chipText}>{interest}</Text></View>)}</View>}
              <View style={styles.socialRow}>{profile.instagram_url ? <MotionPressable style={styles.socialButton} onPress={() => openSocial(profile.instagram_url)}><Ionicons name="logo-instagram" size={17} color="#315D46"/><Text style={styles.socialText}>Instagram</Text></MotionPressable> : null}{profile.x_url ? <MotionPressable style={styles.socialButton} onPress={() => openSocial(profile.x_url)}><Ionicons name="logo-twitter" size={17} color="#315D46"/><Text style={styles.socialText}>X</Text></MotionPressable> : null}</View>
              <MotionPressable style={styles.primaryButton} onPress={() => setEditing(true)}><Ionicons name="create-outline" size={18} color="#FFFFFF"/><Text style={styles.primaryText}>Customize profile</Text></MotionPressable>
            </View>
            <MotionPressable style={styles.signOut} onPress={() => Alert.alert('Sign out?', 'Your cloud profile will remain saved.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => supabase?.auth.signOut() }])}><Text style={styles.signOutText}>Sign out</Text></MotionPressable>
          </>
        ) : session ? <View style={styles.authCard}><Text style={styles.cardTitle}>Loading your profile…</Text></View> : null}

        {!!error && <Text style={styles.error}>{error}</Text>}
        {editing && profile && <View style={styles.modalBackdrop}><View style={[styles.editCard, isDark && styles.cardDark]}><ScrollView keyboardShouldPersistTaps="handled"><View style={styles.editHeading}><Text style={[styles.cardTitle, isDark && styles.textDark]}>Customize profile</Text><MotionPressable onPress={() => setEditing(false)} accessibilityLabel="Close editor"><Ionicons name="close" size={24} color={isDark ? '#B7C6BA' : '#53695B'}/></MotionPressable></View><MotionPressable style={styles.photoEdit} onPress={choosePhoto}><Ionicons name="camera-outline" size={18} color="#315D46"/><Text style={styles.photoEditText}>Change profile picture</Text></MotionPressable><Field label="NAME" value={profile.name} onChangeText={(name) => patchProfile({ name })} placeholder="Your name"/><Field label="BIO" value={profile.bio} onChangeText={(bio) => patchProfile({ bio })} placeholder="A few words about you" multiline/><Field label="INSTAGRAM LINK" value={profile.instagram_url} onChangeText={(instagram_url) => patchProfile({ instagram_url })} placeholder="instagram.com/yourname"/><Field label="X LINK" value={profile.x_url} onChangeText={(x_url) => patchProfile({ x_url })} placeholder="x.com/yourname"/><Text style={[styles.fieldLabel, isDark && styles.secondaryDark]}>INTERESTS</Text><View style={styles.chips}>{interestOptions.map((interest) => { const selected = profile.interests.includes(interest); return <MotionPressable key={interest} style={[styles.chip, isDark && styles.chipDark, selected && styles.chipSelected]} onPress={() => patchProfile({ interests: selected ? profile.interests.filter((item) => item !== interest) : [...profile.interests, interest] })}><Text style={[styles.chipText, isDark && styles.secondaryDark, selected && styles.chipTextSelected]}>{interest}</Text></MotionPressable>; })}</View><MotionPressable style={styles.primaryButton} disabled={saving} onPress={saveProfile}><Text style={styles.primaryText}>{saving ? 'Saving to cloud…' : 'Save profile'}</Text></MotionPressable></ScrollView></View></View>}
      </ScrollView>
      <BottomTabBar activeTab="Profile" onTabPress={onTabPress}/>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F2F5F2' }, safeDark: { backgroundColor: '#182720' }, page: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 22, paddingBottom: 112 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 9, marginBottom: 20 }, eyebrow: { color: '#64746B', fontSize: 11, letterSpacing: 1, fontWeight: '700' }, title: { color: '#1D2D28', fontSize: 31, fontWeight: '700', marginTop: 5 }, textDark: { color: '#EFF6F0' }, secondaryDark: { color: '#B7C6BA' }, cardDark: { backgroundColor: '#263930', borderColor: '#344B3C' }, chipDark: { backgroundColor: '#30463A', borderColor: '#405747' }, settingsButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#E5EDE6', alignItems: 'center', justifyContent: 'center' },
  authCard: { padding: 21, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E0E7E1' }, authIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#E6EFE7', alignItems: 'center', justifyContent: 'center', marginBottom: 13 }, cardTitle: { color: '#24342D', fontSize: 19, fontWeight: '700' }, bodyCopy: { color: '#68766F', fontSize: 14, lineHeight: 20, marginTop: 7, marginBottom: 12 }, setupNotice: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12, backgroundColor: '#EDF3ED', borderRadius: 12, marginVertical: 5 }, setupCopy: { flex: 1, color: '#42594B', fontSize: 12, lineHeight: 17 },
  field: { marginTop: 13 }, fieldLabel: { color: '#718077', fontSize: 10, letterSpacing: 0.75, fontWeight: '700', marginBottom: 6 }, input: { minHeight: 47, borderRadius: 12, borderWidth: 1, borderColor: '#DCE5DD', paddingHorizontal: 13, color: '#26372E', backgroundColor: '#FBFCFB', fontSize: 14 }, inputDark: { color: '#EFF6F0', backgroundColor: '#1D2E24', borderColor: '#405747' }, multiline: { minHeight: 82, paddingTop: 12, textAlignVertical: 'top' }, primaryButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 13, backgroundColor: '#315D46', marginTop: 14, paddingHorizontal: 15 }, primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' }, disabledButton: { opacity: 0.48 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 16 }, rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: '#DDE5DE' }, dividerText: { color: '#89958D', fontSize: 10, fontWeight: '700' }, providerButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 12, borderWidth: 1, borderColor: '#DDE5DE', marginTop: 9, backgroundColor: '#FFFFFF' }, providerText: { color: '#26372E', fontSize: 14, fontWeight: '600' }, resendButton: { alignSelf: 'center', minHeight: 42, justifyContent: 'center', paddingHorizontal: 12 }, resendText: { color: '#315D46', fontSize: 13, fontWeight: '600' }, resendDisabled: { color: '#849087' },
  profileCard: { alignItems: 'center', padding: 21, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E0E7E1' }, avatarButton: { width: 86, height: 86, borderRadius: 43, position: 'relative' }, avatarImage: { width: 86, height: 86, borderRadius: 43, backgroundColor: '#E5EDE6' }, avatarPlaceholder: { width: 86, height: 86, borderRadius: 43, backgroundColor: '#DCE9DE', alignItems: 'center', justifyContent: 'center' }, avatarInitial: { color: '#315D46', fontSize: 31, fontWeight: '700' }, cameraBadge: { position: 'absolute', right: -1, bottom: 0, width: 27, height: 27, borderRadius: 14, backgroundColor: '#315D46', borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }, profileName: { color: '#24342D', fontSize: 23, fontWeight: '700', marginTop: 11 }, codeLabel: { color: '#718077', fontSize: 10, letterSpacing: 0.8, fontWeight: '700', marginTop: 13 }, codeValue: { color: '#315D46', fontSize: 16, letterSpacing: 1.1, fontWeight: '800', marginTop: 4 }, shareHint: { color: '#79877E', fontSize: 11, textAlign: 'center', marginTop: 4 },
  publicDivider: { alignSelf: 'stretch', height: StyleSheet.hairlineWidth, backgroundColor: '#E6ECE6', marginVertical: 15 }, bio: { color: '#53645A', fontSize: 14, lineHeight: 20, textAlign: 'center' }, chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 7, marginTop: 11 }, chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 16, backgroundColor: '#EEF3EE', borderWidth: 1, borderColor: '#E1EAE1' }, chipSelected: { backgroundColor: '#315D46', borderColor: '#315D46' }, chipText: { color: '#496051', fontSize: 12, fontWeight: '600' }, chipTextSelected: { color: '#FFFFFF' }, socialRow: { flexDirection: 'row', gap: 10, marginTop: 13 }, socialButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, borderRadius: 18, backgroundColor: '#F0F4F0' }, socialText: { color: '#315D46', fontSize: 12, fontWeight: '600' },
  settingsCard: { backgroundColor: '#FFFFFF', borderRadius: 17, padding: 16, borderWidth: 1, borderColor: '#E0E7E1', marginBottom: 14 }, settingRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 }, settingCopy: { flex: 1 }, settingTitle: { color: '#26372E', fontSize: 14, fontWeight: '600' }, settingHint: { color: '#7A887F', fontSize: 11, marginTop: 3 }, settingsFootnote: { color: '#758279', fontSize: 11, lineHeight: 16, marginTop: 10 }, signOut: { alignSelf: 'center', padding: 14 }, signOutText: { color: '#A43F37', fontSize: 13, fontWeight: '600' }, error: { color: '#A43F37', fontSize: 12, lineHeight: 17, marginTop: 10, paddingHorizontal: 5 },
  modalBackdrop: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, padding: 14, backgroundColor: 'rgba(14,26,19,0.48)', justifyContent: 'center' }, editCard: { maxHeight: '90%', padding: 17, borderRadius: 19, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E3EAE3' }, editHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, photoEdit: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 8 }, photoEditText: { color: '#315D46', fontSize: 13, fontWeight: '600' },
});
