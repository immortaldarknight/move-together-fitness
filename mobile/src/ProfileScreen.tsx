import { MeasurementFields, MeasurementSettings, useMeasurementForm } from './Measurements';
import { LanguagePicker, useLanguage, type Translate } from './Language';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Image, Linking, Platform, ScrollView, StatusBar, StyleSheet, Switch, Text, TextInput, useAnimatedValue, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import type { Session } from '@supabase/supabase-js';
import { MotionPressable } from './MotionPressable';
import TabScreen, { type BottomTab } from './BottomTabBar';
import StatPointsGauge from './StatPointsGauge';
import { darkColors, darkStyles, useAppTheme } from './AppTheme';
import { supabase } from './supabase';

import { unregisterAlerts } from './friendAlerts';

const signOut = async (t: Translate) => {
  try { await unregisterAlerts(); }
  catch { Alert.alert(t('Could not turn off phone alerts'), t('Disable notifications in phone settings if this is a shared device.')); }
  await supabase?.auth.signOut({ scope: 'local' });
};

export type Profile = {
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

const interestOptions = ['Running', 'Walking', 'Yoga', 'Gym', 'Cycling', 'Meditation', 'Swimming', 'Hiking'];


function Field({ label, value, onChangeText, placeholder, multiline = false, keyboardType }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; multiline?: boolean; keyboardType?: 'default' | 'email-address' | 'url' }) {
  const { isDark } = useAppTheme();
  const autoCapitalize = keyboardType === 'email-address' || keyboardType === 'url' ? 'none' : 'sentences';
  return <View style={styles.field}><Text style={[styles.fieldLabel, isDark && styles.secondaryDark]}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={isDark ? darkColors.placeholder : '#5D7164'} style={[styles.input, multiline && styles.multiline, isDark && styles.inputDark]} multiline={multiline} keyboardType={keyboardType} autoCapitalize={autoCapitalize} autoCorrect={keyboardType === 'email-address' || keyboardType === 'url' ? false : undefined} /></View>;
}

async function pickPhoto() {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.78,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if ((asset.fileSize ?? 0) > 5 * 1024 * 1024) throw new Error('Choose a photo smaller than 5 MB.');
  return asset;
}

async function uploadPhoto(id: string, asset: ImagePicker.ImagePickerAsset) {
  if (!supabase) throw new Error('Cloud sign-in is unavailable.');
  const contentType = asset.mimeType || 'image/jpeg';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) {
    throw new Error('Choose a JPEG, PNG or WebP photo.');
  }
  const buffer = await (await fetch(asset.uri)).arrayBuffer();
  if (buffer.byteLength > 5 * 1024 * 1024) throw new Error('Choose a photo smaller than 5 MB.');
  const path = `${id}/${Date.now()}.${contentType.split('/')[1]}`;
  const photos = supabase.storage.from('profile-photos');
  const { error } = await photos.upload(path, buffer, { contentType });
  if (error) throw new Error('Could not upload the photo. Try again or choose another picture.');
  return photos.getPublicUrl(path).data.publicUrl;
}

