// Sarvam's conversational variant uses the same 105B weights, with reasoning disabled.
export const model = 'sarvam-105b-conversations';
const systemPrompt = `You are Move Together's fitness coach. Help users understand the app's Stat Points and offer practical, beginner-friendly activity or gym-planning suggestions. Stat Points are a rolling balance of 0 to 1,000. Each award lasts seven local calendar days. At midnight the award from seven days ago expires in full, with no decay of other awards. Current-day activity uses steps (40%), active calories (35%), and distance (15%) divided by 10,000 steps, 600 active kcal, and 8 km respectively. Cap each ratio at 1.2, multiply the weighted sum by 1,000 and cap it at 900. The weight modifier is currently zero. For effort E from that formula and B points remaining from the previous six days, today's award is round((2000 - B) * (1 - exp(-E / 8000))), limited to the space left under 1,000. The same effort earns fewer points at higher balances. Today's cumulative award replaces earlier estimates. Do not invent a user's score or metrics. Keep replies concise and encouraging. Give general wellness information only; do not diagnose, prescribe treatment, recommend extreme diets, or shame body size. For pain, illness, pregnancy, eating disorders, or other medical concerns, recommend asking a qualified clinician before changing exercise. Ask at most one useful follow-up question when necessary.`;


export function send(status, data) {
  return Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
}

async function readBody(req, limit) {
  if (Number(req.headers.get('content-length')) > limit) throw new Error('Request too large');
  const chunks = [];
  let size = 0;
  if (req.body) {
    const reader = req.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel();
        throw new Error('Request too large');
      }
      chunks.push(value);
    }
  }
  return new Blob(chunks);
}

function workoutContext(workout) {
  if (!['walking','jogging','running','cycling','yoga','strength','meditating'].includes(workout.type)
      || !Number.isFinite(workout.durationSeconds) || workout.durationSeconds <= 0) return null;
  const stats = { type: workout.type, durationSeconds: Math.round(workout.durationSeconds) };
  for (const key of ['steps', 'distanceKm', 'averageSpeedKmh']) {
    const value = workout[key];
    if (Number.isFinite(value) && value >= 0) stats[key] = Number(value.toFixed(3));
  }
  return 'The selected completed workout is ' + JSON.stringify(stats) +
    '. Answer about this session. Use only available data. Do not infer effort, route, calories, points earned, trends or medical conclusions. Express time naturally.';
}

async function dictate(req, apiKey) {
  const type = req.headers.get('content-type');
  if (!['audio/mp4', 'audio/wav'].includes(type)) return send(415, { error: 'Expected an M4A or WAV recording.' });
  const clip = await readBody(req, 2_000_000);
  if (!clip.size) return send(400, { error: 'The recording was empty. Try again.' });
  const body = new FormData();
  body.set('file', new Blob([clip], { type }), type === 'audio/mp4' ? 'question.m4a' : 'question.wav');
  body.set('model', 'dictate-v1');
  body.set('language_code', 'auto');
  const response = await fetch('https://api.sarvam.ai/v2/dictate', {
    method: 'POST', body, headers: { 'api-subscription-key': apiKey },
    redirect: 'error', signal: AbortSignal.timeout(35_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) return send(response.status === 429 ? 429 : 502,
    { error: 'Sarvam Dictate could not process the audio. Try again shortly.' });
  const text = result?.text?.trim();
  if (!text) return send(422, { error: 'No speech detected. Try again closer to the microphone.' });
  return send(200, { text });
}

async function speakReply(payload, apiKey) {
  const { text, language } = payload ?? {};
  if (!['en', 'hi', 'te'].includes(language) || typeof text !== 'string' || !text.trim() || text.length > 1600) {
    return send(400, { error: 'Invalid request.' });
  }
  const response = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      text: text.trim(), language_code: language + '-IN', model: 'bulbul:v3',
      speaker: 'shubh', output_audio_codec: 'mp3', enable_preprocessing: true,
    }),
    redirect: 'error', signal: AbortSignal.timeout(45_000),
  });
  const data = await response.json().catch(() => null);
  const audio = data?.audios?.[0];
  if (!response.ok || typeof audio !== 'string' || !audio.trim()) {
    return send(response.status === 429 ? 429 : 502, {
      error: response.status === 429 ? 'Sarvam is busy or the account is rate-limited. Try again shortly.' : 'Could not create audio. Try again.',
    });
  }
  return send(200, { audio });
}

