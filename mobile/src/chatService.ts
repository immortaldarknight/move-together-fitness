import type { Language } from './Language';
import { supabase } from './supabase';
import type { ActivityRecord } from './activityHistory';

export type WorkoutFacts = Pick<ActivityRecord, 'type' | 'durationSeconds' | 'steps' | 'distanceKm' | 'averageSpeedKmh'>;
export const recapPrompt: CoachMessage = { role: 'user', content: 'Summarize this completed session in two short sentences. Mention one recorded detail and suggest one realistic next step. Plain text only.' };

export type CoachMessage = { role: 'user' | 'assistant'; content: string };
export type CoachMetrics = {
  statPoints: number | null;
  steps: number | null;
  activeCalories: number | null;
  distanceKm: number | null;
};

async function request(path: 'chat' | 'dictate' | 'speak', body: string | ArrayBuffer, signal?: AbortSignal) {
  const local = process.env.EXPO_PUBLIC_COACH_URL?.replace(/\/+$/, '');
  const project = process.env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
  const headers: Record<string, string> = { 'content-type': path === 'dictate' ? 'audio/mp4' : 'application/json' };
  if (!local) {
    const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabase || !key || !project?.startsWith('https://')) throw new Error('Coach service is unavailable.');
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) throw new Error('Please sign in again to use the coach.');
    headers.apikey = key;
    headers.authorization = 'Bearer ' + data.session.access_token;
  }
  // Account credentials only go to the configured Supabase project.
  const base = local || project + '/functions/v1/coach';
  const response = await fetch(base + '/api/' + path, {
    method: 'POST', headers, body, signal, redirect: 'error',
  }).catch(() => { throw new Error('Could not reach the coach server. Check your connection.'); });
  if (response.status === 401 || response.status === 403) throw new Error('Please sign in again to use the coach.');
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Coach service is unavailable.');
  return data;
}

export async function askCoach(messages: CoachMessage[], metrics?: CoachMetrics, workout?: WorkoutFacts, language: Language = 'en') {
  const data = await request('chat', JSON.stringify({ messages: messages.slice(-10), metrics, workout, language }));
  if (typeof data.reply !== 'string') throw new Error('The coach returned an empty reply. Try again.');
  return data.reply as string;
}

export async function speakReply(text: string, language: Language, signal: AbortSignal): Promise<string> {
  const data = await request('speak', JSON.stringify({ text, language }), signal);
  if (typeof data.audio !== 'string' || !data.audio) throw new Error('Could not create audio. Try again.');
  return data.audio;
}

export async function transcribe(audio: ArrayBuffer) {
  const data = await request('dictate', audio);
  if (typeof data.text !== 'string') throw new Error('Could not transcribe the recording.');
  return data.text as string;
}
