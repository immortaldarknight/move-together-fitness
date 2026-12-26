import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { fetch as expoFetch } from 'expo/fetch';
import { AppState } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anonKey && !url.includes('your-project'));

const exchangeUrl = url?.replace(/\/+$/, '') + '/auth/v1/token?grant_type=pkce';

function waitForForeground() {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timeout);
      subscription.remove();
      resolve();
    };
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') finish();
    });
    const timeout = setTimeout(finish, 10_000);
  });
}

// The SDK clears the verifier once exchangeCodeForSession returns, even on
// network failure. Keep recovery inside that request. Never resend an email
// or repeat an exchange after receiving an HTTP response.
const fetchForSupabase: typeof fetch = async (input, init) => {
  if (typeof input !== 'string' || input !== exchangeUrl || init?.method !== 'POST' ||
      typeof init.body !== 'string') {
    return fetch(input, init);
  }
  await waitForForeground();
  try {
    return await fetch(input, init);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    await new Promise(resolve => setTimeout(resolve, 900));
    await waitForForeground();
    return expoFetch(input, {
      method: 'POST', headers: init.headers, body: init.body, signal: init.signal,
      credentials: 'omit', redirect: 'error',
    });
  }
};

export const supabase = isSupabaseConfigured
  ? createClient(url!, anonKey!, {
      global: { fetch: fetchForSupabase },
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    })
  : null;
