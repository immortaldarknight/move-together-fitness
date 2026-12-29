import React, { createContext, useContext, useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useReducedMotion } from './useReducedMotion';

export const darkColors = {
  accent: '#A9E4BB',
  muted: '#C0D1C6',
  placeholder: '#AABEB0',
  border: '#455F50',
};

export const darkStyles = StyleSheet.create({
  safeDark: { backgroundColor: '#15241E' },
  surfaceDark: { backgroundColor: '#263930', borderColor: darkColors.border },
  textDark: { color: '#F3FAF5' },
  secondaryDark: { color: darkColors.muted },
  accentDark: { color: darkColors.accent },
  errorDark: { color: '#FFB4AB' },
  insetDark: { backgroundColor: '#334D40', borderColor: darkColors.border },
  dividerDark: { backgroundColor: darkColors.border },
});

// Keep the shadow on the outer card so the rounded glass can clip independently.
const android = Platform.OS === 'android';
const legacyShadows = android && Number(Platform.Version) < 28;
export const metricShadows = StyleSheet.create(legacyShadows ? {
  light: { elevation: 5 },
  dark: { elevation: 8 },
} : android ? {
  light: { boxShadow: '0 2px 3px rgba(16,45,32,0.12), 0 8px 14px -3px rgba(16,45,32,0.22)' },
  dark: { boxShadow: '0 2px 4px rgba(0,0,0,0.30), 0 8px 14px -3px rgba(0,0,0,0.48)' },
} : {
  light: { boxShadow: '0 2px 4px rgba(20,49,35,0.09), 0 9px 16px -4px rgba(25,59,42,0.19)' },
  dark: { boxShadow: '0 2px 4px rgba(0,0,0,0.24), 0 10px 18px -4px rgba(0,0,0,0.46)' },
});

type ThemeValue = { isDark: boolean; reduceMotion: boolean; setIsDark: (value: boolean) => void };
const ThemeContext = createContext<ThemeValue>({ isDark: false, reduceMotion: true, setIsDark: () => undefined });

export function ThemeProvider({ children, userId }: { children: React.ReactNode; userId: string }) {
  const storageKey = '@move-together/dark-appearance:' + userId;
  const reduceMotion = useReducedMotion();
  const [isDark, setIsDarkState] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(storageKey).then((stored) => {
      if (active) { setIsDarkState(stored === 'true'); setLoaded(true); }
    }).catch(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (loaded) void AsyncStorage.setItem(storageKey, String(isDark));
  }, [isDark, loaded]);

  return <ThemeContext.Provider value={{ isDark, reduceMotion, setIsDark: setIsDarkState }}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  return useContext(ThemeContext);
}
