// Edge Function "staff": lets an OWNER add a login or set someone's password from the app's Staff tab.
// Creating logins needs the secret (service role) key, which lives only here on Supabase, never in the app.
// Plain fetch to the Supabase Auth admin API: no outside libraries.
//
// POST /functions/v1/staff   (Authorization: Bearer <the owner's own login token>)
//   { "action": "create", "email": "...", "full_name": "...", "role": "worker" | "owner", "password": "..." }
//   { "action": "set_password", "user_id": "...", "password": "..." }

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const admin = (path: string, init: RequestInit = {}) =>
  fetch(`${URL_}${path}`, { ...init, headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply(405, { message: 'Use POST.' });

  // 1. Who is asking? Must be a signed-in, active owner.
  const auth = req.headers.get('Authorization') || '';
  const me = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SECRET, Authorization: auth } });
  if (!me.ok) return reply(401, { message: 'Please sign in again.' });
  const caller = await me.json();
  const prof = await admin(`/rest/v1/profiles?id=eq.${caller.id}&select=role,active`);
  const [p] = prof.ok ? await prof.json() : [];
  if (!p || p.role !== 'owner' || !p.active) return reply(403, { message: 'Only an owner can add staff or set passwords.' });

  let body: Record<string, string>;
  try { body = await req.json(); } catch { return reply(400, { message: 'Bad request.' }); }
  const password = String(body.password || '');
  if (password.length < 8) return reply(400, { message: 'The password needs at least 8 letters or numbers.' });

  // 2. Add a login. app_metadata (only settable with the secret key) tells the database trigger
  //    handle_new_user() which role to give and to give access straight away.
  if (body.action === 'create') {
    const email = String(body.email || '').trim().toLowerCase();
    const role = body.role === 'owner' ? 'owner' : 'worker';
    const full_name = String(body.full_name || '').trim().slice(0, 80);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return reply(400, { message: 'That email does not look right.' });
    if (!full_name) return reply(400, { message: 'Please fill in: Full name' });
    const r = await admin('/auth/v1/admin/users', {
      method: 'POST',
      body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { full_name }, app_metadata: { role, active: true, added_by: caller.id } }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = String(j.msg || j.message || j.error_description || '');
      return reply(r.status, { message: /already|exists|registered/i.test(msg) ? 'Someone already uses that email.' : msg || 'Could not add that person.' });
    }
    return reply(200, { user: { id: j.id, email, full_name, role } });
  }

  // 3. Set a new password for someone (e.g. a worker who forgot theirs and has no email access).
  if (body.action === 'set_password') {
    const id = String(body.user_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return reply(400, { message: 'Unknown person.' });
    const r = await admin(`/auth/v1/admin/users/${id}`, { method: 'PUT', body: JSON.stringify({ password }) });
    if (!r.ok) return reply(r.status, { message: 'Could not set the password.' });
    return reply(200, { ok: true });
  }

  return reply(400, { message: 'Unknown action.' });
});
