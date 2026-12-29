import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { User } from '@supabase/supabase-js';
import { MotionPressable } from './MotionPressable';
import { useAppTheme } from './AppTheme';
import { supabase } from './supabase';
import copy from './translations.json';

const labels = { en: 'English', hi: 'हिन्दी', te: 'తెలుగు' } as const;
export type Language = keyof typeof labels;
const languages = Object.keys(labels) as Language[];
const valid = (code: unknown): code is Language => languages.includes(code as Language);
const dictionary: Record<string, { hi: string; te: string }> = copy;
type Values = Record<string, number | string>;

export function translator(language: Language) {
  return (key: string, values?: Values) => {
    const text = language === 'en' ? key : dictionary[key]?.[language] || key;
    return values ? text.replace(/\{(\w+)\}/g, (slot, name) => String(values[name] ?? slot)) : text;
  };
}
export type Translate = ReturnType<typeof translator>;

type Preferences = { language: Language; locale: string; choose: (language: Language) => void; t: Translate };
const LanguageContext = createContext<Preferences | null>(null);
export const useLanguage = () => useContext(LanguageContext)!;

const deviceKey = 'move-together.language.welcome';
export function LanguageProvider({ user, children }: { user?: User; children: React.ReactNode }) {
  const key = user ? 'move-together.language.' + user.id : deviceKey;
  const [language, setLanguage] = useState<Language | null>(null);
  const queue = useRef(Promise.resolve());
  const revision = useRef(0);
  const remote = user?.user_metadata?.app_language;
  const accountId = user?.id;

  useEffect(() => {
    let live = true;
    async function load() {
      const local = await AsyncStorage.getItem(key).catch(() => null);
      const welcome = accountId && !local && !valid(remote)
        ? await AsyncStorage.getItem(deviceKey).catch(() => null) : null;
      if (!live) return;
      const pending = local?.startsWith('pending:') ? local.slice(8) : null;
      const selected = valid(pending) ? pending : valid(remote) ? remote :
        valid(local) ? local : valid(welcome) ? welcome : 'en';
      setLanguage(selected);
      if (accountId && (pending || (!valid(remote) && selected !== 'en'))) save(selected);
      else if (accountId && selected !== local) void AsyncStorage.setItem(key, selected).catch(() => {});
    }
    void load();
    return () => { live = false; };
  }, [key]);

  function save(next: Language) {
    // Write the latest choice immediately, even while an earlier network request is pending.
    const version = ++revision.current;
    const localWrite = AsyncStorage.setItem(key, accountId ? 'pending:' + next : next)
      .catch(() => Alert.alert(translator(next)('Could not save your language on this device.')));
    queue.current = queue.current.then(async () => {
      await localWrite;
      if (!accountId || !supabase || version !== revision.current) return;
      const { data } = await supabase.auth.getSession();
      if (data.session?.user.id !== accountId) return;
      const { error } = await supabase.auth.updateUser({ data: { app_language: next } });
      if (!error && version === revision.current) await AsyncStorage.setItem(key, next);
    }).catch(() => {
      // A pending account choice retries on the next launch.
    });
  }

  const preferences = useMemo<Preferences>(() => {
    const code = language ?? 'en';
    return { language: code, locale: code + '-IN', t: translator(code), choose(next) {
      if (code === next) return;
      setLanguage(next);
      save(next);
    } };
  }, [language, key]);
  if (!language) return null;
  return <LanguageContext.Provider value={preferences}>{children}</LanguageContext.Provider>;
}

export function LanguagePicker({ welcome = false }: { welcome?: boolean }) {
  const { language, t, choose } = useLanguage();
  const { isDark } = useAppTheme();
  const dark = welcome || isDark;
  return <View style={styles.group}>
    {!welcome && <Text style={[styles.title, dark && styles.light]}>{t('App language')}</Text>}
    <View accessibilityRole="radiogroup" accessibilityLabel={t('Choose your language')}
      style={[styles.row, dark && styles.rowDark]}>
      {languages.map(code => {
        const active = code === language;
        return <MotionPressable key={code} accessibilityRole="radio" accessibilityState={{ checked: active }}
          haptic="selection" onPress={() => choose(code)}
          style={[styles.choice, active && (dark ? styles.selectedDark : styles.selected)]}>
          <Text style={[styles.text, dark !== active && styles.light]}>{labels[code]}</Text>
        </MotionPressable>;
      })}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  group: { marginVertical: 12, gap: 8, width: '100%' },
  title: { fontWeight: '600', fontSize: 15, color: '#233F33' },
  row: { flexDirection: 'row', flexWrap: 'wrap', borderRadius: 16, padding: 4, backgroundColor: '#E6EEE8' },
  rowDark: { backgroundColor: '#304D42' },
  choice: { flex: 1, minWidth: 74, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 12, paddingVertical: 6 },
  selected: { backgroundColor: '#315D46' },
  selectedDark: { backgroundColor: '#CCF779' },
  text: { color: '#18392C', fontWeight: '600', fontSize: 14, textAlign: 'center' },
  light: { color: '#F3FAF5' },
});