function ProfileSetup({ profile, suggestedName, onSaved }: {
  profile: Profile;
  suggestedName: string;
  onSaved: (profile: Profile) => void;
}) {
  const { t } = useLanguage();
  const { isDark } = useAppTheme();
  const measurements = useMeasurementForm();
  const [name, setName] = useState(suggestedName);
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const uploadedPhoto = useRef<string | null>(null);
  const [busy, setBusy] = useState<'picking' | 'saving' | null>(null);
  const [issue, setIssue] = useState('');
  const preview = photo?.uri ?? profile.avatar_url;
  const canSave = !!name.trim() && !busy;

  const choose = async () => {
    if (busy) return;
    setBusy('picking');
    setIssue('');
    try {
      const asset = await pickPhoto();
      if (asset) {
        uploadedPhoto.current = null;
        setPhoto(asset);
      }
    } catch (error) {
      setIssue(error instanceof Error ? t(error.message) : t("Could not open your photos."));
    } finally {
      setBusy(null);
    }
  };

  const finish = async () => {
    if (!supabase || !canSave) return;
    setBusy('saving');
    setIssue('');
    try {
      if (!await measurements.submit()) return;
      // A retry after a failed database write can reuse the successful upload.
      if (photo && !uploadedPhoto.current) uploadedPhoto.current = await uploadPhoto(profile.id, photo);
      const avatar = photo ? uploadedPhoto.current : profile.avatar_url;
      const { data, error } = await supabase.from('profiles')
        .update({ name: name.trim(), avatar_url: avatar }).eq('id', profile.id).select('*').single();
      if (error || !data) {
        setIssue(t("Could not save your profile. Check your connection and try again."));
        return;
      }
      onSaved(data as Profile);
    } catch (error) {
      setIssue(error instanceof Error ? t(error.message) : t("Could not save your profile."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[styles.authCard, isDark && styles.surfaceDark]}>
      <Text style={[styles.cardTitle, isDark && styles.textDark]}>{t("Set up your profile")}</Text>
      <Text style={[styles.bodyCopy, isDark && styles.secondaryDark]}>
        {t("Your name and photo appear on your profile. Workouts and recorded routes are saved privately to your account.")}
      </Text>
      <LanguagePicker />
      <MotionPressable style={styles.setupPhoto} onPress={choose} disabled={!!busy}
        accessibilityRole="button" accessibilityLabel={preview ? t("Change profile picture") : t("Add profile picture")}>
        <View style={styles.avatarButton}>
          {preview ? <Image source={{ uri: preview }} style={styles.avatarImage} /> : (
            <View style={[styles.avatarPlaceholder, isDark && styles.insetDark]}>
              {name.trim() ? <Text style={[styles.avatarInitial, isDark && styles.accentDark]}>{Array.from(name.trim())[0].toUpperCase()}</Text>
                : <Ionicons name="person-outline" size={36} color={isDark ? darkColors.accent : '#315D46'} />}
            </View>
          )}
          <View style={styles.cameraBadge}><Ionicons name="camera" size={14} color="#FFFFFF" /></View>
        </View>
        <Text style={[styles.photoEditText, isDark && styles.accentDark]}>
          {preview ? t("Change photo") : t("Add photo (optional)")}
        </Text>
      </MotionPressable>
      {photo && <MotionPressable style={styles.undoPhoto} disabled={!!busy} onPress={() => { setPhoto(null); setIssue(''); }}>
        <Text style={[styles.photoEditText, isDark && styles.accentDark]}>{t("Undo selection")}</Text>
      </MotionPressable>}
      <View style={styles.field}>
        <Text style={[styles.fieldLabel, isDark && styles.secondaryDark]}>{t("DISPLAY NAME")}</Text>
        <TextInput accessibilityLabel={t("Display name")} placeholder={t("Your name")} value={name} onChangeText={setName}
          autoComplete="name" autoCapitalize="words" autoCorrect={false} editable={!busy} returnKeyType="done"
          placeholderTextColor={isDark ? darkColors.placeholder : '#5D7164'}
          style={[styles.input, isDark && styles.inputDark]} />
      </View>
      <MeasurementFields form={measurements} setup disabled={!!busy} />
      {!!issue && <Text accessibilityRole="alert" style={[styles.error, isDark && styles.errorDark]}>{issue}</Text>}
      <MotionPressable style={[styles.primaryButton, !canSave && styles.disabledButton]} disabled={!canSave}
        accessibilityRole="button" haptic="light" onPress={finish}>
        <Text style={styles.primaryText}>{busy === 'saving' ? t("Saving...") : t("Finish setup")}</Text>
      </MotionPressable>
      <MotionPressable style={styles.signOut} disabled={!!busy} onPress={() => signOut(t)}>
        <Text style={[styles.signOutText, isDark && styles.errorDark]}>{t("Sign out")}</Text>
      </MotionPressable>
    </View>
  );
}

type AccountProfile = { profile: Profile; onSaved: (saved: Profile) => void };

export function ProfileGate({ session, children }: {
  session: Session;
  children: (account: AccountProfile) => React.ReactNode;
}) {
  const { t } = useLanguage();
  const { isDark } = useAppTheme();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [profileIssue, setProfileIssue] = useState('');
  const user = session.user;
  useEffect(() => {
    const client = supabase;
    setProfileIssue('');
    if (!client || !user) { setProfile(null); return; }
    let live = true;
    setProfile(null);
    const loadProfile = async () => {
      const read = () => client.from('profiles').select('*').eq('id', user.id).maybeSingle();
      let { data, error: issue } = await read();
      if (!live) return;
      if (!issue && !data) {
        const created = await client.from('profiles')
          .insert({ id: user.id, name: '' }).select('*').single();
        // A second sign-in listener may already have created this user's row.
        const result = created.error?.code === '23505' ? await read() : created;
        data = result.data;
        issue = result.error;
      }
      if (!live) return;
      if (issue || !data) {
        const code = issue?.code;
        // A deleted account can still have a cached access token on this phone.
        if (code === '23503' || code === 'PGRST301' || code === 'PGRST303') {
          await client.auth.signOut({ scope: 'local' });
          return;
        }
        setProfileIssue(code === '42501' ? t("The database denied access to your profile (42501).")
          : code === 'PGRST205' || code === '42P01' ? t("The profiles table is missing from this project.")
          : code === '42883' ? t("The database could not run the profile code generator (42883).")
          : t("Could not load or create your profile") + (code ? ' (' + code + ').' : '.'));
        return;
      }
      // An empty saved name means setup is unfinished, including after a restart.
      setProfile(data as Profile);
    };
    void loadProfile().catch(() => { if (live) setProfileIssue(t("Check your connection and retry.")); });
    return () => { live = false; };
  }, [user?.id, profileAttempt]);

  if (profile?.name.trim()) return <>{children({ profile, onSaved: setProfile })}</>;
  return (
    <SafeAreaView style={[styles.safe, isDark && styles.safeDark]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {profile ? (
          <ProfileSetup key={profile.id} profile={profile}
            suggestedName={typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : ''}
            onSaved={setProfile} />
        ) : (
          <View style={[styles.authCard, isDark && styles.surfaceDark]}>
            <Text style={[styles.cardTitle, isDark && styles.textDark]}>{profileIssue ? t("Signed in") : t("Loading your profile...")}</Text>
            {!!profileIssue && (
              <>
                <Text accessibilityRole="alert" style={[styles.error, isDark && styles.errorDark]}>{profileIssue}</Text>
                <MotionPressable style={styles.primaryButton} onPress={() => setProfileAttempt(attempt => attempt + 1)}>
                  <Text style={styles.primaryText}>{t("Retry profile")}</Text>
                </MotionPressable>
                <MotionPressable style={styles.signOut} onPress={() => signOut(t)}>
                  <Text style={[styles.signOutText, isDark && styles.errorDark]}>{t("Sign out")}</Text>
                </MotionPressable>
              </>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

type ProfileProps = AccountProfile & {
  score: number | null;
  partial: boolean;
  onTabPress: (tab: BottomTab) => void;
};

export default function ProfileScreen({ score, partial, onTabPress, profile: savedProfile, onSaved }: ProfileProps) {
  const { t } = useLanguage();
  const [profile, setProfile] = useState(savedProfile);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [saving, setSaving] = useState(false);
  const { isDark, setIsDark, reduceMotion } = useAppTheme();
  const gear = useAnimatedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      gear.setValue(0);
      return;
    }
    Animated.spring(gear, {
      toValue: showSettings ? 1 : 0,
      stiffness: 247, damping: 25, mass: 1, useNativeDriver: true,
    }).start();
  }, [showSettings, gear, reduceMotion]);

  const saveProfile = async () => {
    if (!supabase || !profile) return;
    if (!profile.name.trim()) { Alert.alert(t("Enter a display name")); return; }
    setSaving(true); setError('');
    const { data, error: saveError } = await supabase.from('profiles').update({ name: profile.name.trim(), bio: profile.bio.trim(), instagram_url: profile.instagram_url.trim(), x_url: profile.x_url.trim(), interests: profile.interests }).eq('id', profile.id).select('*').single();
    setSaving(false);
    if (saveError) setError(t('Could not update your profile. Try again.')); else { setProfile(data as Profile); onSaved(data as Profile); setEditing(false); }
  };

  const choosePhoto = async () => {
    if (!supabase || !profile || busy) return;
    setBusy(true); setError('');
    try {
      const asset = await pickPhoto();
      if (!asset) return;
      const avatarUrl = await uploadPhoto(profile.id, asset);
      const { data, error: updateError } = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', profile.id).select('*').single();
      if (updateError) throw updateError;
      onSaved(data as Profile);
      setProfile(current => ({ ...current, avatar_url: avatarUrl }));
    } catch (reason) { setError(reason instanceof Error ? t(reason.message) : t("Could not upload that photo.")); }
    finally { setBusy(false); }
  };

  const patchProfile = (patch: Partial<Profile>) => setProfile((current) => current ? { ...current, ...patch } : current);
  const openSocial = (url: string) => { if (url.trim()) Linking.openURL(url.startsWith('http') ? url : `https://${url}`).catch(() => setError(t("That link could not be opened."))); };

  return (
    <TabScreen style={[styles.safe, isDark && styles.safeDark]} activeTab="Profile" onTabPress={onTabPress}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={styles.header}>
          <View>
            <Text style={[styles.eyebrow, isDark && styles.secondaryDark]}>MOVE TOGETHER</Text>
            <Text style={[styles.title, isDark && styles.textDark]}>{t("Profile")}</Text>
          </View>
          <MotionPressable motion="icon" haptic="selection" style={[styles.settingsButton, isDark && styles.insetDark]}
            onPress={() => setShowSettings(open => !open)} accessibilityRole="button"
            accessibilityLabel={t("Profile settings")} accessibilityState={{ expanded: showSettings }}>
            <Animated.View style={{ transform: [{ rotate: gear.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '30deg'] }) }] }}>
              <Ionicons name={showSettings ? 'settings' : 'settings-outline'} size={21} color={isDark ? darkColors.accent : '#315D46'} />
            </Animated.View>
          </MotionPressable>
        </View>

        {showSettings && <View style={[styles.settingsCard, isDark && styles.surfaceDark]}><Text style={[styles.cardTitle, isDark && styles.textDark]}>{t("App settings")}</Text>
            <LanguagePicker />
            <MeasurementSettings />
            <View style={styles.settingRow}><View style={styles.settingCopy}><Text style={[styles.settingTitle, isDark && styles.textDark]}>{t("Dark appearance")}</Text><Text style={[styles.settingHint, isDark && styles.secondaryDark]}>{t("Use dark colors throughout the app")}</Text></View><Switch value={isDark} onValueChange={setIsDark} trackColor={{ false: '#CDD8CE', true: '#6FA87C' }}/></View><Text style={[styles.settingsFootnote, isDark && styles.secondaryDark]}>{Platform.OS === "android" ? t("Manage app permissions in Android Settings.") : t("Workout and health permissions are managed in iPhone Settings.")}</Text></View>}

            <View style={[styles.profileCard, isDark && styles.surfaceDark]}>
              <MotionPressable style={styles.avatarButton} onPress={choosePhoto} disabled={busy} accessibilityRole="button" accessibilityLabel={t("Change profile picture")}>
                {profile.avatar_url ? <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage}/> : <View style={[styles.avatarPlaceholder, isDark && styles.insetDark]}><Text style={[styles.avatarInitial, isDark && styles.accentDark]}>{profile.name.trim().charAt(0).toUpperCase() || 'M'}</Text></View>}
                <View style={styles.cameraBadge}><Ionicons name="camera" size={13} color="#FFFFFF"/></View>
              </MotionPressable>
              <Text style={[styles.profileName, isDark && styles.textDark]}>{profile.name || t("Your name")}</Text>
              <Text style={[styles.codeLabel, isDark && styles.secondaryDark]}>{t("YOUR UNIQUE CODE")}</Text>
              <Text selectable style={[styles.codeValue, isDark && styles.accentDark]}>{profile.public_code || t("Creating your code…")}</Text>
              <Text style={[styles.shareHint, isDark && styles.secondaryDark]}>{t("Friends can search this code to find your public profile.")}</Text>
              <StatPointsGauge value={score} light={isDark}/>
              <Text style={[styles.shareHint, isDark && styles.secondaryDark]}>
                {partial && score != null ? t("Last 7 days · Private workout subtotal") : t("Last 7 days")}
              </Text>
              <View style={[styles.publicDivider, isDark && styles.dividerDark]}/>
              <Text style={[styles.bio, isDark && styles.secondaryDark]}>{profile.bio || t("Add a short bio to introduce yourself.")}</Text>
              {!!profile.interests.length && <View style={styles.chips}>{profile.interests.map((interest) => <View key={interest} style={[styles.chip, isDark && styles.insetDark]}><Text style={[styles.chipText, isDark && styles.secondaryDark]}>{t(interest)}</Text></View>)}</View>}
              <View style={styles.socialRow}>{profile.instagram_url ? <MotionPressable style={[styles.socialButton, isDark && styles.insetDark]} onPress={() => openSocial(profile.instagram_url)}><Ionicons name="logo-instagram" size={17} color={isDark ? darkColors.accent : '#315D46'}/><Text style={[styles.socialText, isDark && styles.accentDark]}>Instagram</Text></MotionPressable> : null}{profile.x_url ? <MotionPressable style={[styles.socialButton, isDark && styles.insetDark]} onPress={() => openSocial(profile.x_url)}><Ionicons name="logo-twitter" size={17} color={isDark ? darkColors.accent : '#315D46'}/><Text style={[styles.socialText, isDark && styles.accentDark]}>X</Text></MotionPressable> : null}</View>
              <MotionPressable style={styles.primaryButton} onPress={() => setEditing(true)}><Ionicons name="create-outline" size={18} color="#FFFFFF"/><Text style={styles.primaryText}>{t("Customize profile")}</Text></MotionPressable>
            </View>
            <MotionPressable style={styles.signOut} onPress={() => Alert.alert(t("Sign out?"), t("Your cloud profile will remain saved."), [{ text: t("Cancel"), style: 'cancel' }, { text: t("Sign out"), style: 'destructive', onPress: () => signOut(t) }])}><Text style={[styles.signOutText, isDark && styles.errorDark]}>{t("Sign out")}</Text></MotionPressable>

        {!!error && <Text style={[styles.error, isDark && styles.errorDark]}>{error}</Text>}
        {editing && profile && <View style={styles.modalBackdrop}><View style={[styles.editCard, isDark && styles.surfaceDark]}><ScrollView keyboardShouldPersistTaps="handled"><View style={styles.editHeading}><Text style={[styles.cardTitle, isDark && styles.textDark]}>{t("Customize profile")}</Text><MotionPressable motion="icon" hitSlop={10} accessibilityRole="button" onPress={() => { setProfile(savedProfile); setEditing(false); }} accessibilityLabel={t("Close editor")}><Ionicons name="close" size={24} color={isDark ? '#B7C6BA' : '#53695B'}/></MotionPressable></View><MotionPressable style={styles.photoEdit} onPress={choosePhoto}><Ionicons name="camera-outline" size={18} color={isDark ? darkColors.accent : '#315D46'}/><Text style={[styles.photoEditText, isDark && styles.accentDark]}>{t("Change profile picture")}</Text></MotionPressable><Field label={t("NAME")} value={profile.name} onChangeText={(name) => patchProfile({ name })} placeholder={t("Your name")}/><Field label={t("BIO")} value={profile.bio} onChangeText={(bio) => patchProfile({ bio })} placeholder={t("A few words about you")} multiline/><Field label={t("INSTAGRAM LINK")} value={profile.instagram_url} onChangeText={(instagram_url) => patchProfile({ instagram_url })} placeholder="instagram.com/yourname"/><Field label={t("X LINK")} value={profile.x_url} onChangeText={(x_url) => patchProfile({ x_url })} placeholder="x.com/yourname"/><Text style={[styles.fieldLabel, isDark && styles.secondaryDark]}>{t("INTERESTS")}</Text><View style={styles.chips}>{interestOptions.map((interest) => { const selected = profile.interests.includes(interest); return <MotionPressable key={interest} motion="tile" haptic="selection" accessibilityRole="button" accessibilityState={{ selected }} style={[styles.chip, isDark && styles.insetDark, selected && styles.chipSelected]} onPress={() => patchProfile({ interests: selected ? profile.interests.filter((item) => item !== interest) : [...profile.interests, interest] })}><Text style={[styles.chipText, isDark && styles.secondaryDark, selected && styles.chipTextSelected]}>{t(interest)}</Text></MotionPressable>; })}</View><MotionPressable style={styles.primaryButton} disabled={saving} onPress={saveProfile}><Text style={styles.primaryText}>{saving ? t("Saving to cloud…") : t("Save profile")}</Text></MotionPressable></ScrollView></View></View>}
      </ScrollView>
      </TabScreen>
  );
}

const styles = StyleSheet.create({
  undoPhoto: { minHeight: 44, alignSelf: 'center', justifyContent: 'center' },
  setupPhoto: { alignSelf: 'center', alignItems: 'center', gap: 10, padding: 8 },
  safe: { flex: 1, backgroundColor: '#F2F5F2' }, ...darkStyles, page: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 22, paddingBottom: 112 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 9, marginBottom: 20 }, eyebrow: { color: '#64746B', fontSize: 11, letterSpacing: 1, fontWeight: '700' }, title: { color: '#1D2D28', fontSize: 31, fontWeight: '700', marginTop: 5 }, settingsButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#E5EDE6', alignItems: 'center', justifyContent: 'center' },
  authCard: { padding: 21, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E0E7E1' }, cardTitle: { color: '#24342D', fontSize: 19, fontWeight: '700' }, bodyCopy: { color: '#55695C', fontSize: 14, lineHeight: 20, marginTop: 7, marginBottom: 12 },
  field: { marginTop: 13 }, fieldLabel: { color: '#586C5F', fontSize: 10, letterSpacing: 0.75, fontWeight: '700', marginBottom: 6 }, input: { minHeight: 47, borderRadius: 12, borderWidth: 1, borderColor: '#DCE5DD', paddingHorizontal: 13, color: '#26372E', backgroundColor: '#FBFCFB', fontSize: 14 }, inputDark: { color: '#EFF6F0', backgroundColor: '#1D2E24', borderColor: '#405747' }, multiline: { minHeight: 82, paddingTop: 12, textAlignVertical: 'top' }, primaryButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 13, backgroundColor: '#315D46', marginTop: 14, paddingHorizontal: 15 }, primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' }, disabledButton: { opacity: 0.48 },
  profileCard: { alignItems: 'center', padding: 21, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E0E7E1' }, avatarButton: { width: 86, height: 86, borderRadius: 43, position: 'relative' }, avatarImage: { width: 86, height: 86, borderRadius: 43, backgroundColor: '#E5EDE6' }, avatarPlaceholder: { width: 86, height: 86, borderRadius: 43, backgroundColor: '#DCE9DE', alignItems: 'center', justifyContent: 'center' }, avatarInitial: { color: '#315D46', fontSize: 31, fontWeight: '700' }, cameraBadge: { position: 'absolute', right: -1, bottom: 0, width: 27, height: 27, borderRadius: 14, backgroundColor: '#315D46', borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }, profileName: { color: '#24342D', fontSize: 23, fontWeight: '700', marginTop: 11 }, codeLabel: { color: '#586C5F', fontSize: 10, letterSpacing: 0.8, fontWeight: '700', marginTop: 13 }, codeValue: { color: '#315D46', fontSize: 16, letterSpacing: 1.1, fontWeight: '800', marginTop: 4 }, shareHint: { color: '#596D60', fontSize: 11, textAlign: 'center', marginTop: 4 },
  publicDivider: { alignSelf: 'stretch', height: StyleSheet.hairlineWidth, backgroundColor: '#E6ECE6', marginVertical: 15 }, bio: { color: '#53645A', fontSize: 14, lineHeight: 20, textAlign: 'center' }, chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 7, marginTop: 11 }, chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 16, backgroundColor: '#EEF3EE', borderWidth: 1, borderColor: '#E1EAE1' }, chipSelected: { backgroundColor: '#315D46', borderColor: '#315D46' }, chipText: { color: '#496051', fontSize: 12, fontWeight: '600' }, chipTextSelected: { color: '#FFFFFF' }, socialRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 13 }, socialButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, borderRadius: 18, backgroundColor: '#F0F4F0' }, socialText: { color: '#315D46', fontSize: 12, fontWeight: '600' },
  settingsCard: { backgroundColor: '#FFFFFF', borderRadius: 17, padding: 16, borderWidth: 1, borderColor: '#E0E7E1', marginBottom: 14 }, settingRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 }, settingCopy: { flex: 1 }, settingTitle: { color: '#26372E', fontSize: 14, fontWeight: '600' }, settingHint: { color: '#596D60', fontSize: 11, marginTop: 3 }, settingsFootnote: { color: '#596D60', fontSize: 11, lineHeight: 16, marginTop: 10 }, signOut: { alignSelf: 'center', padding: 14 }, signOutText: { color: '#A43F37', fontSize: 13, fontWeight: '600' }, error: { color: '#A43F37', fontSize: 12, lineHeight: 17, marginTop: 10, paddingHorizontal: 5 },
  modalBackdrop: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, padding: 14, backgroundColor: 'rgba(14,26,19,0.48)', justifyContent: 'center' }, editCard: { maxHeight: '90%', padding: 17, borderRadius: 19, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E3EAE3' }, editHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, photoEdit: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 8 }, photoEditText: { color: '#315D46', fontSize: 13, fontWeight: '600' },
});
