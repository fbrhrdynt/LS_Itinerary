// Direct Google sign-in (OpenID Connect, PKCE). Env: GOOGLE_CLIENT_ID,
// GOOGLE_CLIENT_SECRET, APP_URL; redirect URI <APP_URL>/auth/google/callback.
import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { randomToken, safeEqual } from './oidc.js';

const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
export const googleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.APP_URL);
export function googleCallbackUrl() {
  const url = new URL(process.env.APP_URL);
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') throw new Error('HTTPS required');
  return `${url.origin}/auth/google/callback`;
}
export function startGoogle() {
  const flow = { state: randomToken(), nonce: randomToken(), verifier: randomToken(), expires: Date.now() + 600000 };
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: googleCallbackUrl(), response_type: 'code', scope: 'openid email profile',
    state: flow.state, nonce: flow.nonce, prompt: 'select_account',
    code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'), code_challenge_method: 'S256',
  }).toString();
  return { flow, url: url.href };
}
export async function verifyGoogleToken(token, nonce, key = jwks) {
  const { payload } = await jwtVerify(token, key, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: process.env.GOOGLE_CLIENT_ID, algorithms: ['RS256'],
    requiredClaims: ['sub', 'email', 'email_verified', 'nonce', 'exp', 'iat'],
  });
  if (!safeEqual(payload.nonce, nonce) || payload.email_verified !== true || typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 255
    || typeof payload.email !== 'string' || payload.email.length > 255 || (payload.azp && payload.azp !== process.env.GOOGLE_CLIENT_ID)) throw new Error('Identity rejected');
  return { sub: payload.sub, email: payload.email.trim().toLowerCase(), name: String(payload.name || payload.email).slice(0, 120) };
}
export async function exchangeGoogle(code, flow) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: googleCallbackUrl(), code_verifier: flow.verifier }),
  });
  if (!response.ok) throw new Error('Code exchange rejected');
  const tokens = await response.json();
  return verifyGoogleToken(tokens.id_token, flow.nonce);
}