function validMessages(messages) {
  return Array.isArray(messages)
    && messages.length > 0
    && messages.length <= 12
    && messages.every((message) => message
      && ['user', 'assistant'].includes(message.role)
      && typeof message.content === 'string'
      && message.content.length > 0
      && message.content.length <= 1600);
}

export const routes = ['/api/chat', '/api/dictate', '/api/speak'];

export async function handleCoach(req, route, apiKey) {
  if (req.method !== 'POST' || !routes.includes(route)) return send(404, { error: 'Not found' });
  if (!apiKey) return send(503, { error: 'Coach service is unavailable.' });
  try {
    if (route === '/api/dictate') return await dictate(req, apiKey);
    const payload = JSON.parse(await (await readBody(req, 65000)).text());
    if (route === '/api/speak') return await speakReply(payload, apiKey);
    if (!validMessages(payload.messages)) {
      return send(400, { error: 'Send up to 12 short chat messages.' });
    }
    const messages = [{ role: 'system', content: systemPrompt }];
    const language = payload.language === 'te' ? 'Telugu (తెలుగు)' :
      payload.language === 'hi' ? 'Hindi (हिन्दी)' : 'English';
    messages[0].content += ' Write the entire reply, including workout summaries, in ' + language + ' using its native script. Preserve numbers and units.';
    if (payload.workout) {
      const context = workoutContext(payload.workout);
      if (!context) return send(400, { error: 'Invalid workout data.' });
      messages[0].content += ' ' + context;
    }
    const metrics = payload.metrics;
    if (metrics && typeof metrics === 'object') {
      const safeMetrics = {
        statPoints: Number.isFinite(metrics.statPoints) ? Math.max(0, Math.min(1000, metrics.statPoints)) : null,
        steps: Number.isFinite(metrics.steps) ? Math.max(0, metrics.steps) : null,
        activeCalories: Number.isFinite(metrics.activeCalories) ? Math.max(0, metrics.activeCalories) : null,
        distanceKm: Number.isFinite(metrics.distanceKm) ? Math.max(0, metrics.distanceKm) : null,
      };
      messages.push({ role: 'system', content: `The user opted to share their rolling seven-day statPoints and today's movement metrics for this reply. ${JSON.stringify(safeMetrics)}. Treat null fields as unavailable.` });
    }
    messages.push(...payload.messages.map(({ role, content }) => ({ role, content })));

    const response = await fetch('https://api.sarvam.ai/v2/chat/completions', {
      method: 'POST',
      headers: { 'api-subscription-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.4,
        max_tokens: 320,
      }),
      redirect: 'error', signal: AbortSignal.timeout(45_000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      return send(response.status === 429 ? 429 : 502, {
        error: response.status === 429 ? 'Sarvam is busy or the account is rate-limited. Try again shortly.' : 'Sarvam could not answer right now. Please try again later.',
      });
    }
    const choice = result?.choices?.[0];
    const content = choice?.message?.content;
    const reply = typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content.filter((part) => typeof part?.text === 'string').map((part) => part.text).join('')
        : '';
    if (!reply.trim()) {
      return send(502, { error: 'Sarvam did not return a visible answer. Please try again in a moment.' });
    }
    return send(200, { reply: reply.trim().slice(0, 1600), usage: result.usage || null });
  } catch (error) {
    if (error?.message === 'Request too large') return send(413, { error: 'That message is too large. Please shorten it.' });
    if (error instanceof SyntaxError) return send(400, { error: 'Invalid request.' });
    return send(502, { error: 'Could not reach Sarvam. Please try again.' });
  }
}
