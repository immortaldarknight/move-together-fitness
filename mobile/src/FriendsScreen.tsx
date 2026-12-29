import { useLanguage } from './Language';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme, darkColors, darkStyles } from './AppTheme';
import BottomTabBar, { type BottomTab } from './BottomTabBar';
import { MotionPressable } from './MotionPressable';
import StatPointsGauge from './StatPointsGauge';
import type { Profile } from './ProfileScreen';
import { publicFields, useFriends } from './FriendsProvider';
import { canPush } from './friendAlerts';
import { supabase } from './supabase';

function Avatar({ person, size = 48 }: { person: Profile; size?: number }) {
  const frame = { height: size, width: size, borderRadius: size / 2 };
  if (person.avatar_url?.startsWith('https://')) return <Image source={{ uri: person.avatar_url }} style={frame} />;
  return <View style={[frame, s.avatar]}><Text style={[s.initial, { fontSize: size * 0.4 }]}>
    {Array.from(person.name.trim())[0]?.toUpperCase() || '?'}
  </Text></View>;
}

function Button({ label, onPress, subtle, icon, disabled }: {
  label: string; onPress: () => void; subtle?: boolean; disabled?: boolean; icon?: keyof typeof Ionicons.glyphMap;
}) {
  const { isDark } = useAppTheme();
  const color = subtle ? isDark ? darkColors.accent : '#315D46' : 'white';
  return <MotionPressable accessibilityRole="button" haptic="light" disabled={disabled} onPress={onPress}
    style={[s.button, subtle && s.subtle, subtle && isDark && darkStyles.insetDark, disabled && { opacity: 0.55 }]}>
    {icon && <Ionicons name={icon} color={color} size={18} />}
    <Text style={[s.action, { color }]}>{label}</Text>
  </MotionPressable>;
}

function RequestActions({ person }: { person: Profile }) {
  const { t } = useLanguage();
  const { links, change, busy, loading, error } = useFriends();
  const { isDark } = useAppTheme();
  const match = links.find(link => link.person.id === person.id);
  if (loading || error) return null;
  if (!match) return <Button label={t("Send friend request")} icon="person-add-outline" disabled={busy} onPress={() => change('send', person)} />;
  if (match.status === 'accepted' || !match.incoming) {
    return <Text style={[s.action, isDark && darkStyles.accentDark]}>
      {match.status === 'accepted' ? t("✓ Friends") : t("Request sent")}
    </Text>;
  }
  return <View style={s.wrap}>
    <Button label={t("Accept")} icon="checkmark" disabled={busy} onPress={() => change('accept', person)} />
    <Button label={t("Decline")} subtle disabled={busy} onPress={() => change('decline', person)} />
  </View>;
}

