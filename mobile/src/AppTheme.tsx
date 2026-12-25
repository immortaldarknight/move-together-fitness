import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

type ThemeValue = { isDark: boolean; setIsDark: (value: boolean) => void };
const ThemeContext = createContext<ThemeValue>({ isDark: false, setIsDark: () => undefined });
const storageKey = '@move-together/dark-appearance';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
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

  return <ThemeContext.Provider value={{ isDark, setIsDark: setIsDarkState }}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  return useContext(ThemeContext);
}
