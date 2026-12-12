// Account activity log sent to ORVA Connected Apps (server to server).
// Env: ORVA_APP_KEY (orvaapp_…), optional ORVA_INGEST_URL. Without a key nothing
// is sent. Fire-and-forget: a slow or unreachable ORVA never blocks sign-in.
const lastActive = new Map();
const ipOf = req => String(req?.get?.('x-real-ip') || req?.ip || '');

export function orvaEvent(kind, user, req, extra = {}) {
  const key = process.env.ORVA_APP_KEY;
  if (!key) return;
  const id = user?.id != null ? String(user.id) : '';
  const body = {
    kind, visitor_uid: id ? `u${id}`.replace(/[^A-Za-z0-9_-]/g, '').padEnd(8, '0') : undefined, account_ref: id || undefined,
    email: user?.email || extra.email || undefined, name: user?.name || undefined, method: extra.method, detail: extra.detail,
    ip: ipOf(req), user_agent: String(req?.get?.('user-agent') || ''), path: String(req?.originalUrl || '').split('?')[0].slice(0, 300),
  };
  fetch(process.env.ORVA_INGEST_URL || 'https://orva.febro.id/api/connected/ingest', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(6000),
  }).then(async r => { if (!r.ok && r.status !== 202) console.error(`ORVA event ${kind} ${r.status}: ${(await r.text()).slice(0, 160)}`); })
    .catch(err => console.error(`ORVA event ${kind} failed: ${err.message}`));
}

/** "Active" at most once per 30 minutes per user. */
export function orvaActive(user, req) {
  if (!user?.id) return;
  const now = Date.now(); const k = String(user.id);
  if (now - (lastActive.get(k) || 0) < 30 * 60000) return;
  lastActive.set(k, now);
  if (lastActive.size > 20000) lastActive.clear();
  orvaEvent('active', user, req);
}
