// LIVE backend: talks to Supabase over plain fetch (no outside libraries).
// Auth = GoTrue (/auth/v1), tables = PostgREST (/rest/v1), photos = Storage (/storage/v1), staff = Edge Function (/functions/v1).
// Every backend (this one and demo.js) exposes the same methods; see docs/ARCHITECTURE.md → "Backend contract".
import { TABLES } from '../core/farm.js';
import { compressImage } from './images.js';
import { uid } from '../core/format.js';

/** Tables added after v2.0. Missing ones load as empty until the database update is run. */
const LATER_TABLES = ['sheep_records'];

const SESSION_KEY = 'grain-graze-session';
const nextDay = (ymd) => new Date(Date.parse(ymd + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);

/** An error from the server or the network. `offline` = the request never reached the server. */
export class DbError extends Error {
  constructor(message, { status = 0, code = '', offline = false } = {}) { super(message); this.status = status; this.code = code; this.offline = offline; }
}
export const isOffline = (e) => !!(e && (e.offline || /Failed to fetch|NetworkError|Load failed|network/i.test(String(e.message || e))));
/** The row already exists (same id) — e.g. an offline entry that was sent before but the reply got lost. */
export const isAlreadySaved = (e) => !!(e && e.code === '23505' && /_pkey/.test(String(e.message)));

export function LiveDB(cfg) {
  const BASE = cfg.SUPABASE_URL.replace(/\/+$/, ''), KEY = cfg.SUPABASE_ANON_KEY;
  const urlCache = {};
  let sess = null; try { sess = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { /* no saved session */ }
  let authCb = () => {};
  let refreshing = null; // one refresh at a time: Supabase refresh tokens can only be used once
  const keep = (s) => { sess = s; try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch (e) { /* storage full or blocked */ } };
  const fromToken = (j) => ({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Math.floor(Date.now() / 1000) + Number(j.expires_in || 3600), user: j.user || null });
  const signedOut = () => { keep(null); authCb('SIGNED_OUT'); };

  async function call(path, opts = {}, auth = true) {
    const headers = { apikey: KEY, ...(opts.headers || {}) };
    if (auth) { const t = await token(); if (t) headers.Authorization = 'Bearer ' + t; }
    let body = opts.body;
    if (opts.json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.json); }
    let res;
    try { res = await fetch(BASE + path, { method: opts.method || 'GET', headers, body }); }
    catch (e) { throw new DbError('No connection. Check your signal and try again.', { offline: true }); }
    const text = await res.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!res.ok) {
      if (res.status === 401 && auth && sess) signedOut();
      const msg = (data && (data.msg || data.message || data.error_description || data.error)) || `Request failed (${res.status})`;
      throw new DbError(msg, { status: res.status, code: (data && data.code) || '' });
    }
    return data;
  }

  async function token() {
    if (!sess) return null;
    if (sess.expires_at - 60 > Date.now() / 1000) return sess.access_token;
    refreshing ||= (async () => {
      try {
        const j = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', json: { refresh_token: sess.refresh_token } }, false);
        keep({ ...fromToken(j), user: j.user || sess.user });
      } catch (e) {
        // No signal: keep the session so the person stays signed in and can work offline.
        if (!isOffline(e)) signedOut();
        else throw e;
      } finally { refreshing = null; }
    })();
    await refreshing;
    return sess && sess.access_token;
  }

  const rest = (t, q = '') => `/rest/v1/${t}${q}`;
  const ret = { Prefer: 'return=representation' };

  // Links from emails land here: #access_token=...&type=recovery (password reset) or #error=... (expired link)
  let recovery = false, linkError = '';
  if (/error_description=|error_code=/.test(location.hash)) {
    const h = new URLSearchParams(location.hash.slice(1));
    linkError = /expired|otp/i.test((h.get('error_code') || '') + (h.get('error_description') || ''))
      ? 'That password link has expired or was already used. Type your email and tap "Forgot password?" for a new one, then open the newest email straight away.'
      : 'That link did not work: ' + (h.get('error_description') || h.get('error_code') || '').replace(/\+/g, ' ');
    history.replaceState(null, '', location.pathname);
  } else if (/access_token=/.test(location.hash)) {
    const h = new URLSearchParams(location.hash.slice(1));
    keep({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_at: Math.floor(Date.now() / 1000) + Number(h.get('expires_in') || 3600), user: null });
    recovery = ['recovery', 'invite'].includes(h.get('type'));
    history.replaceState(null, '', location.pathname);
  }

  return {
    mode: 'live',
    takeLinkError() { const e = linkError; linkError = ''; return e; },
    async session() {
      if (!sess) return null;
      if (!sess.user) {
        try { sess.user = await call('/auth/v1/user'); keep(sess); }
        catch (e) { if (isOffline(e)) return sess; return null; }
      }
      if (recovery) { recovery = false; setTimeout(() => authCb('PASSWORD_RECOVERY'), 0); return 'recovery'; }
      return sess;
    },
    userId: () => (sess && sess.user && sess.user.id) || null,
    onAuth(cb) { authCb = cb; },
    async signIn(email, password) { keep(fromToken(await call('/auth/v1/token?grant_type=password', { method: 'POST', json: { email, password } }, false))); },
    async signOut() { try { await call('/auth/v1/logout', { method: 'POST' }); } catch (e) { /* already signed out */ } signedOut(); },
    async resetPassword(email) { await call('/auth/v1/recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { method: 'POST', json: { email } }, false); },
    async setPassword(password) { await call('/auth/v1/user', { method: 'PUT', json: { password } }); },

    async profile() {
      if (!sess || !sess.user) return null;
      const rows = await call(rest('profiles', `?id=eq.${sess.user.id}&select=*`));
      return rows[0] ? { ...rows[0], email: rows[0].email || sess.user.email } : { id: sess.user.id, email: sess.user.email, role: null };
    },
    async profiles() { return (await call(rest('profiles', '?select=*&order=created_at.asc'))) || []; },
    async loadAll() {
      const out = {};
      await Promise.all(TABLES.map(async (t) => {
        let rows = [], from = 0; const page = 1000;
        try {
          for (;;) {
            const data = await call(rest(t, `?select=*&order=created_at.desc&limit=${page}&offset=${from}`));
            rows = rows.concat(data); if (data.length < page) break; from += page;
          }
        } catch (e) {
          // A table added in a later version (e.g. sheep_records in v2.4) may not exist yet if the
          // app went live before the database update. Show it as empty instead of failing the whole load.
          if (!(LATER_TABLES.includes(t) && (e.code === 'PGRST205' || e.code === '42P01' || e.status === 404))) throw e;
        }
        out[t] = rows;
      }));
      return out;
    },
    async insert(t, row) { const d = await call(rest(t), { method: 'POST', json: row, headers: ret }); return d[0]; },
    async update(t, id, patch) {
      const d = await call(rest(t, `?id=eq.${id}`), { method: 'PATCH', json: patch, headers: ret });
      if (!d || !d.length) throw new DbError('This entry can no longer be changed (24-hour limit passed). Ask Aminu to correct it.');
      return d[0];
    },
    async remove(t, id) {
      const d = await call(rest(t, `?id=eq.${id}`), { method: 'DELETE', headers: ret });
      if (!d || !d.length) throw new DbError('This entry can no longer be deleted (24-hour limit passed).');
    },
    /** Latest 200 changes, or every change between two dates (for the Excel export). */
    async changeLog(range) {
      const q = range ? `?select=*&order=changed_at.asc&limit=10000${range.from ? `&changed_at=gte.${range.from}` : ''}${range.to ? `&changed_at=lt.${nextDay(range.to)}` : ''}` : '?select=*&order=changed_at.desc&limit=200';
      try { return (await call(rest('change_log', q))) || []; } catch (e) { return []; }
    },
    /** Links to receipt photos that work for `seconds` (one request for many photos). { path: url } */
    async receiptLinks(paths, seconds) {
      if (!paths.length) return {};
      const out = {};
      for (let i = 0; i < paths.length; i += 100) {
        const d = await call('/storage/v1/object/sign/receipts', { method: 'POST', json: { expiresIn: seconds, paths: paths.slice(i, i + 100) } });
        for (const x of d || []) if (x.signedURL && !x.error) out[x.path] = BASE + '/storage/v1' + x.signedURL;
      }
      return out;
    },

    /** Photos: shrink first so they are quick on mobile data. Accepts a File or an already-shrunk Blob. */
    prepareImage: (file) => compressImage(file),
    async uploadReceipt(blob) {
      const path = `${new Date().toISOString().slice(0, 7)}/${uid()}.jpg`;
      await call(`/storage/v1/object/receipts/${path}`, { method: 'POST', body: blob, headers: { 'Content-Type': 'image/jpeg' } });
      return path;
    },
    async receiptUrl(path) {
      if (!path) return '';
      if (urlCache[path] && urlCache[path].exp > Date.now()) return urlCache[path].url;
      try {
        const d = await call(`/storage/v1/object/sign/receipts/${path}`, { method: 'POST', json: { expiresIn: 3600 } });
        const url = BASE + '/storage/v1' + (d.signedURL || d.signedUrl);
        urlCache[path] = { url, exp: Date.now() + 50 * 60 * 1000 };
        return url;
      } catch (e) { return ''; }
    },

    // ---- staff (owners only; the database rules enforce this too)
    async updateProfile(id, patch) {
      const d = await call(rest('profiles', `?id=eq.${id}`), { method: 'PATCH', json: patch, headers: ret });
      if (!d || !d.length) throw new DbError('Only an owner can change staff.');
      return d[0];
    },
    /** Create a login or set a new password. Needs the "staff" Edge Function (supabase/functions/staff). */
    async staffAction(body) { return call('/functions/v1/staff', { method: 'POST', json: body }); },
  };
}