function socialLink(input: string, site: 'instagram' | 'x') {
  const handle = input.trim().replace(/^@/, '');
  if (!handle) return;
  if (/^[\w.]{1,40}$/.test(handle) && !handle.includes('..')) return 'https://' + site + '.com/' + handle;
  const path = handle.replace(/^https?:\/\//i, '');
  if ((site === 'x' ? /^(www\.)?(x|twitter)\.com\/[\w]+/i : /^(www\.)?instagram\.com\/[\w.]+/i).test(path)) {
    return 'https://' + path;
  }
}

type Props = { me: Profile; score: number | null; onTabPress: (tab: BottomTab) => void };

export default function FriendsScreen({ me, score, onTabPress }: Props) {
  const { t } = useLanguage();
  const { links, loading, refresh, error, push, enable } = useFriends();
  const { isDark } = useAppTheme();
  const [search, setSearch] = useState(false);
  const [selected, select] = useState<Profile | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);
  const [failure, setFailure] = useState(false);
  const [retry, setRetry] = useState(0);
  const [pulling, setPulling] = useState(false);
  const term = query.trim();
  const friends = links.filter(link => link.status === 'accepted').sort((a, b) => b.person.stat_points - a.person.stat_points);
  const inbox = links.filter(link => link.status === 'pending' && link.incoming);
  const sent = links.filter(link => link.status === 'pending' && !link.incoming);
  const person = links.find(link => link.person.id === selected?.id)?.person ?? selected;
  const ink = isDark && darkStyles.textDark;
  const muted = [s.muted, isDark && darkStyles.secondaryDark];
  const card = [s.card, isDark && darkStyles.surfaceDark];
  const accent = isDark ? darkColors.accent : '#315D46';

  useEffect(() => { void refresh(); }, []);
  useEffect(() => {
    setFailure(false);
    setResults([]);
    setSearching(!!term);
    if (!term || !supabase) return;
    let active = true;
    const client = supabase;
    const timer = setTimeout(async () => {
      try {
        const code = term.toUpperCase().replace(/[\s-]/g, '');
        const request = client.from('profiles').select(publicFields).neq('id', me.id).neq('name', '');
        const filtered = /^(MT)?[A-F0-9]{8}$/.test(code)
          ? request.eq('public_code', 'MT-' + code.slice(-8))
          : request.ilike('name', '%' + term.replace(/[\\%_]/g, '\\$&') + '%');
        const result = await filtered.order('name').limit(20);
        if (result.error) throw result.error;
        if (active) setResults(result.data as Profile[]);
      } catch { if (active) setFailure(true); }
      finally { if (active) setSearching(false); }
    }, 320);
    return () => { active = false; clearTimeout(timer); };
  }, [term, me.id, retry]);

  function row(item: Profile, actions = false) {
    return <View key={item.id} style={card}>
      <MotionPressable accessibilityRole="button" accessibilityHint={t("View public profile")} motion="card" style={s.row} onPress={() => select(item)}>
        <Avatar person={item} />
        <View style={s.flex}>
          <Text style={[s.name, ink]} numberOfLines={2}>{item.name}</Text>
          <Text style={muted}>{item.public_code}</Text>
        </View>
        <Text style={[s.points, { color: accent }]}>{item.stat_points} {t("pts")}</Text>
        <Ionicons name="chevron-forward" size={16} color={accent} />
      </MotionPressable>
      {actions && <RequestActions person={item} />}
    </View>;
  }

  function profile(p: Profile) {
    const instagram = socialLink(p.instagram_url, 'instagram');
    const x = socialLink(p.x_url, 'x');
    const open = (url: string) => Linking.openURL(url).catch(() => Alert.alert(t("Could not open this link.")));
    const difference = score === null ? null : p.stat_points - score;
    return <View style={[card, s.center]}>
      <Avatar person={p} size={84} />
      <Text style={[s.title, ink]}>{p.name}</Text>
      <Text style={muted}>{p.public_code}</Text>
      {!!p.bio && <Text style={[s.bio, ink]}>{p.bio}</Text>}
      <RequestActions person={p} />
      <StatPointsGauge value={p.stat_points} light={isDark} />
      {difference !== null && <Text style={muted}>{difference === 0 ? t("You’re tied") :
        t(difference > 0 ? '{n} ahead of you' : '{n} behind you', { n: Math.abs(difference) })} · {t("Last synced scores")}</Text>}
      {!!p.interests.length && <View style={s.wrap}>{p.interests.map((item, i) =>
        <Text key={i} style={[s.tag, isDark && darkStyles.insetDark, ink]}>{t(item)}</Text>)}</View>}
      <View style={s.wrap}>
        {instagram && <Button subtle label="Instagram" icon="logo-instagram" onPress={() => open(instagram)} />}
        {x && <Button subtle label="X" onPress={() => open(x)} />}
      </View>
    </View>;
  }

  function back() {
    if (selected) select(null);
    else { setSearch(false); setQuery(''); }
  }

  return <SafeAreaView edges={['top', 'left', 'right']} style={[s.screen, isDark && darkStyles.safeDark]}>
    <ScrollView key={selected?.id ?? (search ? 'search' : 'list')} contentContainerStyle={s.content}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={pulling} tintColor={accent} onRefresh={async () => {
        setPulling(true); setRetry(value => value + 1); await refresh(); setPulling(false);
      }} />}>
      <View style={[s.row, { flexWrap: 'wrap', justifyContent: 'space-between' }]}>
        {person || search ? <Button subtle label={person && search ? t("Search") : t("Friends")} icon="chevron-back" onPress={back} /> :
          <Text style={[s.title, ink]}>{t("Friends")}</Text>}
        {!person && !search && <Button label={t("Add friend")} icon="person-add-outline" onPress={() => setSearch(true)} />}
      </View>
      {!!error && <View style={card}><Text style={muted}>{error}</Text><Button subtle label={t("Retry")} onPress={refresh} /></View>}
      {person ? profile(person) : search ? <>
        <Text style={[s.title, ink]}>{t("Find a friend")}</Text>
        <View style={[...card, s.row]}>
          <Ionicons name="search" size={20} color={accent} />
          <TextInput style={[s.flex, s.search, ink]} value={query} onChangeText={setQuery} placeholder={t("Name or MT code")}
            autoFocus autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" maxLength={64}
            accessibilityLabel={t("Search by name or friend code")} placeholderTextColor={isDark ? darkColors.placeholder : '#597264'} />
        </View>
        {searching ? <ActivityIndicator color={accent} /> : failure ? <Button label={t("Search failed · Retry")} onPress={() => setRetry(n => n + 1)} /> :
          !term ? <Text style={muted}>{t("Use their full code for an exact match.")}</Text> :
            !results.length ? <Text style={muted}>{t("No one found. Check the name or code.")}</Text> :
              results.map(item => row(item, true))}
      </> : <>
        <View style={[...card, s.row]}>
          <View style={s.flex}><Text style={muted}>{t("Your friend code")}</Text><Text selectable style={[s.name, ink]}>{me.public_code}</Text></View>
          <Button label={t("Share")} subtle icon="share-outline" onPress={() => Share.share({ message: t("Find me on Move Together with {code}", { code: me.public_code }) }).catch(() => {})} />
        </View>
        {!!inbox.length && <Text style={[s.heading, ink]}>{t("Requests ·")} {inbox.length}</Text>}
        {inbox.map(link => row(link.person, true))}
        {loading ? <ActivityIndicator color={accent} /> : !friends.length && !error ?
          <View style={[card, s.center]}>
            <Ionicons name="people-outline" size={40} color={accent} />
            <Text style={[s.heading, ink]}>{t("No friends yet")}</Text>
            <Text style={muted}>{t("Add a friend to compare your Stat Points.")}</Text>
          </View> : !!friends.length && <>
            <Text style={[s.heading, ink]}>{t("Friends ·")} {friends.length}</Text>
            <Text style={muted}>{t("Last synced Stat Points · You")} {score ?? '–'}</Text>
            {friends.map(link => row(link.person))}
          </>}
        {!!sent.length && <Text style={[s.heading, ink]}>{t("Sent ·")} {sent.length}</Text>}
        {sent.map(link => row(link.person))}
        {canPush && !push && <Button subtle icon="notifications-outline" label={t("Enable request alerts")} onPress={enable} />}
        {!canPush && <Text style={muted}>{t("Request alerts appear while the app is open.")}</Text>}
      </>}
    </ScrollView>
    <BottomTabBar activeTab="Friends" onTabPress={tab => {
      if (tab === 'Friends') { select(null); setSearch(false); setQuery(''); void refresh(); }
      else onTabPress(tab);
    }} />
  </SafeAreaView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F2F5F2' },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: 18, paddingBottom: 124, gap: 13 },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  center: { alignItems: 'center', paddingVertical: 25 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '700', color: '#192F25' },
  heading: { fontSize: 19, fontWeight: '700', color: '#24342D', marginTop: 8 },
  card: { backgroundColor: '#FFFFFF', padding: 15, borderRadius: 16, gap: 11, borderColor: '#DFE8E0', borderWidth: 1 },
  name: { fontSize: 16, fontWeight: '600', color: '#213729' },
  muted: { color: '#52685B', fontSize: 13, lineHeight: 19 },
  points: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  button: { minHeight: 44, flexDirection: 'row', gap: 6, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, backgroundColor: '#315D46', borderRadius: 14 },
  subtle: { backgroundColor: '#E6F1EA' },
  action: { fontWeight: '600', fontSize: 14, color: '#315D46' },
  avatar: { backgroundColor: '#D8EBDD', alignItems: 'center', justifyContent: 'center' },
  initial: { color: '#315D46', fontWeight: '600' },
  tag: { paddingVertical: 6, paddingHorizontal: 12, color: '#315D46', backgroundColor: '#E5F0E7', borderRadius: 12 },
  bio: { color: '#20352D', lineHeight: 22, textAlign: 'center', fontSize: 15 },
  search: { minHeight: 44, fontSize: 16, color: '#213729' },
});
