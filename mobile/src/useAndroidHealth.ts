import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isRunningInExpoGo } from 'expo';
import { syncHealthConnect, type SyncState } from './healthConnect';

type Snapshot = Exclude<Awaited<ReturnType<typeof syncHealthConnect>>, string>;
const supported = Platform.OS === 'android' && !isRunningInExpoGo();

export function useAndroidHealth(userId: string, home: boolean) {
  const key = 'move-together.health-connect:' + userId;
  const [state, setState] = useState<SyncState>('off');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const busy = useRef(false);
  const enabled = useRef(false);
  const generation = useRef(0);

  async function refresh(ask = false) {
    if (!supported || busy.current || (!ask && (!enabled.current || AppState.currentState !== 'active'))) return;
    const current = generation.current;
    busy.current = true;
    if (ask) setState('loading');
    try {
      const result = await syncHealthConnect(ask);
      if (current !== generation.current) return;
      if (typeof result === 'string') {
        setSnapshot(null);
        setState(result);
        return;
      }
      enabled.current = true;
      setSnapshot(result);
      setState('connected');
      if (ask) await AsyncStorage.setItem(key,'yes');
    } catch {
      if (current === generation.current) setState('error');
    } finally {
      if (current === generation.current) busy.current = false;
    }
  }

  useEffect(() => {
    if (!supported) return;
    const current = ++generation.current;
    void AsyncStorage.getItem(key).then(value => {
      if (generation.current !== current || value !== 'yes') return;
      enabled.current = true;
      void refresh();
    }).catch(() => {});
    const listener = AppState.addEventListener('change', s => { if (s === 'active') void refresh(); });
    const timer = setInterval(() => void refresh(), 120000);
    return () => {
      generation.current++;
      busy.current = enabled.current = false;
      listener.remove();
      clearInterval(timer);
    };
  }, [key]);
  useEffect(() => { if (home) void refresh(); }, [home]);

  async function connect() {
    try {
      if (!supported) return setState('unsupported');
      if (state === 'install') {
        setState('off');
        await Linking.openURL('https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata');
      } else if (state === 'denied' || snapshot) {
        if (!snapshot) setState('off');
        (await import('react-native-health-connect')).openHealthConnectSettings();
      } else await refresh(true);
    } catch { setState('error'); }
  }

  return { state, connect, snapshot, refresh: () => refresh() };
}
