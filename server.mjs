import { handleCoach, model, routes } from './supabase/functions/coach/api.mjs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

try {
  process.loadEnvFile(fileURLToPath(new URL('./.env', import.meta.url)));
} catch {
  // The server still starts so /health can explain that local setup is missing.
}

const port = Number(process.env.CHAT_SERVER_PORT || 8787);
const apiKey = process.env.SARVAM_API_KEY;
const requestTimes = new Map();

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

const server = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method === 'GET' && req.url === '/health') {
    return send(res, 200, { ok: true, model, configured: Boolean(apiKey) });
  }
  if (req.method !== 'POST' || !routes.includes(req.url)) {
    return send(res, 404, { error: 'Not found' });
  }
  if (!apiKey) return send(res, 503, { error: 'Add SARVAM_API_KEY to the root .env file, then restart the coach server.' });

  const now = Date.now();
  const ip = req.socket.remoteAddress + req.url;
  const recent = (requestTimes.get(ip) || []).filter((time) => now - time < 86_400_000);
  const lastMinute = recent.filter((time) => now - time < 60_000);
  if (lastMinute.length >= 5 || recent.length >= 30) {
    return send(res, 429, { error: 'You have reached the coach message limit. Try again later.' });
  }

  try {
    requestTimes.set(ip, [...recent, now]);
    const request = new Request('http://localhost' + req.url, {
      method: 'POST', headers: { 'content-type': req.headers['content-type'] ?? '' },
      body: req, duplex: 'half',
    });
    const result = await handleCoach(request, req.url, apiKey);
    send(res, result.status, await result.json());
  } catch {
    send(res, 502, { error: 'Could not reach Sarvam. Please try again.' });
  }
});

server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`Move Together coach server listening on port ${port} (${model}).\n`);
});
