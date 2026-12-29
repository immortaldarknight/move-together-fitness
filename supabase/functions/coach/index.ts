import { handleCoach, routes, send } from './api.mjs';

const url = Deno.env.get('SUPABASE_URL');
const publicKeys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
const clientKey = publicKeys.default || Deno.env.get('SUPABASE_ANON_KEY');
const sarvam = Deno.env.get('SARVAM_API_KEY');

Deno.serve(async (request: Request) => {
  const path = new URL(request.url).pathname.replace(/^\/coach(?=\/)/, '');
  if (request.method !== 'POST' || !routes.includes(path)) return send(404, { error: 'Not found' });

  const authorization = request.headers.get('authorization');
  const unauthorized = () => send(401, { error: 'Please sign in again to use the coach.' });
  if (!authorization || !/^Bearer [^\s.]+\.[^\s.]+\.[^\s.]+$/i.test(authorization)) return unauthorized();
  const unavailable = () => send(503, { error: 'Coach service is unavailable.' });
  if (!url || !clientKey || !sarvam) return unavailable();

  // Supabase verifies the caller's JWT. Only a live, non-anonymous user session
  // can reserve a slot. Never send this token or the Supabase key to Sarvam.
  try {
    const quota = await fetch(url + '/rest/v1/rpc/consume_coach_quota', {
      method: 'POST',
      headers: { authorization, apikey: clientKey, 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint_name: path.slice('/api/'.length) }),
      redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    if (quota.status === 401 || quota.status === 403) return unauthorized();
    if (!quota.ok) return unavailable();
    const allowed = await quota.json();
    if (allowed === false) return send(429, { error: 'You have reached the coach message limit. Try again later.' });
    if (allowed !== true) return unavailable();
  } catch {
    return unavailable();
  }
  return handleCoach(request, path, sarvam);
});
