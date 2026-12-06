/* Grain-Graze — data layer. Live mode uses Supabase; demo mode keeps sample data on this phone only. */
(function () {
  const TABLES = ['chicken_batches', 'chicken_sales', 'chicken_deaths', 'feed_purchases', 'misc_expenses', 'goat_records'];
  const cfg = window.GRAIN_GRAZE_CONFIG || {};
  const live = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);

  // Shrink photos before upload so they are quick on mobile data
  async function compressImage(file, maxSide = 1600, quality = 0.72) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
    } finally { URL.revokeObjectURL(url); }
  }

  // ------------------------------------------------------------ LIVE (Supabase over plain fetch — no outside libraries)
  function LiveDB() {
    const BASE = cfg.SUPABASE_URL.replace(/\/+$/, ''), KEY = cfg.SUPABASE_ANON_KEY, SKEY = 'grain-graze-session';
    const urlCache = {};
    let sess = null; try { sess = JSON.parse(localStorage.getItem(SKEY)); } catch (e) {}
    let authCb = () => {};
    const keep = (s) => { sess = s; try { s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch (e) {} };
    const fromToken = (j) => ({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Math.floor(Date.now() / 1000) + Number(j.expires_in || 3600), user: j.user });

    async function call(path, opts = {}, auth = true) {
      const headers = { apikey: KEY, ...(opts.headers || {}) };
      if (auth) { const t = await token(); if (t) headers.Authorization = 'Bearer ' + t; }
      if (opts.json !== undefined) { headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(opts.json); }
      const res = await fetch(BASE + path, { method: opts.method || 'GET', headers, body: opts.body });
      const text = await res.text();
      let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
      if (!res.ok) {
        if (res.status === 401 && auth && sess) { keep(null); authCb('SIGNED_OUT'); }
        throw new Error((data && (data.msg || data.message || data.error_description || data.error)) || `Request failed (${res.status})`);
      }
      return data;
    }
    async function token() {
      if (!sess) return null;
      if (sess.expires_at - 60 > Date.now() / 1000) return sess.access_token;
      try {
        const j = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', json: { refresh_token: sess.refresh_token } }, false);
        keep(fromToken(j)); return sess.access_token;
      } catch (e) { keep(null); authCb('SIGNED_OUT'); return null; }
    }
    const rest = (t, q = '') => `/rest/v1/${t}${q}`;
    const ret = { Prefer: 'return=representation' };

    // Password-reset link lands here with the session in the address (#access_token=...&type=recovery)
    let recovery = false;
    if (/access_token=/.test(location.hash)) {
      const h = new URLSearchParams(location.hash.slice(1));
      keep({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_at: Math.floor(Date.now() / 1000) + Number(h.get('expires_in') || 3600), user: null });
      recovery = h.get('type') === 'recovery';
      history.replaceState(null, '', location.pathname);
    }

    return {
      mode: 'live',
      async session() {
        if (!sess) return null;
        if (!sess.user) { try { sess.user = await call('/auth/v1/user'); keep(sess); } catch (e) { return null; } }
        if (recovery) { recovery = false; setTimeout(() => authCb('PASSWORD_RECOVERY'), 0); return 'recovery'; }
        return sess;
      },
      onAuth(cb) { authCb = cb; },
      async signIn(email, password) { const j = await call('/auth/v1/token?grant_type=password', { method: 'POST', json: { email, password } }, false); keep(fromToken(j)); },
      async signOut() { try { await call('/auth/v1/logout', { method: 'POST' }); } catch (e) {} keep(null); authCb('SIGNED_OUT'); },
      async resetPassword(email) { await call('/auth/v1/recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { method: 'POST', json: { email } }, false); },
      async setPassword(password) { await call('/auth/v1/user', { method: 'PUT', json: { password } }); },
      async profile() {
        if (!sess || !sess.user) return null;
        const rows = await call(rest('profiles', `?id=eq.${sess.user.id}&select=*`));
        return rows[0] ? { ...rows[0], email: sess.user.email } : { id: sess.user.id, email: sess.user.email, role: null };
      },
      async profiles() { return (await call(rest('profiles', '?select=id,full_name,email,role'))) || []; },
      async loadAll() {
        const out = {};
        await Promise.all(TABLES.map(async (t) => {
          let rows = [], from = 0; const page = 1000;
          for (;;) {
            const data = await call(rest(t, `?select=*&order=created_at.desc&limit=${page}&offset=${from}`));
            rows = rows.concat(data); if (data.length < page) break; from += page;
          }
          out[t] = rows;
        }));
        return out;
      },
      async insert(t, row) { const d = await call(rest(t), { method: 'POST', json: row, headers: ret }); return d[0]; },
      async update(t, id, patch) {
        const d = await call(rest(t, `?id=eq.${id}`), { method: 'PATCH', json: patch, headers: ret });
        if (!d || !d.length) throw new Error('This entry can no longer be changed (24-hour limit passed). Ask Aminu to correct it.');
        return d[0];
      },
      async remove(t, id) {
        const d = await call(rest(t, `?id=eq.${id}`), { method: 'DELETE', headers: ret });
        if (!d || !d.length) throw new Error('This entry can no longer be deleted (24-hour limit passed).');
      },
      async changeLog() { try { return (await call(rest('change_log', '?select=*&order=changed_at.desc&limit=200'))) || []; } catch (e) { return []; } },
      async uploadReceipt(file) {
        const blob = await compressImage(file);
        const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
        const path = `${new Date().toISOString().slice(0, 7)}/${id}.jpg`;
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
    };
  }

  // ------------------------------------------------------------ DEMO
  function DemoDB() {
    const KEY = 'grain-graze-demo-v2';
    const USERS = {
      bashir: { id: 'u-bashir', full_name: 'Bashir', email: 'bashir@demo', role: 'worker' },
      aminu: { id: 'u-aminu', full_name: 'Aminu', email: 'aminu@demo', role: 'owner' },
    };
    const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
    const ago = (days) => new Date(Date.now() - days * 864e5);
    const ymd = (d) => d.toISOString().slice(0, 10);

    function seed() {
      const B = 'u-bashir';
      const mk = (o, days) => ({ id: uid(), created_by: B, created_at: ago(days).toISOString(), ...o });
      const b1 = mk({ bought_on: ymd(ago(95)), qty: 200, price_each: 850, supplier: 'Zartech, Kaduna' }, 95);
      const b2 = mk({ bought_on: ymd(ago(50)), qty: 300, price_each: 900, supplier: 'Zartech, Kaduna' }, 50);
      const b3 = mk({ bought_on: ymd(ago(9)), qty: 250, price_each: 950, supplier: 'Chi Farms' }, 9);
      [b1, b2, b3].forEach((b) => (b.batch_code = window.Calc.batchCode(b.bought_on)));
      return {
        chicken_batches: [b3, b2, b1],
        chicken_sales: [
          mk({ batch_id: b1.id, sold_on: ymd(ago(50)), qty: 120, price_each: 5500, buyer: 'Market women, Kawo' }, 50),
          mk({ batch_id: b1.id, sold_on: ymd(ago(44)), qty: 68, price_each: 6000, buyer: 'Restaurant order' }, 44),
          mk({ batch_id: b2.id, sold_on: ymd(ago(4)), qty: 150, price_each: 6500, buyer: 'Central market' }, 4),
        ],
        chicken_deaths: [
          mk({ batch_id: b1.id, died_on: ymd(ago(80)), qty: 12, reason: 'Sickness' }, 80),
          mk({ batch_id: b2.id, died_on: ymd(ago(30)), qty: 9, reason: 'Heat' }, 30),
          mk({ batch_id: b3.id, died_on: ymd(ago(2)), qty: 3, reason: 'Unknown' }, 2),
        ],
        feed_purchases: [
          mk({ bought_on: ymd(ago(90)), bags: 10, price_per_bag: 21000, feed_type: 'chicken_feed' }, 90),
          mk({ bought_on: ymd(ago(60)), bags: 15, price_per_bag: 20500, feed_type: 'chicken_feed' }, 60),
          mk({ bought_on: ymd(ago(40)), bags: 4, price_per_bag: 15000, feed_type: 'goat_feed' }, 40),
          mk({ bought_on: ymd(ago(35)), bags: 12, price_per_bag: 22000, feed_type: 'chicken_feed' }, 35),
          mk({ bought_on: ymd(ago(8)), bags: 14, price_per_bag: 22500, feed_type: 'chicken_feed' }, 8),
          mk({ bought_on: ymd(ago(4)), bags: 3, price_per_bag: 15500, feed_type: 'goat_feed' }, 4),
        ],
        misc_expenses: [
          mk({ spent_on: ymd(ago(70)), category: 'medicine', for_animal: 'chickens', description: 'Vaccines', amount: 18000 }, 70),
          mk({ spent_on: ymd(ago(40)), category: 'electricity', for_animal: 'general', description: 'Prepaid units', amount: 15000 }, 40),
          mk({ spent_on: ymd(ago(6)), category: 'light_bulbs', for_animal: 'chickens', description: '4 bulbs', amount: 6000 }, 6),
          mk({ spent_on: ymd(ago(5)), category: 'medicine', for_animal: 'goats', description: 'Dewormer', amount: 7500 }, 5),
        ],
        goat_records: [
          mk({ record_on: ymd(ago(100)), record_type: 'starting_count', qty: 18 }, 100),
          mk({ record_on: ymd(ago(45)), record_type: 'birth', qty: 5, mothers: 3 }, 45),
          mk({ record_on: ymd(ago(20)), record_type: 'sold', qty: 2, price_each: 65000 }, 20),
          mk({ record_on: ymd(ago(7)), record_type: 'death', qty: 1, notes: 'Old age' }, 7),
          mk({ record_on: ymd(ago(3)), record_type: 'birth', qty: 2, mothers: 2 }, 3),
        ],
        change_log: [],
      };
    }
    let store; try { store = JSON.parse(localStorage.getItem(KEY)); } catch (e) { store = null; }
    if (!store) { store = seed(); try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { alert('Demo storage is full — remove some photos.'); } };
    let me = null; try { me = USERS[sessionStorage.getItem('grain-graze-demo-user')] || null; } catch (e) {}
    let authCb = () => {};
    const canChange = (row) => me && (me.role === 'owner' || (row.created_by === me.id && Date.now() - new Date(row.created_at) < 864e5));

    return {
      mode: 'demo',
      async session() { return me ? { user: me } : null; },
      onAuth(cb) { authCb = cb; },
      async signIn(who) { me = USERS[who]; try { sessionStorage.setItem('grain-graze-demo-user', who); } catch (e) {} authCb('SIGNED_IN', { user: me }); },
      async signOut() { me = null; try { sessionStorage.removeItem('grain-graze-demo-user'); } catch (e) {} authCb('SIGNED_OUT', null); },
      async resetPassword() {}, async setPassword() {},
      async profile() { return me; },
      async profiles() { return Object.values(USERS); },
      async loadAll() { const o = {}; TABLES.forEach((t) => (o[t] = [...store[t]].sort((a, b) => b.created_at.localeCompare(a.created_at)))); return o; },
      async insert(t, row) {
        if (t === 'chicken_batches' && store[t].some((b) => b.batch_code === row.batch_code)) throw new Error('duplicate key value violates unique constraint');
        const r = { id: uid(), created_by: me.id, created_at: new Date().toISOString(), ...row };
        store[t].push(r); save(); return r;
      },
      async update(t, id, patch) {
        const r = store[t].find((x) => x.id === id);
        if (!canChange(r)) throw new Error('This entry can no longer be changed (24-hour limit passed). Ask Aminu to correct it.');
        store.change_log.unshift({ table_name: t, row_id: id, action: 'edit', old_data: { ...r }, new_data: { ...r, ...patch }, changed_by: me.id, changed_at: new Date().toISOString() });
        Object.assign(r, patch, { updated_at: new Date().toISOString() }); save(); return r;
      },
      async remove(t, id) {
        const r = store[t].find((x) => x.id === id);
        if (!canChange(r)) throw new Error('This entry can no longer be deleted (24-hour limit passed).');
        store.change_log.unshift({ table_name: t, row_id: id, action: 'delete', old_data: { ...r }, changed_by: me.id, changed_at: new Date().toISOString() });
        store[t] = store[t].filter((x) => x.id !== id); save();
      },
      async changeLog() { return store.change_log.slice(0, 200); },
      async uploadReceipt(file) {
        const blob = await compressImage(file, 900, 0.6);
        return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
      },
      async receiptUrl(path) { return path || ''; },
      reset() { localStorage.removeItem(KEY); location.reload(); },
    };
  }

  window.DB = live ? LiveDB() : DemoDB();
})();
