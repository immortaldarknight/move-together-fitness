import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

try {
  process.loadEnvFile(fileURLToPath(new URL('./.env', import.meta.url)));
} catch {
  // The server still starts so /health can explain that local setup is missing.
}

const port = Number(process.env.CHAT_SERVER_PORT || 8787);
const apiKey = process.env.SARVAM_API_KEY;
// Sarvam's conversational variant uses the same 105B weights, with reasoning disabled.
const model = 'sarvam-105b-conversations';
const requestTimes = new Map();
const systemPrompt = `You are Move Together's fitness coach. Help users understand the app's Stat Points and offer practical, beginner-friendly activity or gym-planning suggestions. Stat Points are a rolling balance of 0 to 1,000. Each award lasts seven local calendar days. At midnight the award from seven days ago expires in full, with no decay of other awards. Current-day activity uses steps (40%), active calories (35%), and distance (15%) divided by 10,000 steps, 600 active kcal, and 8 km respectively. Cap each ratio at 1.2, multiply the weighted sum by 1,000 and cap it at 900. The weight modifier is currently zero. For effort E from that formula and B points remaining from the previous six days, today's award is round((2000 - B) * (1 - exp(-E / 8000))), limited to the space left under 1,000. The same effort earns fewer points at higher balances. Today's cumulative award replaces earlier estimates. Do not invent a user's score or metrics. Keep replies concise and encouraging. Give general wellness information only; do not diagnose, prescribe treatment, recommend extreme diets, or shame body size. For pain, illness, pregnancy, eating disorders, or other medical concerns, recommend asking a qualified clinician before changing exercise. Ask at most one useful follow-up question when necessary.`;

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      raw += chunk;
      if (Buffer.byteLength(raw) > 20_000) {
        reject(new Error('Request too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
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

const server = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method === 'GET' && req.url === '/health') {
    return send(res, 200, { ok: true, model, configured: Boolean(apiKey) });
  }
  if (req.method !== 'POST' || req.url !== '/api/chat') {
    return send(res, 404, { error: 'Not found' });
  }
  if (!apiKey) return send(res, 503, { error: 'Add SARVAM_API_KEY to the root .env file, then restart the coach server.' });

  const now = Date.now();
  const ip = req.socket.remoteAddress || 'unknown';
  const recent = (requestTimes.get(ip) || []).filter((time) => now - time < 86_400_000);
  const lastMinute = recent.filter((time) => now - time < 60_000);
  if (lastMinute.length >= 5 || recent.length >= 30) {
    return send(res, 429, { error: 'You have reached the coach message limit. Try again later.' });
  }

  try {
    const payload = await readJson(req);
    if (!validMessages(payload.messages)) {
      return send(res, 400, { error: 'Send up to 12 short chat messages.' });
    }
    const messages = [{ role: 'system', content: systemPrompt }];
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
    messages.push(...payload.messages);

    requestTimes.set(ip, [...recent, now]);
    const response = await fetch('https://api.sarvam.ai/v2/chat/completions', {
      method: 'POST',
      headers: { 'api-subscription-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.4,
        max_tokens: 320,
      }),
      signal: AbortSignal.timeout(45_000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      return send(res, response.status === 429 ? 429 : 502, {
        error: response.status === 429 ? 'Sarvam is busy or the account is rate-limited. Try again shortly.' : 'Sarvam could not answer right now. Check the server terminal and try again.',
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
      process.stderr.write(`Sarvam returned no visible text (finish_reason=${choice?.finish_reason || 'unknown'}).\n`);
      return send(res, 502, { error: 'Sarvam did not return a visible answer. Please try again in a moment.' });
    }
    return send(res, 200, { reply: reply.trim(), usage: result.usage || null });
  } catch (error) {
    if (error?.message === 'Request too large') return send(res, 413, { error: 'That message is too large. Please shorten it.' });
    return send(res, 400, { error: 'Could not read that message. Please try again.' });
  }
});

server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`Move Together coach server listening on port ${port} (${model}).\n`);
});
