import Constants from 'expo-constants';

export type CoachMessage = { role: 'user' | 'assistant'; content: string };
export type CoachMetrics = {
  statPoints: number | null;
  steps: number | null;
  activeCalories: number | null;
  distanceKm: number | null;
};

function chatUrl() {
  const hostUri = Constants.expoConfig?.hostUri;
  const host = hostUri?.split(':')[0];
  if (!host) throw new Error('Start Expo with --lan and keep your iPhone and computer on the same Wi-Fi.');
  return `http://${host}:8787/api/chat`;
}

export async function askCoach(messages: CoachMessage[], metrics?: CoachMetrics) {
  let response: Response;
  try {
    response = await fetch(chatUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: messages.slice(-10), metrics }),
    });
  } catch {
    throw new Error('Could not reach the coach server. Start `node server.mjs` on your computer, then retry.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'The coach could not reply. Try again.');
  if (typeof data.reply !== 'string') throw new Error('The coach returned an empty reply. Try again.');
  return data.reply as string;
}
