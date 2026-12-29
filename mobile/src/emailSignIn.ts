import type { Translate } from './Language';
import { makeRedirectUri } from 'expo-auth-session';
import { supabase } from './supabase';

export const redirectUri = makeRedirectUri({ scheme: 'movetogether', path: 'auth/callback' });

// Display error codes only. A pasted URL, email or credential must never end up in an error.
export function signInError(error: { code?: string; status?: number; name?: string }, t?: Translate) {
  const code = error.code;
  if (code === 'otp_expired') return 'This confirmation link is invalid or already used.';
  if (error.status === 429 || code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') {
    return 'Too many requests. Wait before trying again. If you already confirmed, log in with your password.';
  }
  if (code === 'email_address_not_authorized') return 'This project can only send email to its team until a mail provider is connected.';
  if (code === 'email_address_invalid') return 'Check the email address and try again.';
  if (code === 'flow_state_expired' || code === 'flow_state_not_found' || code === 'bad_code_verifier' ||
      error.name === 'AuthPKCECodeVerifierMissingError' || code === 'pkce_code_verifier_not_found') {
    return 'The link no longer matches this sign-in.';
  }
  if (error.status && error.status >= 500) {
    return t ? t("The sign-in service returned HTTP {code}. Try again in a few minutes.", { code: error.status }) : `The sign-in service returned HTTP ${error.status}. Try again in a few minutes.`;
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) {
    return 'Could not reach the sign-in service. Check your connection and try again.';
  }
  if (code === 'signup_disabled' || code === 'email_provider_disabled') {
    return 'Email sign-up is disabled for this Supabase project.';
  }
  const reason = code && /^[a-z_]{2,60}$/.test(code) ? code : error.status;
  if (reason && t) return t("Supabase could not complete sign-in ({code}).", { code: reason });
  return reason ? `Supabase could not complete sign-in (${reason}).` : 'Could not complete sign-in. Check your connection and try again.';
}

function matchesCallback(link: URL, redirectUri: string) {
  const target = new URL(redirectUri);
  return link.protocol === target.protocol && link.host === target.host &&
    link.pathname.replace(/\/$/, '') === target.pathname.replace(/\/$/, '');
}

export function isAuthCallback(url: string, redirectUri: string) {
  try {
    const link = new URL(url);
    return matchesCallback(link, redirectUri) && (link.searchParams.has('code') || link.searchParams.has('error') || link.hash.includes('error='));
  } catch {
    return false;
  }
}

// Only exchange a code sent to this app's exact callback. Never log the URL.
export async function finishSignIn(url: string, t?: Translate): Promise<string | null> {
  if (!supabase || !isAuthCallback(url, redirectUri)) return 'Invalid sign-in return address.';
  const link = new URL(url);
  const params = link.searchParams;
  const fragment = new URLSearchParams(link.hash.slice(1));
  const error = params.get('error_code') || fragment.get('error_code');
  if (error || params.has('error') || fragment.has('error')) {
    return error ? signInError({ code: error }, t) : 'Sign-in was cancelled or declined.';
  }
  const code = params.get('code');
  if (!code) return 'No sign-in code was returned.';
  const flowId = params.get('sb_flow_id');
  try {
    const result = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    if (result.error) return signInError(result.error, t);
    return result.data.session ? null : 'Sign-in did not finish.';
  } catch {
    return 'Could not finish signing in.';
  }
}
