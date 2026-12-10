/* Grain-Graze — app screens. Bashir records; Aminu sees everything. */
(function () {
  const C = window.Calc;
  const DB = window.DB;
  if (!DB) return;
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#app');

  // ---------------------------------------------------------------- helpers
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (x) => String(x).padStart(2, '0');
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const thisMonth = () => todayStr().slice(0, 7);
  const n = (v) => Number(v) || 0;
  const naira = (v) => (v < 0 ? '−' : '') + '₦' + Math.abs(Math.round(n(v))).toLocaleString('en-NG');
  const nairaShort = (v) => {
    const a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e6) return `${s}₦${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}m`;
    if (a >= 1e3) return `${s}₦${Math.round(a / 1e3)}k`;
    return `${s}₦${Math.round(a)}`;
  };
  const count = (v) => n(v).toLocaleString('en-NG');
  const toDate = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
  const fmtDate = (s) => (s ? toDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const fmtMonth = (m) => (m ? toDate(m + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : 'All time');
  const fmtWeek = (k) => { const mon = k.slice(2), sun = C.addDays(mon, 6); const a = toDate(mon), b = toDate(sun);
    const sameMonth = a.getMonth() === b.getMonth();
    return `${a.toLocaleDateString('en-GB', { day: 'numeric', month: sameMonth ? undefined : 'short' })} – ${b.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`; };
  const fmtPeriod = (p) => (!p ? 'All time' : p.startsWith('W:') ? 'Week of ' + fmtWeek(p) : fmtMonth(p));
  const thisWeek = () => 'W:' + C.mondayOf(todayStr());
  const fmtWhen = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  function toast(msg, bad) {
    const t = document.createElement('div');
    t.className = 'toast' + (bad ? ' bad' : '');
    t.textContent = msg; document.body.appendChild(t);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, bad ? 5000 : 2200);
  }
  function friendlyError(e) {
    const m = String(e && (e.message || e)) || 'Something went wrong';
    if (/duplicate key|unique/i.test(m)) return 'A batch already exists for that week. Pick that batch or check the date.';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'No connection. Check your signal and try again.';
    if (/Invalid login/i.test(m)) return 'Email or password is wrong.';
    if (/row-level security|permission/i.test(m)) return 'You are not allowed to do that. Ask Aminu.';
    return m;
  }

  // In-app "are you sure?" box (works everywhere, unlike the browser's confirm pop-up)
  function ask(msg, yes = 'Yes', danger = true) {
    return new Promise((res) => {
      const bg = document.createElement('div');
      bg.className = 'sheet-bg ask';
      bg.innerHTML = `<div class="sheet"><p class="ask-msg">${esc(msg)}</p><div class="sheet-actions"><button class="btn ghost" data-ans="0">Cancel</button><button class="btn ${danger ? 'danger' : ''}" data-ans="1">${esc(yes)}</button></div></div>`;
      bg.addEventListener('click', (e) => { const b = e.target.closest('[data-ans]'); if (b || e.target === bg) { bg.remove(); res(!!(b && b.dataset.ans === '1')); } });
      document.body.appendChild(bg);
    });
  }

  // ---------------------------------------------------------------- state
  const S = {
    profile: null, people: {}, data: null, month: thisMonth(),
    tab: 'overview', entryFilter: { who: '', kind: '' }, form: null, installEvt: null,
  };

  // ---------------------------------------------------------------- what Bashir can record
  const REASONS = ['Sickness', 'Heat', 'Cold', 'Attacked by animal', 'Crushed / injured', 'Unknown', 'Other'];
  const MISC_CATS = { medicine: 'Medicine', light_bulbs: 'Light bulbs', electricity: 'Electricity', other: 'Other' };
  const FOR = { chickens: 'Chickens', goats: 'Goats', general: 'Whole farm' };
  const FEED_TYPES = { chicken_feed: 'Chicken feed', goat_feed: 'Goat feed' };
  const GOAT_TYPES = { birth: 'Goats gave birth', death: 'Goat died', bought: 'Goats bought', sold: 'Goats sold', starting_count: 'Starting count' };
  const GOAT_QTY = { starting_count: 'How many goats are on the farm now?', birth: 'How many kids were born?', death: 'How many died?', bought: 'How many bought?', sold: 'How many sold?' };

  const batchName = (id) => { const b = S.data.chicken_batches.find((x) => x.id === id); return b ? b.batch_code : '(deleted batch)'; };
  const summaries = () => S.data.chicken_batches.map((b) => C.batchSummary(b, S.data.chicken_sales, S.data.chicken_deaths));
  const goatsNow = () => C.goatSummary(S.data.goat_records, '').now;
  const chickensAlive = () => summaries().reduce((a, s) => a + Math.max(0, s.alive), 0);
  const dataBundle = () => ({ batches: S.data.chicken_batches, sales: S.data.chicken_sales, feed: S.data.feed_purchases, misc: S.data.misc_expenses, goats: S.data.goat_records });

  const KINDS = {
    batch: {
      table: 'chicken_batches', art: 'chick', animal: 'chickens', label: 'New chicken batch', btn: 'Bought chicks', date: 'bought_on',
      fields: [
        { key: 'bought_on', label: 'Date bought', type: 'date', req: true },
        { key: '_code', type: 'info', text: (v) => v.bought_on ? `Batch ID: <b>${C.batchCode(v.bought_on)}</b>` : '' },
        { key: 'qty', label: 'How many chicks?', type: 'int', req: true },
        { key: 'price_each', label: 'Price for each chick (₦)', type: 'money', req: true },
        { key: '_total', type: 'total', calc: (v) => n(v.qty) * n(v.price_each), text: 'Total paid' },
        { key: 'supplier', label: 'Bought from (optional)', type: 'text' },
        { key: 'notes', label: 'Notes (optional)', type: 'textarea' },
        { key: 'receipt_path', label: 'Receipt photo (optional)', type: 'photo' },
      ],
      before: (v) => { v.batch_code = C.batchCode(v.bought_on); },
      validate: (v, old) => {
        const code = C.batchCode(v.bought_on);
        const clash = S.data.chicken_batches.find((b) => b.batch_code === code && (!old || b.id !== old.id));
        if (clash) return `Batch ${code} already exists (bought ${fmtDate(clash.bought_on)}). Only one batch per week.`;
        if (old) { const s = C.batchSummary({ ...old, qty: v.qty }, S.data.chicken_sales, S.data.chicken_deaths); if (s.alive < 0) return `This batch already has ${s.sold} sold and ${s.died} died. Chicks bought can't be less than ${s.sold + s.died}.`; }
      },
      describe: (r) => ({ title: 'Chicks bought', detail: `Batch ${r.batch_code} · ${count(r.qty)} chicks × ${naira(r.price_each)}`, amount: n(r.qty) * n(r.price_each), dir: 'out' }),
    },
    sale: {
      table: 'chicken_sales', art: 'sale', animal: 'chickens', label: 'Sell chickens', btn: 'Sold chickens', date: 'sold_on',
      fields: [
        { key: 'batch_id', label: 'Which batch?', type: 'batch', req: true },
        { key: 'sold_on', label: 'Date sold', type: 'date', req: true },
        { key: 'qty', label: 'How many sold?', type: 'int', req: true },
        { key: 'price_each', label: 'Price for each chicken (₦)', type: 'money', req: true },
        { key: '_total', type: 'total', calc: (v) => n(v.qty) * n(v.price_each), text: 'Total received' },
        { key: 'buyer', label: 'Sold to (optional)', type: 'text' },
        { key: 'notes', label: 'Notes (optional)', type: 'textarea' },
        { key: 'receipt_path', label: 'Receipt photo (optional)', type: 'photo' },
      ],
      validate: (v, old) => aliveCheck(v, old, 'sold'),
      describe: (r) => ({ title: 'Chickens sold', detail: `Batch ${batchName(r.batch_id)} · ${count(r.qty)} × ${naira(r.price_each)}${r.buyer ? ' · ' + r.buyer : ''}`, amount: n(r.qty) * n(r.price_each), dir: 'in' }),
    },
    death: {
      table: 'chicken_deaths', art: 'feather', animal: 'chickens', label: 'Chickens died', btn: 'Chickens died', date: 'died_on',
      fields: [
        { key: 'batch_id', label: 'Which batch?', type: 'batch', req: true },
        { key: 'died_on', label: 'Date', type: 'date', req: true },
        { key: 'qty', label: 'How many died?', type: 'int', req: true },
        { key: 'reason', label: 'Why? (best guess)', type: 'select', options: Object.fromEntries(REASONS.map((r) => [r, r])) },
        { key: 'notes', label: 'Notes (optional)', type: 'textarea' },
        { key: 'receipt_path', label: 'Photo (optional)', type: 'photo' },
      ],
      validate: (v, old) => aliveCheck(v, old, 'died'),
      describe: (r) => ({ title: 'Chickens died', detail: `Batch ${batchName(r.batch_id)} · ${count(r.qty)} died${r.reason ? ' · ' + r.reason : ''}`, amount: 0, dir: 'none' }),
    },
    feed: {
      table: 'feed_purchases', art: 'feed-sack', animal: null, label: 'Feed bought', btn: 'Feed bought', date: 'bought_on',
      fields: [
        { key: 'feed_type', label: 'Which feed?', type: 'choice', options: FEED_TYPES, req: true },
        { key: 'bought_on', label: 'Date bought', type: 'date', req: true },
        { key: 'bags', label: 'How many bags?', type: 'int', req: true },
        { key: 'price_per_bag', label: 'Price for each bag (₦)', type: 'money', req: true },
        { key: '_total', type: 'total', calc: (v) => n(v.bags) * n(v.price_per_bag), text: 'Total paid' },

        { key: 'notes', label: 'Notes (optional)', type: 'textarea' },
        { key: 'receipt_path', label: 'Receipt photo (optional)', type: 'photo' },
      ],
      describe: (r) => ({ title: FEED_TYPES[r.feed_type] ? FEED_TYPES[r.feed_type] + ' bought' : 'Feed bought', detail: `${count(r.bags)} bags × ${naira(r.price_per_bag)}`, amount: n(r.bags) * n(r.price_per_bag), dir: 'out' }),
    },
    misc: {
      table: 'misc_expenses', art: 'receipt', animal: null, label: 'Other spending', btn: 'Other spending', date: 'spent_on',
      fields: [
        { key: 'category', label: 'What was it for?', type: 'choice', options: MISC_CATS, req: true },
        { key: 'for_animal', label: 'For which animals?', type: 'choice', options: FOR, req: true },
        { key: 'spent_on', label: 'Date', type: 'date', req: true },
        { key: 'amount', label: 'Amount paid (₦)', type: 'money', req: true },
        { key: 'description', label: 'Details (e.g. name of medicine)', type: 'text', reqIf: (v) => v.category === 'other' },
        { key: 'receipt_path', label: 'Receipt photo (optional)', type: 'photo' },
      ],
      describe: (r) => ({ title: MISC_CATS[r.category] || 'Spending', detail: `${FOR[r.for_animal] || ''}${r.description ? ' · ' + r.description : ''}`, amount: n(r.amount), dir: 'out' }),
    },
    goat: {
      table: 'goat_records', art: 'goat', animal: 'goats', label: 'Goats', btn: 'Goats', date: 'record_on',
      fields: [
        { key: 'record_type', label: 'What happened?', type: 'choice', options: GOAT_TYPES, req: true },
        { key: 'record_on', label: 'Date', type: 'date', req: true },
        { key: 'mothers', label: 'How many goats gave birth?', type: 'int', req: true, showIf: (v) => v.record_type === 'birth' },
        { key: 'qty', label: (v) => GOAT_QTY[v.record_type] || 'How many?', type: 'int', req: true, showIf: (v) => !!v.record_type },
        { key: 'price_each', label: 'Price for each goat (₦)', type: 'money', req: true, showIf: (v) => ['bought', 'sold'].includes(v.record_type) },
        { key: '_total', type: 'total', calc: (v) => n(v.qty) * n(v.price_each), text: 'Total', showIf: (v) => ['bought', 'sold'].includes(v.record_type) },
        { key: 'notes', label: 'Notes (optional)', type: 'textarea', showIf: (v) => !!v.record_type },
        { key: 'receipt_path', label: 'Receipt photo (optional)', type: 'photo', showIf: (v) => !!v.record_type },
      ],
      before: (v) => { if (v.record_type !== 'birth') v.mothers = null; if (!['bought', 'sold'].includes(v.record_type)) v.price_each = null; },
      validate: (v, old) => {
        if (v.record_type === 'starting_count') {
          const ex = S.data.goat_records.find((r) => r.record_type === 'starting_count' && (!old || r.id !== old.id));
          if (ex) return `The starting count was already recorded on ${fmtDate(ex.record_on)}. Use “gave birth”, “bought”, “died” or “sold” instead.`;
        }
        if (['death', 'sold'].includes(v.record_type)) {
          let avail = goatsNow();
          if (old && ['death', 'sold'].includes(old.record_type)) avail += n(old.qty);
          if (n(v.qty) > avail) return `There are only ${avail} goats recorded. Check the number.`;
        }
        if (v.record_type === 'birth' && n(v.mothers) > goatsNow() + (old ? n(old.qty) : 0)) return 'More mothers than goats on the farm. Check the number.';
      },
      describe: (r) => {
        const t = r.record_type;
        if (t === 'birth') return { title: 'Goats gave birth', detail: `${count(r.mothers)} gave birth · ${count(r.qty)} kids born`, amount: 0, dir: 'none' };
        if (t === 'death') return { title: 'Goat died', detail: `${count(r.qty)} died`, amount: 0, dir: 'none' };
        if (t === 'starting_count') return { title: 'Goats counted (start)', detail: `${count(r.qty)} goats`, amount: 0, dir: 'none' };
        if (t === 'bought') return { title: 'Goats bought', detail: `${count(r.qty)} × ${naira(r.price_each)}`, amount: n(r.qty) * n(r.price_each), dir: 'out' };
        return { title: 'Goats sold', detail: `${count(r.qty)} × ${naira(r.price_each)}`, amount: n(r.qty) * n(r.price_each), dir: 'in' };
      },
    },
  };
  const art = (kind, cls = 'art') => `<img class="${cls}" src="illus/${KINDS[kind].art}.svg" alt="">`;
  const animalOf = (kind, row) => {
    if (KINDS[kind].animal) return KINDS[kind].animal;
    if (kind === 'feed') return row ? (row.feed_type === 'goat_feed' ? 'goats' : 'chickens') : 'general';
    return (row && row.for_animal) || 'general';
  };
  const ANIMAL_LABEL = { chickens: 'Chickens', goats: 'Goats', general: 'Whole farm' };
  const KIND_BY_TABLE = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [v.table, k]));

  function aliveCheck(v, old, word) {
    const b = S.data.chicken_batches.find((x) => x.id === v.batch_id);
    if (!b) return 'Choose a batch.';
    let alive = C.batchSummary(b, S.data.chicken_sales, S.data.chicken_deaths).alive;
    if (old && old.batch_id === v.batch_id) alive += n(old.qty);
    if (n(v.qty) > alive) return `Batch ${b.batch_code} only has ${alive} chickens left. You can't record ${v.qty} ${word}.`;
  }

  // All entries as one list (newest first)
  function allEntries() {
    const out = [];
    for (const [kind, k] of Object.entries(KINDS)) {
      for (const r of S.data[k.table]) out.push({ kind, k, row: r, date: r[k.date], ...k.describe(r) });
    }
    return out.sort((a, b) => String(b.row.created_at).localeCompare(String(a.row.created_at)));
  }
  const canChange = (row) => S.profile.role === 'owner' || (row.created_by === S.profile.id && Date.now() - new Date(row.created_at) < 864e5);
  const who = (id) => (S.people[id] && (S.people[id].full_name || S.people[id].email)) || 'Someone';

  // ---------------------------------------------------------------- boot & auth
  async function boot() {
    if (DB.mode === 'live') {
      DB.onAuth((evt) => {
        if (evt === 'PASSWORD_RECOVERY') return renderSetPassword();
        if (evt === 'SIGNED_OUT') { S.profile = null; S.data = null; closeSheet(); renderLogin(); }
      });
    } else DB.onAuth((evt) => { if (evt === 'SIGNED_OUT') renderLogin(); else start(); });
    const sess = await DB.session();
    if (sess === 'recovery') return; // the auth listener shows the new-password screen
    if (sess) start(); else renderLogin();
  }

  async function start() {
    app.innerHTML = '<div class="loading"><img class="loading-logo" src="brand/logo-original-style.svg" alt="Grain-Graze Agricultural &amp; Consultancy LTD"><div class="spinner"></div><span>Loading farm records…</span></div>';
    try {
      S.profile = await DB.profile();
      if (!S.profile || !S.profile.role) return renderNoRole();
      const [data, people] = await Promise.all([DB.loadAll(), DB.profiles()]);
      S.data = data; S.people = Object.fromEntries(people.map((p) => [p.id, p]));
      render();
    } catch (e) {
      const raw = String((e && e.message) || e || '');
      const setup = /permission denied|row-level security|relation .* does not exist|function .* does not exist/i.test(raw);
      app.innerHTML = `<div class="center-card"><h2>Could not load records</h2>
        <p>${setup ? 'The farm database is not fully set up yet. Please contact Laive AI.' : esc(friendlyError(e))}</p>
        ${raw ? `<p class="note">Details for Laive AI: ${esc(raw)}</p>` : ''}
        <button class="btn" data-act="retry">Try again</button> <button class="btn ghost" data-act="logout">Sign out</button></div>`;
    }
  }
  async function reload() { S.data = await DB.loadAll(); render(); }

  function brand() { return `<div class="brand"><img src="icon.svg" alt="" width="40" height="40"><div><b>Grain-Graze</b><small>Agricultural &amp; Consultancy LTD</small></div></div>`; }
  const TAGLINE = 'Healthy birds. Happy goats. Honest prices.';
  function loginShell(inner) {
    return `<div class="login"><div class="login-art" aria-hidden="true"><svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMax slice"><circle cx="300" cy="230" r="150" class="la-mint"/><path d="M40 240 A160 160 0 0 1 360 240" class="la-sun"/></svg></div>
      <div class="login-in"><img class="login-logo" src="brand/logo-original-style.svg" alt="Grain-Graze Agricultural &amp; Consultancy LTD">
      <p class="tagline">${TAGLINE}</p>${inner}<p class="foot">Farm records app · by Laive AI</p></div></div>`;
  }

  function renderLogin() {
    if (DB.mode === 'demo') {
      app.innerHTML = loginShell(`<div class="card login-card">
          <div class="demo-note">Demo mode: sample data, saved on this phone only.</div>
          <button class="btn big role" data-act="demo" data-who="bashir"><img src="illus/chick.svg" alt=""><span>Open as Bashir<small>Field worker: record things</small></span></button>
          <button class="btn big ghost role" data-act="demo" data-who="aminu"><img src="illus/sale.svg" alt=""><span>Open as Aminu<small>Owner: see the dashboard</small></span></button>
        </div>`);
      return;
    }
    app.innerHTML = loginShell(`<form class="card login-card" id="loginForm">
        <h2>Sign in</h2>
        <label>Email<input type="email" name="email" autocomplete="username" required inputmode="email"></label>
        <label>Password<div class="pw"><input type="password" name="password" autocomplete="current-password" required><button type="button" class="link" data-act="togglepw">Show</button></div></label>
        <button class="btn big" type="submit">Sign in</button>
        <button type="button" class="link" data-act="forgot">Forgot password?</button>
      </form>`);
    $('#loginForm').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target), btn = e.target.querySelector('[type=submit]');
      btn.disabled = true; btn.textContent = 'Signing in…';
      try { await DB.signIn(String(f.get('email')).trim(), f.get('password')); start(); }
      catch (err) { toast(friendlyError(err), true); btn.disabled = false; btn.textContent = 'Sign in'; }
    };
  }
  function renderSetPassword() {
    app.innerHTML = loginShell(`<form class="card login-card" id="pwForm"><h2>Choose a new password</h2>
      <label>New password (at least 8 letters/numbers)<input type="password" name="p" minlength="8" required autocomplete="new-password"></label>
      <button class="btn big" type="submit">Save password</button></form>`);
    $('#pwForm').onsubmit = async (e) => {
      e.preventDefault();
      try { await DB.setPassword(new FormData(e.target).get('p')); toast('Password saved'); start(); }
      catch (err) { toast(friendlyError(err), true); }
    };
  }
  function renderNoRole() {
    app.innerHTML = `<div class="center-card"><h2>Account not set up yet</h2><p>You are signed in as <b>${esc(S.profile && S.profile.email)}</b>, but your account has not been given access to the farm records. Please contact Laive AI.</p><button class="btn ghost" data-act="logout">Sign out</button></div>`;
  }

  // ---------------------------------------------------------------- main screens
  const ICONS = {
    overview: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/></svg>',
    entries: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1.2"/><circle cx="4" cy="12" r="1.2"/><circle cx="4" cy="18" r="1.2"/></svg>',
  };
  function header() {
    const install = S.installEvt ? '<button class="chip" data-act="install">Install app</button>' : '';
    const sw = isOwner() ? `<button class="chip switch" data-act="switchview" aria-label="Switch to ${ownerView() === 'owner' ? 'record screens' : 'dashboard'}">${ownerView() === 'owner' ? 'Record view' : 'Dashboard'}</button>` : '';
    return `<header class="top">${brand()}<div class="top-r">${install}${sw}<span class="me">${esc(S.profile.full_name || S.profile.email)}</span><button class="chip" data-act="logout">Sign out</button></div></header>
      ${DB.mode === 'demo' ? '<div class="demo-bar">Demo mode: sample data only <button class="link" data-act="demoreset">Reset demo</button></div>' : ''}
      <div class="offline" ${navigator.onLine ? 'hidden' : ''}>No signal. Entries can't be saved until you're back online.</div>`;
  }

  // Owners can switch between the dashboard and the simple record screens. This only changes what is shown;
  // permissions always come from the person's real role in the database.
  const viewKey = () => `gg-view:${S.profile && S.profile.id}`;
  const ownerView = () => { try { return localStorage.getItem(viewKey()) || 'owner'; } catch (e) { return 'owner'; } };
  const isOwner = () => S.profile && S.profile.role === 'owner';
  function render() {
    if (!S.data) return;
    if (isOwner() && ownerView() === 'owner') renderOwner(); else renderWorker();
  }

  function recordGrid() {
    return `<div class="grid">${Object.entries(KINDS).map(([k, v]) => `<button class="tile a-${animalOf(k)}" data-act="new" data-kind="${k}">${art(k, 'tile-art')}<span>${esc(v.btn)}</span></button>`).join('')}</div>`;
  }

  function renderWorker() {
    const recent = allEntries().slice(0, 15);
    const today = allEntries().filter((e) => String(e.row.created_at).slice(0, 10) === new Date().toISOString().slice(0, 10) && e.row.created_by === S.profile.id).length;
    app.innerHTML = `${header()}<main class="wrap">
      <section class="hero"><div><h1 class="hello">Hello ${esc(S.profile.full_name || '')}</h1><p class="muted">${today ? `You've recorded ${today} thing${today > 1 ? 's' : ''} today.` : 'Nothing recorded yet today.'}</p></div></section>
      <div class="stats2">
        <div class="stat a-chickens"><img src="illus/chicken.svg" alt=""><div><span>Chickens alive</span><b>${count(chickensAlive())}</b></div></div>
        <div class="stat a-goats"><img src="illus/goat.svg" alt=""><div><span>Goats now</span><b>${count(goatsNow())}</b></div></div>
      </div>
      <h2 class="sec">What do you want to record?</h2>
      ${recordGrid()}
      <h2 class="sec">Recent entries <small>${isOwner() ? 'As an owner you can change any entry. Tap Dashboard (top) for reports.' : 'You can change your own entries for 24 hours'}</small></h2>
      <div class="card flush">${entryList(recent)}</div>
    </main>`;
  }

  // ---------------- owner
  const TABS = {
    overview: { label: 'Overview', icon: ICONS.overview },
    chickens: { label: 'Chickens', icon: '<img src="illus/chicken.svg" alt="">' },
    goats: { label: 'Goats', icon: '<img src="illus/goat.svg" alt="">' },
    spending: { label: 'Spending', icon: '<img src="illus/receipt.svg" alt="">' },
    entries: { label: 'Entries', icon: ICONS.entries },
  };
  function periodOptions(mode) {
    const dates = [];
    for (const k of Object.values(KINDS)) for (const r of S.data[k.table]) if (r[k.date]) dates.push(r[k.date]);
    const first = dates.sort()[0] || todayStr();
    if (mode === 'week') {
      const out = []; let w = thisWeek(); const firstW = 'W:' + C.mondayOf(first);
      while (w >= firstW && out.length < 104) { out.push(w); w = 'W:' + C.addDays(w.slice(2), -7); }
      return out;
    }
    const out = []; let m = thisMonth();
    while (m >= first.slice(0, 7) && out.length < 120) { out.push(m); m = C.lastMonths(m, 2)[0]; }
    return out;
  }
  const periodMode = () => (!S.month ? 'all' : S.month.startsWith('W:') ? 'week' : 'month');
  function periodBar() {
    const mode = periodMode();
    const seg = [['week', 'Week'], ['month', 'Month'], ['all', 'All time']].map(([m, t]) => `<button class="${mode === m ? 'on' : ''}" data-act="pmode" data-mode="${m}" aria-pressed="${mode === m}">${t}</button>`).join('');
    const opts = mode === 'all' ? '' : `<select class="month" data-act="period" aria-label="Choose ${mode}">${periodOptions(mode).map((x) => `<option value="${x}" ${x === S.month ? 'selected' : ''}>${mode === 'week' ? fmtWeek(x) : fmtMonth(x)}</option>`).join('')}</select>`;
    return `<div class="period"><div class="seg" role="group" aria-label="Period">${seg}</div>${opts}</div>`;
  }
  function pageHead(title) {
    return `<div class="page-head"><div><p class="eyebrow">${esc(fmtPeriod(S.month))}</p><h1 class="h1">${title}</h1></div>${periodBar()}</div>`;
  }
  function renderOwner() {
    const body = { overview: ownerOverview, chickens: ownerChickens, goats: ownerGoats, spending: ownerSpending, entries: ownerEntries }[S.tab]();
    const nav = (cls) => `<nav class="${cls}" aria-label="Sections">${Object.entries(TABS).map(([k, v]) => `<button class="${S.tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ''}><span class="ni">${v.icon}</span><span>${v.label}</span></button>`).join('')}</nav>`;
    app.innerHTML = `${header()}<div class="shell">${nav('side')}<main class="wrap wide">${body}</main></div>${nav('bottom')}
      <button class="fab" data-act="chooser" aria-label="Record something"><span aria-hidden="true">＋</span> Record</button>`;
    bindChartTips();
  }

  const plWord = (v) => (v >= 0 ? '▲ Profit' : '▼ Loss');
  function animalCards(split) {
    const card = (key, x, extra) => `<div class="acard a-${key}"><div class="acard-h">${key === 'general' ? '<img src="illus/receipt.svg" alt="">' : `<img src="illus/${key === 'chickens' ? 'chicken' : 'goat'}.svg" alt="">`}<b>${ANIMAL_LABEL[key]}</b></div>
      ${key === 'general' ? `<div class="arow"><span>Shared costs</span><b>${naira(x.moneyOut)}</b></div><p class="note">Electricity and other costs tagged "Whole farm". Not split between animals.</p>` :
      `<div class="arow"><span>Money in</span><b>${naira(x.moneyIn)}</b></div><div class="arow"><span>Money out</span><b>${naira(x.moneyOut)}</b></div>
       <div class="arow total ${x.profit >= 0 ? 'pos-t' : 'neg-t'}"><span>${plWord(x.profit)}</span><b>${naira(Math.abs(x.profit))}</b></div>${extra || ''}`}</div>`;
    return `<div class="acards">${card('chickens', split.chickens, '<p class="note">Includes chicks, chicken feed and chicken medicine.</p>')}${card('goats', split.goats, '<p class="note">Includes goats bought, goat feed and goat medicine.</p>')}${card('general', split.farm)}</div>
      <div class="farm-total ${split.total >= 0 ? 'good' : 'bad'}"><span>Whole farm, after shared costs</span><b>${plWord(split.total)} ${naira(Math.abs(split.total))}</b></div>`;
  }

  function trendSeries() {
    const mode = periodMode();
    const keys = mode === 'week' ? C.lastWeeks(C.mondayOf(todayStr()), 8) : C.lastMonths(thisMonth(), 6);
    return keys.map((k) => { const sp = C.animalSplit(dataBundle(), k); return { k, c: sp.chickens.profit, g: sp.goats.profit, t: sp.total }; });
  }
  function trendChart(series) {
    const W = Math.min(600, Math.max(320, (document.querySelector('main') || {}).clientWidth - 40 || 560)), H = 240, padL = 6, padR = 6, top = 16, bottom = 30;
    const vals = series.flatMap((s) => [s.c, s.g]);
    const maxAbs = Math.max(1, ...vals.map(Math.abs));
    const hasNeg = vals.some((v) => v < 0), hasPos = vals.some((v) => v > 0);
    const plotH = H - top - bottom;
    const zeroY = hasNeg && hasPos ? top + plotH * (Math.max(...vals) / (Math.max(...vals) - Math.min(...vals))) : hasNeg ? top : top + plotH;
    const scale = (hasNeg && hasPos ? plotH / (Math.max(...vals) - Math.min(...vals)) : plotH / maxAbs);
    const gw = (W - padL - padR) / series.length;
    const bw = Math.min(22, gw * 0.32);
    const bar = (v, x, cls) => {
      if (!v) return '';
      const h = Math.max(2, Math.abs(v) * scale), y = v >= 0 ? zeroY - h : zeroY, r = Math.min(4, bw / 2, h / 2);
      const d = v >= 0 ? `M${x},${zeroY} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${zeroY} Z`
        : `M${x},${zeroY} V${y + h - r} Q${x},${y + h} ${x + r},${y + h} H${x + bw - r} Q${x + bw},${y + h} ${x + bw},${y + h - r} V${zeroY} Z`;
      return `<path d="${d}" class="${cls}"/>`;
    };
    const label = (k) => k.startsWith('W:') ? toDate(k.slice(2)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : toDate(k + '-01').toLocaleDateString('en-GB', { month: 'short' });
    const groups = series.map((s, i) => {
      const cx = padL + i * gw + gw / 2;
      const tip = `${fmtPeriod(s.k)} · Chickens ${plWord(s.c).slice(2)} ${naira(Math.abs(s.c))} · Goats ${plWord(s.g).slice(2)} ${naira(Math.abs(s.g))} · Farm ${plWord(s.t).slice(2)} ${naira(Math.abs(s.t))}`;
      return `<g class="bar" data-tip="${esc(tip)}"><rect x="${padL + i * gw}" y="0" width="${gw}" height="${H - 14}" fill="transparent"/>
        ${bar(s.c, cx - bw - 1, 'b-chicken')}${bar(s.g, cx + 1, 'b-goat')}
        <text x="${cx}" y="${H - 9}" class="axis" text-anchor="middle">${label(s.k)}</text></g>`;
    }).join('');
    return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Profit or loss for chickens and goats by ${periodMode() === 'week' ? 'week' : 'month'}">
      <line x1="${padL}" x2="${W - padR}" y1="${zeroY}" y2="${zeroY}" class="zero"/>${groups}</svg>
      <div class="legend"><span><i class="sw b-chicken"></i>Chickens</span><span><i class="sw b-goat"></i>Goats</span><span class="muted">Bars below the line are losses. Tap a bar for figures.</span></div><div class="tip" hidden></div>
      <table class="sr-only"><tr><th>Period</th><th>Chickens</th><th>Goats</th><th>Farm total</th></tr>${series.map((s) => `<tr><td>${fmtPeriod(s.k)}</td><td>${naira(s.c)}</td><td>${naira(s.g)}</td><td>${naira(s.t)}</td></tr>`).join('')}</table></div>`;
  }

  function ownerOverview() {
    const m = S.month, money = C.moneySummary(dataBundle(), m), split = C.animalSplit(dataBundle(), m);
    const sums = summaries();
    const SPEND_LABELS = { chicks: 'Chicks bought', chicken_feed: 'Chicken feed', goat_feed: 'Goat feed', medicine: 'Medicine', light_bulbs: 'Light bulbs', electricity: 'Electricity', other: 'Other', goats_bought: 'Goats bought' };
    const SPEND_ANIMAL = { chicks: 'chickens', chicken_feed: 'chickens', goat_feed: 'goats', goats_bought: 'goats' };
    const BAGS = { chicken_feed: money.chickenFeedBags, goat_feed: money.goatFeedBags };
    const maxSpend = Math.max(1, ...Object.values(money.spend));
    const pl = money.profit;
    const g = C.goatSummary(S.data.goat_records, m);
    return `${pageHead('At a glance')}
      <div class="kpis">
        <div class="kpi"><span>Money in</span><b>${naira(money.moneyIn)}</b><small>Chickens ${naira(money.chickSales)} · Goats ${naira(money.goatSales)}</small></div>
        <div class="kpi"><span>Money out</span><b>${naira(money.moneyOut)}</b><small>Chicks, feed, goats and other spending</small></div>
        <div class="kpi ${pl >= 0 ? 'good' : 'bad'}"><span>${plWord(pl)}</span><b>${naira(Math.abs(pl))}</b><small>Money in minus money out</small></div>
        <div class="kpi a-chickens"><span>Chickens alive now</span><b>${count(chickensAlive())}</b><small>${sums.filter((s) => s.active).length} active batch(es)</small></div>
        <div class="kpi a-goats"><span>Goats now</span><b>${count(goatsNow())}</b><small>${g.born} kids born · ${g.died} died</small></div>
      </div>
      <section class="card"><h3>Chickens vs goats</h3>${animalCards(split)}</section>
      <div class="two">
        <section class="card"><h3>Profit or loss by ${periodMode() === 'week' ? 'week (last 8)' : 'month (last 6)'}</h3>${trendChart(trendSeries())}</section>
        <section class="card"><h3>Where the money went</h3>
          ${money.moneyOut ? Object.entries(money.spend).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => `
            <div class="hbar"><div class="hbar-l"><span>${SPEND_LABELS[k]}${BAGS[k] ? ` <small>(${count(BAGS[k])} bags)</small>` : ''}</span><b>${naira(v)}</b></div><div class="hbar-t"><i class="${SPEND_ANIMAL[k] ? 'h-' + SPEND_ANIMAL[k] : ''}" style="width:${(v / maxSpend) * 100}%"></i></div></div>`).join('') : '<p class="muted">No spending recorded for this period.</p>'}
        </section>
      </div>
      <section class="card"><h3>Chicken batches</h3>${batchTable(sums)}</section>
      <section class="card flush-b"><h3>Latest entries</h3>${entryList(allEntries().slice(0, 6))}<button class="link" data-act="tab" data-tab="entries">See all entries →</button></section>`;
  }

  function bindChartTips() {
    document.querySelectorAll('.chart').forEach((ch) => {
      const tip = ch.querySelector('.tip');
      ch.querySelectorAll('.bar').forEach((g) => {
        const show = (e) => {
          const r = ch.getBoundingClientRect(), p = e.touches ? e.touches[0] : e;
          tip.textContent = g.dataset.tip; tip.hidden = false;
          tip.style.left = Math.min(r.width - 170, Math.max(0, p.clientX - r.left - 80)) + 'px';
          tip.style.top = Math.max(0, p.clientY - r.top - 48) + 'px';
          ch.querySelectorAll('.bar').forEach((o) => o.classList.toggle('dim', o !== g));
        };
        g.addEventListener('mousemove', show); g.addEventListener('click', show);
        g.addEventListener('mouseleave', () => { tip.hidden = true; ch.querySelectorAll('.bar').forEach((o) => o.classList.remove('dim')); });
      });
    });
  }

  function plCell(v) { return `<span class="${v >= 0 ? 'pos-t' : 'neg-t'}">${v >= 0 ? '▲' : '▼'} ${naira(Math.abs(v))}</span>`; }
  function batchTable(sums) {
    if (!sums.length) return '<p class="muted">No batches yet.</p>';
    const sorted = [...sums].sort((a, b) => (b.active - a.active) || String(b.bought_on).localeCompare(String(a.bought_on)));
    const cards = `<div class="bcards">${sorted.map((s) => `<div class="bcard" data-act="batch" data-id="${s.id}">
      <div class="bc-h"><b>${esc(s.code)}</b>${s.active ? '<span class="badge">Active</span>' : '<span class="badge off">Finished</span>'}</div>
      <small class="muted">Bought ${fmtDate(s.bought_on)}</small>
      <div class="bc-g"><div><span>Bought</span><b>${count(s.bought)}</b></div><div><span>Sold</span><b>${count(s.sold)}</b></div><div><span>Died</span><b>${count(s.died)}</b></div><div><span>Alive</span><b>${count(s.alive)}</b></div></div>
      <div class="bc-m"><span>Chicks cost ${naira(s.cost)} · Sales ${naira(s.salesMoney)}</span>${plCell(s.profit)}</div></div>`).join('')}</div>`;
    return cards + `<div class="tscroll"><table class="tbl"><thead><tr><th>Batch</th><th>Bought</th><th>Sold</th><th>Died</th><th>Alive</th><th>Paid for chicks</th><th>Sales</th><th>Profit / loss*</th></tr></thead><tbody>
      ${sorted.map((s) => `<tr data-act="batch" data-id="${s.id}"><td><b>${esc(s.code)}</b><br><small class="muted">${fmtDate(s.bought_on)} · ${s.active ? '<span class="badge">Active</span>' : '<span class="badge off">Finished</span>'}</small></td>
        <td>${count(s.bought)}</td><td>${count(s.sold)}</td><td>${count(s.died)}${s.died ? ` <small class="muted">(${(s.deathRate * 100).toFixed(1)}%)</small>` : ''}</td><td><b>${count(s.alive)}</b></td>
        <td>${naira(s.cost)}</td><td>${naira(s.salesMoney)}</td><td>${plCell(s.profit)}</td></tr>`).join('')}
      </tbody></table></div><p class="note">* Batch profit/loss = chicken sales minus what the chicks cost. Feed and other spending are counted in the monthly totals above. Tap a batch for details.</p>`;
  }

  function ownerChickens() {
    const sums = summaries(), m = S.month;
    const money = C.moneySummary(dataBundle(), m), split = C.animalSplit(dataBundle(), m).chickens;
    const chickMisc = S.data.misc_expenses.filter((x) => x.for_animal === 'chickens' && C.inMonth(x.spent_on, m)).reduce((a, x) => a + n(x.amount), 0);
    const died = S.data.chicken_deaths.filter((x) => C.inMonth(x.died_on, m)).reduce((a, x) => a + n(x.qty), 0);
    const sold = S.data.chicken_sales.filter((x) => C.inMonth(x.sold_on, m)).reduce((a, x) => a + n(x.qty), 0);
    return `${pageHead('Chickens')}
      <div class="kpis">
        <div class="kpi a-chickens"><span>Chickens alive now</span><b>${count(chickensAlive())}</b></div>
        <div class="kpi"><span>Sold</span><b>${count(sold)}</b><small>${naira(money.chickSales)}</small></div>
        <div class="kpi"><span>Died</span><b>${count(died)}</b></div>
        <div class="kpi"><span>Chicken feed bought</span><b>${count(money.chickenFeedBags)} bags</b><small>${naira(money.spend.chicken_feed)}</small></div>
        <div class="kpi"><span>Medicine and other</span><b>${naira(chickMisc)}</b></div>
        <div class="kpi ${split.profit >= 0 ? 'good' : 'bad'}"><span>${plWord(split.profit)} on chickens</span><b>${naira(Math.abs(split.profit))}</b><small>Sales minus chicks, chicken feed and medicine</small></div>
      </div>
      <section class="card"><h3>All batches</h3>${batchTable(sums)}</section>`;
  }

  function ownerGoats() {
    const m = S.month, g = C.goatSummary(S.data.goat_records, m), split = C.animalSplit(dataBundle(), m).goats, money = C.moneySummary(dataBundle(), m);
    const goatMisc = S.data.misc_expenses.filter((x) => x.for_animal === 'goats' && C.inMonth(x.spent_on, m)).reduce((a, x) => a + n(x.amount), 0);
    const list = allEntries().filter((e) => e.kind === 'goat' && C.inMonth(e.date, m));
    return `${pageHead('Goats')}
      <div class="kpis">
        <div class="kpi a-goats"><span>Goats now</span><b>${count(g.now)}</b></div>
        <div class="kpi"><span>Gave birth</span><b>${count(g.mothers)}</b><small>${count(g.born)} kids born</small></div>
        <div class="kpi"><span>Died</span><b>${count(g.died)}</b></div>
        <div class="kpi"><span>Bought</span><b>${count(g.bought)}</b><small>${naira(g.boughtMoney)}</small></div>
        <div class="kpi"><span>Sold</span><b>${count(g.sold)}</b><small>${naira(g.soldMoney)}</small></div>
        <div class="kpi"><span>Goat feed bought</span><b>${count(money.goatFeedBags)} bags</b><small>${naira(money.spend.goat_feed)}</small></div>
        <div class="kpi"><span>Medicine and other</span><b>${naira(goatMisc)}</b></div>
        <div class="kpi ${split.profit >= 0 ? 'good' : 'bad'}"><span>${plWord(split.profit)} on goats</span><b>${naira(Math.abs(split.profit))}</b><small>Sales minus goats bought, goat feed and medicine</small></div>
      </div>
      <section class="card flush-b"><h3>Goat records</h3>${entryList(list)}</section>`;
  }

  function ownerSpending() {
    const m = S.month, money = C.moneySummary(dataBundle(), m), split = C.animalSplit(dataBundle(), m);
    const list = allEntries().filter((e) => e.dir === 'out' && C.inMonth(e.date, m)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const withReceipt = list.filter((e) => e.row.receipt_path).length;
    return `${pageHead('Spending')}
      <div class="kpis">
        <div class="kpi"><span>Total spent</span><b>${naira(money.moneyOut)}</b></div>
        <div class="kpi a-chickens"><span>On chickens</span><b>${naira(split.chickens.moneyOut)}</b><small>Chicks ${naira(money.spend.chicks)} · Feed ${naira(money.spend.chicken_feed)}</small></div>
        <div class="kpi a-goats"><span>On goats</span><b>${naira(split.goats.moneyOut)}</b><small>Goats ${naira(money.spend.goats_bought)} · Feed ${naira(money.spend.goat_feed)}</small></div>
        <div class="kpi"><span>Whole farm</span><b>${naira(split.farm.moneyOut)}</b><small>Electricity and shared costs</small></div>
        <div class="kpi"><span>Receipts attached</span><b>${withReceipt} of ${list.length}</b></div>
      </div>
      <section class="card flush-b"><h3>Every payment</h3>${entryList(list, true)}</section>`;
  }

  function ownerEntries() {
    const f = S.entryFilter;
    let list = allEntries();
    if (f.who) list = list.filter((e) => e.row.created_by === f.who);
    if (f.kind) list = list.filter((e) => e.kind === f.kind);
    return `<div class="page-head"><div><p class="eyebrow">Everything recorded</p><h1 class="h1">All entries</h1></div></div>
      <div class="filters">
        <select data-act="fwho" aria-label="Recorded by"><option value="">Everyone</option>${Object.values(S.people).map((p) => `<option value="${p.id}" ${f.who === p.id ? 'selected' : ''}>${esc(p.full_name || p.email)}</option>`).join('')}</select>
        <select data-act="fkind" aria-label="Type"><option value="">All types</option>${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${f.kind === k ? 'selected' : ''}>${v.btn}</option>`).join('')}</select>
      </div>
      <section class="card flush">${entryList(list.slice(0, 300))}</section>
      <section class="card"><h3>Change history</h3><div id="clog"><p class="muted">Loading…</p></div></section>`;
  }
  async function loadChangeLog() {
    const el = $('#clog'); if (!el) return;
    const log = await DB.changeLog();
    if (!log.length) { el.innerHTML = '<p class="muted">No entries have been changed or deleted.</p>'; return; }
    el.innerHTML = `<ul class="clog">${log.map((l) => {
      const kind = KIND_BY_TABLE[l.table_name], k = KINDS[kind];
      let what = k ? k.label : l.table_name;
      try { if (k && l.old_data) what = k.describe(l.old_data).title; } catch (e) {}
      let detail = '';
      if (l.action === 'edit' && l.old_data && l.new_data) {
        const changed = Object.keys(l.new_data).filter((x) => !['updated_at', 'created_at'].includes(x) && JSON.stringify(l.old_data[x] ?? null) !== JSON.stringify(l.new_data[x] ?? null) && String(l.old_data[x] ?? '') !== String(l.new_data[x] ?? ''));
        detail = changed.map((x) => `${x.replace(/_/g, ' ')}: ${esc(l.old_data[x] ?? '—')} → ${esc(l.new_data[x] ?? '—')}`).filter((s) => !/receipt path/.test(s)).join('; ');
      }
      return `<li><b>${esc(who(l.changed_by))}</b> ${l.action === 'edit' ? 'changed' : 'deleted'} <b>${esc(what)}</b> <small class="muted">· ${fmtWhen(l.changed_at)}</small>${detail ? `<br><small>${detail}</small>` : ''}</li>`;
    }).join('')}</ul>`;
  }

  function entryList(list) {
    if (!list.length) return '<p class="muted empty">Nothing recorded yet.</p>';
    return `<ul class="entries">${list.map((e) => { const an = animalOf(e.kind, e.row); return `
      <li data-act="open" data-table="${e.k.table}" data-id="${e.row.id}" tabindex="0">
        <span class="eico a-${an}">${art(e.kind)}</span>
        <div class="emain"><b>${esc(e.title)}</b><small>${esc(e.detail)}</small><small class="muted"><span class="atag a-${an}">${ANIMAL_LABEL[an]}</span> ${fmtDate(e.date)} · by ${esc(who(e.row.created_by))}${e.row.receipt_path ? ' · receipt' : ''}${e.row.updated_at ? ' · edited' : ''}</small></div>
        ${e.amount ? `<span class="eamt ${e.dir}">${e.dir === 'in' ? '+' : '−'}${naira(e.amount)}</span>` : ''}
      </li>`; }).join('')}</ul>`;
  }

  // ---------------------------------------------------------------- sheets (pop-ups)
  function openSheet(html, cls = '') {
    closeSheet();
    const s = document.createElement('div');
    s.className = 'sheet-bg'; s.innerHTML = `<div class="sheet ${cls}" role="dialog" aria-modal="true">${html}</div>`;
    s.addEventListener('click', (e) => { if (e.target === s) closeSheet(); });
    document.body.appendChild(s); document.body.classList.add('noscroll');
    return s;
  }
  function closeSheet() { document.querySelectorAll('.sheet-bg:not(.ask)').forEach((x) => x.remove()); document.body.classList.remove('noscroll'); S.form = null; }

  function openChooser() {
    openSheet(`<div class="sheet-h"><h2>Record something</h2><button class="x" data-act="close">✕</button></div>${recordGrid()}`);
  }

  async function openEntry(table, id) {
    const kind = KIND_BY_TABLE[table], k = KINDS[kind], r = S.data[table].find((x) => x.id === id);
    if (!r) return;
    const d = k.describe(r);
    const rows = k.fields.filter((f) => !f.key.startsWith('_') && f.type !== 'photo' && (!f.showIf || f.showIf(r)) && r[f.key] !== null && r[f.key] !== '' && r[f.key] !== undefined).map((f) => {
      let v = r[f.key];
      if (f.type === 'date') v = fmtDate(v); else if (f.type === 'money') v = naira(v); else if (f.type === 'int') v = count(v);
      else if (f.type === 'batch') v = batchName(v); else if (f.options) v = f.options[v] || v;
      return `<tr><th>${esc(typeof f.label === 'function' ? f.label(r) : f.label)}</th><td>${esc(v)}</td></tr>`;
    }).join('');
    const editable = canChange(r);
    const s = openSheet(`<div class="sheet-h"><h2>${art(kind, 'h-art')} ${esc(d.title)}</h2><button class="x" data-act="close">✕</button></div>
      ${d.amount ? `<p class="big-amt ${d.dir}">${d.dir === 'in' ? 'Received' : 'Paid'} ${naira(d.amount)}</p>` : ''}
      <table class="kv">${rows}<tr><th>Recorded by</th><td>${esc(who(r.created_by))}, ${fmtWhen(r.created_at)}</td></tr>${r.updated_at ? `<tr><th>Last changed</th><td>${fmtWhen(r.updated_at)}</td></tr>` : ''}</table>
      ${r.receipt_path ? '<div class="receipt-view"><p class="muted">Loading receipt…</p></div>' : '<p class="muted">No receipt photo.</p>'}
      ${kind === 'batch' ? `<button class="btn ghost" data-act="batch" data-id="${r.id}">See this batch's sales &amp; deaths</button>` : ''}
      <div class="sheet-actions">${editable ? `<button class="btn" data-act="edit" data-table="${table}" data-id="${id}">Change</button><button class="btn danger" data-act="del" data-table="${table}" data-id="${id}">Delete</button>` : `<p class="muted small">${S.profile.role === 'owner' ? '' : 'More than 24 hours old — only Aminu can change it now.'}</p>`}</div>`);
    if (r.receipt_path) {
      const url = await DB.receiptUrl(r.receipt_path);
      const box = s.querySelector('.receipt-view');
      if (box) box.innerHTML = url ? `<a href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="Receipt photo"></a><small class="muted">Tap the photo to open full size</small>` : '<p class="muted">Receipt could not be loaded.</p>';
    }
  }

  function openBatch(id) {
    const b = S.data.chicken_batches.find((x) => x.id === id); if (!b) return;
    const s = C.batchSummary(b, S.data.chicken_sales, S.data.chicken_deaths);
    const ents = allEntries().filter((e) => (e.kind === 'sale' || e.kind === 'death') && e.row.batch_id === id);
    openSheet(`<div class="sheet-h"><h2><img class="h-art" src="illus/chicken.svg" alt=""> Batch ${esc(b.batch_code)}</h2><button class="x" data-act="close">✕</button></div>
      <div class="kpis small">
        <div class="kpi"><span>Bought</span><b>${count(s.bought)}</b><small>${fmtDate(b.bought_on)} · ${naira(s.price_each)} each</small></div>
        <div class="kpi"><span>Sold</span><b>${count(s.sold)}</b><small>avg ${naira(s.avgSalePrice)} each</small></div>
        <div class="kpi"><span>Died</span><b>${count(s.died)}</b><small>${(s.deathRate * 100).toFixed(1)}% of batch</small></div>
        <div class="kpi"><span>Alive</span><b>${count(s.alive)}</b></div>
        <div class="kpi"><span>Paid for chicks</span><b>${naira(s.cost)}</b></div>
        <div class="kpi"><span>Sales so far</span><b>${naira(s.salesMoney)}</b></div>
        <div class="kpi ${s.profit >= 0 ? 'good' : 'bad'}"><span>${plWord(s.profit)} (sales − chicks)</span><b>${naira(Math.abs(s.profit))}</b></div>
      </div>
      <h3>Sales and deaths</h3>${entryList(ents)}`, 'wide');
  }

  // ---------------- forms
  // Remembered prices: the last price Bashir used for each kind of entry
  const memKey = (kind, field, v) => `gg-last:${kind}:${kind === 'goat' ? (v.record_type || '') + ':' : kind === 'feed' ? (v.feed_type || '') + ':' : ''}${field}`;
  const memGet = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const memSet = (k, val) => { try { localStorage.setItem(k, String(val)); } catch (e) {} };
  function fillRemembered(kind, v, F) {
    KINDS[kind].fields.filter((f) => f.type === 'money' && (!f.showIf || f.showIf(v))).forEach((f) => {
      if (v[f.key] === '' || v[f.key] === null || v[f.key] === undefined) {
        const last = memGet(memKey(kind, f.key, v));
        if (last) { v[f.key] = last; F.remembered[f.key] = true; }
      }
    });
  }

  function openForm(kind, row, keep) {
    const k = KINDS[kind];
    const values = {};
    k.fields.forEach((f) => { if (!f.key.startsWith('_')) values[f.key] = row ? row[f.key] ?? '' : ''; });
    if (!row) {
      k.fields.filter((f) => f.type === 'date').forEach((f) => (values[f.key] = todayStr()));
      if (kind === 'misc') values.for_animal = 'chickens';
      const active = summaries().filter((s) => s.active);
      if ((kind === 'sale' || kind === 'death') && active.length === 1) values.batch_id = active[0].id;
      if (keep) Object.assign(values, keep);
    }
    openSheet(`<div class="sheet-h"><h2>${art(kind, 'h-art')} ${row ? 'Change: ' : ''}${esc(k.label)}</h2><button class="x" data-act="close" aria-label="Close">✕</button></div><form id="entryForm" novalidate></form>`);
    S.form = { kind, row, values, file: null, preview: null, removePhoto: false, remembered: {} };
    if (!row) fillRemembered(kind, values, S.form);
    drawForm();
  }

  function fieldHtml(f, v) {
    const label = typeof f.label === 'function' ? f.label(v) : f.label;
    const val = v[f.key] ?? '';
    switch (f.type) {
      case 'info': return `<p class="info" data-live="${f.key}">${f.text(v)}</p>`;
      case 'total': return `<p class="total" data-live="${f.key}">${f.text}: <b>${naira(f.calc(v))}</b></p>`;
      case 'date': {
        const y = C.addDays(todayStr(), -1);
        return `<div class="field"><span class="lbl">${esc(label)}</span><div class="quick">
          <button type="button" class="qchip ${val === todayStr() ? 'on' : ''}" data-date="${todayStr()}" data-for="${f.key}">Today</button>
          <button type="button" class="qchip ${val === y ? 'on' : ''}" data-date="${y}" data-for="${f.key}">Yesterday</button>
          <input type="date" name="${f.key}" value="${esc(val)}" max="${todayStr()}" aria-label="${esc(label)}"></div></div>`;
      }
      case 'int': return `<div class="field"><label class="lbl" for="f-${f.key}">${esc(label)}</label><div class="stepper">
          <button type="button" data-step="-1" data-for="${f.key}" aria-label="One less">−</button>
          <input id="f-${f.key}" type="number" name="${f.key}" value="${esc(val)}" inputmode="numeric" min="1" step="1" placeholder="0">
          <button type="button" data-step="1" data-for="${f.key}" aria-label="One more">+</button></div></div>`;
      case 'money': return `<label>${esc(label)}<input type="text" name="${f.key}" value="${val === '' || val === null ? '' : Number(val).toLocaleString('en-NG')}" inputmode="decimal" placeholder="₦0" data-money>${S.form.remembered[f.key] ? '<small class="hint">Last price used. Change it if the price is different.</small>' : ''}</label>`;
      case 'text': return `<label>${esc(label)}<input type="text" name="${f.key}" value="${esc(val)}" ${f.list ? `list="dl-${f.key}"` : ''}>${f.list ? `<datalist id="dl-${f.key}">${f.list.map((o) => `<option value="${esc(o)}">`).join('')}</datalist>` : ''}</label>`;
      case 'textarea': return `<label>${esc(label)}<textarea name="${f.key}" rows="2">${esc(val)}</textarea></label>`;
      case 'select': return `<label>${esc(label)}<select name="${f.key}"><option value="">Choose…</option>${Object.entries(f.options).map(([k, t]) => `<option value="${esc(k)}" ${val === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
      case 'choice': return `<fieldset><legend>${esc(label)}</legend><div class="choices">${Object.entries(f.options).map(([k, t]) => `<label class="choice ${val === k ? 'on' : ''}"><input type="radio" name="${f.key}" value="${esc(k)}" ${val === k ? 'checked' : ''}>${esc(t)}</label>`).join('')}</div></fieldset>`;
      case 'batch': {
        const editingId = S.form.row && S.form.row.batch_id;
        const opts = summaries().filter((s) => s.active || s.id === editingId).sort((a, b) => String(b.bought_on).localeCompare(String(a.bought_on)));
        if (!opts.length) return `<p class="warn">No active chicken batches. Record “Bought chicks” first.</p>`;
        return `<label>${esc(label)}<select name="${f.key}"><option value="">Choose batch…</option>${opts.map((s) => `<option value="${s.id}" ${val === s.id ? 'selected' : ''}>${esc(s.code)} · ${count(s.alive)} alive</option>`).join('')}</select></label>`;
      }
      case 'photo': {
        const src = S.form.preview || (!S.form.removePhoto && val ? 'pending' : '');
        return `<div class="photo-f"><span class="lbl">${esc(label)}</span>
          <div class="photo-prev">${src ? `<img alt="Receipt" ${src !== 'pending' ? `src="${esc(src)}"` : ''} data-path="${esc(val)}"><button type="button" class="link" data-act="rmphoto">Remove photo</button>` : ''}</div>
          <div class="photo-btns"><label class="btn ghost">Take photo<input type="file" accept="image/*" capture="environment" data-photo hidden></label>
          <label class="btn ghost">From gallery<input type="file" accept="image/*" data-photo hidden></label></div></div>`;
      }
    }
    return '';
  }

  function updateLive(form, k, v) {
    k.fields.forEach((f) => {
      const el = form.querySelector(`[data-live="${f.key}"]`);
      if (!el) return;
      if (f.type === 'info') el.innerHTML = f.text(v);
      if (f.type === 'total') el.innerHTML = `${f.text}: <b>${naira(f.calc(v))}</b>`;
    });
  }

  function drawForm() {
    const F = S.form, k = KINDS[F.kind], v = F.values, form = $('#entryForm');
    if (!form) return;
    form.innerHTML = k.fields.filter((f) => !f.showIf || f.showIf(v)).map((f) => fieldHtml(f, v)).join('') +
      `<div class="form-err" hidden></div><div class="form-actions"><button class="btn big" type="submit">${F.row ? 'Save changes' : 'Save'}</button>
      ${F.row ? '' : '<button class="btn big ghost" type="submit" data-again="1">Save &amp; record another</button>'}</div>`;
    const img = form.querySelector('.photo-prev img[data-path]');
    if (img && !img.getAttribute('src') && img.dataset.path) DB.receiptUrl(img.dataset.path).then((u) => { if (u) img.src = u; });
    form.onclick = (e) => {
      const st = e.target.closest('[data-step]');
      if (st) {
        const input = form.querySelector(`[name="${st.dataset.for}"]`);
        const next = Math.max(1, n(input.value) + Number(st.dataset.step));
        input.value = next; v[st.dataset.for] = String(next); updateLive(form, k, v); return;
      }
      const qd = e.target.closest('[data-date]');
      if (qd) {
        v[qd.dataset.for] = qd.dataset.date;
        form.querySelector(`[name="${qd.dataset.for}"]`).value = qd.dataset.date;
        form.querySelectorAll(`[data-for="${qd.dataset.for}"].qchip`).forEach((c) => c.classList.toggle('on', c === qd));
        updateLive(form, k, v);
      }
    };
    form.oninput = form.onchange = (e) => {
      const t = e.target;
      if (t.dataset.photo !== undefined && t.files && t.files[0]) {
        F.file = t.files[0]; F.removePhoto = false;
        F.preview = URL.createObjectURL(F.file); drawForm(); return;
      }
      if (!t.name) return;
      let val = t.value;
      if (t.dataset.money !== undefined) {
        const raw = val.replace(/[^\d.]/g, '');
        if (e.type === 'change' && raw) t.value = Number(raw).toLocaleString('en-NG');
        val = raw; delete F.remembered[t.name];
      }
      v[t.name] = val;
      if (t.type === 'date') form.querySelectorAll(`[data-for="${t.name}"].qchip`).forEach((c) => c.classList.toggle('on', c.dataset.date === val));
      if (t.type === 'radio') {
        if (F.kind === 'goat' && !F.row) { v.price_each = ''; F.remembered = {}; fillRemembered('goat', v, F); }
        if (F.kind === 'feed' && !F.row && t.name === 'feed_type') { v.price_per_bag = ''; F.remembered = {}; fillRemembered('feed', v, F); }
        return drawForm();
      }
      updateLive(form, k, v);
    };
    form.onsubmit = submitForm;
  }

  async function submitForm(e) {
    e.preventDefault();
    const again = !!(e.submitter && e.submitter.dataset.again);
    const F = S.form, k = KINDS[F.kind], v = { ...F.values }, form = e.target;
    const errBox = form.querySelector('.form-err');
    const fail = (msg) => { errBox.textContent = msg; errBox.hidden = false; errBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    if (!navigator.onLine && DB.mode === 'live') return fail('No signal. Wait until you are online, then press Save again.');
    const shown = k.fields.filter((f) => !f.showIf || f.showIf(v));
    for (const f of shown) {
      if (f.key.startsWith('_') || f.type === 'photo') continue;
      const required = f.req || (f.reqIf && f.reqIf(v));
      const label = typeof f.label === 'function' ? f.label(v) : f.label;
      if (required && (v[f.key] === '' || v[f.key] === null || v[f.key] === undefined)) return fail(`Please fill in: ${label.replace(/\?$/, '')}`);
      if (f.type === 'int' && v[f.key] !== '') {
        if (!Number.isInteger(Number(v[f.key])) || Number(v[f.key]) <= 0) return fail(`${label.replace(/\?$/, '')} must be a whole number above 0.`);
        v[f.key] = Number(v[f.key]);
      }
      if (f.type === 'money' && v[f.key] !== '') { if (isNaN(Number(v[f.key]))) return fail(`${label} is not a valid amount.`); v[f.key] = Number(v[f.key]); }
      if (f.type === 'date' && v[f.key] > todayStr()) return fail('The date cannot be in the future.');
    }
    const problem = k.validate && k.validate(v, F.row);
    if (problem) return fail(problem);
    if (k.before) k.before(v);
    Object.keys(v).forEach((key) => { if (v[key] === '') v[key] = null; });
    const btns = form.querySelectorAll('[type=submit]'); btns.forEach((b) => (b.disabled = true));
    const btn = e.submitter || btns[0]; const oldText = btn.textContent; btn.textContent = 'Saving…';
    try {
      if (F.file) { btn.textContent = 'Uploading photo…'; v.receipt_path = await DB.uploadReceipt(F.file); }
      else if (F.removePhoto) v.receipt_path = null;
      if (F.row) await DB.update(k.table, F.row.id, v); else await DB.insert(k.table, v);
      // remember prices for next time
      k.fields.filter((f) => f.type === 'money' && v[f.key] !== null && v[f.key] !== undefined).forEach((f) => memSet(memKey(F.kind, f.key, v), v[f.key]));
      const kind = F.kind;
      const keepKeys = ['bought_on', 'sold_on', 'died_on', 'spent_on', 'record_on', 'batch_id', 'category', 'for_animal', 'record_type', 'feed_type', 'buyer', 'supplier', 'reason'];
      const keep = {}; keepKeys.forEach((x) => { if (v[x] !== null && v[x] !== undefined && x in F.values) keep[x] = v[x]; });
      closeSheet();
      await reload();
      if (again && !F.row) { openForm(kind, null, keep); toast('Saved ✓ Record the next one.'); }
      else toast(F.row ? 'Changes saved ✓' : 'Saved ✓');
    } catch (err) {
      btns.forEach((b) => (b.disabled = false)); btn.textContent = oldText;
      fail(friendlyError(err));
    }
  }

  async function deleteEntry(table, id) {
    const k = KINDS[KIND_BY_TABLE[table]], r = S.data[table].find((x) => x.id === id);
    if (table === 'chicken_batches' && (S.data.chicken_sales.some((x) => x.batch_id === id) || S.data.chicken_deaths.some((x) => x.batch_id === id)))
      return toast('This batch has sales or deaths recorded. Delete those first.', true);
    if (!(await ask(`Delete “${k.describe(r).title}”? A copy is kept in the change history.`, 'Delete'))) return;
    try { await DB.remove(table, id); closeSheet(); toast('Deleted'); await reload(); } catch (e) { toast(friendlyError(e), true); }
  }

  // ---------------------------------------------------------------- one click handler for everything
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const a = t.dataset.act;
    if (t.tagName === 'SELECT') return;
    switch (a) {
      case 'demo': await DB.signIn(t.dataset.who); break;
      case 'demoreset': if (await ask('Reset the demo back to the sample data?', 'Reset')) DB.reset(); break;
      case 'logout': await DB.signOut(); S.data = null; break;
      case 'retry': start(); break;
      case 'togglepw': { const i = t.parentElement.querySelector('input'); i.type = i.type === 'password' ? 'text' : 'password'; t.textContent = i.type === 'password' ? 'Show' : 'Hide'; break; }
      case 'forgot': {
        const email = ($('#loginForm input[name=email]').value || '').trim();
        if (!email) return toast('Type your email first, then tap “Forgot password?”', true);
        try { await DB.resetPassword(email); toast('Check your email for a link to set a new password.'); } catch (err) { toast(friendlyError(err), true); }
        break;
      }
      case 'install': if (S.installEvt) { S.installEvt.prompt(); S.installEvt = null; render(); } break;
      case 'tab': closeSheet(); S.tab = t.dataset.tab; render(); window.scrollTo(0, 0); if (S.tab === 'entries') loadChangeLog(); break;
      case 'chooser': openChooser(); break;
      case 'switchview': {
        try { localStorage.setItem(viewKey(), ownerView() === 'owner' ? 'worker' : 'owner'); } catch (err) {}
        closeSheet(); render(); window.scrollTo(0, 0);
        toast(ownerView() === 'owner' ? 'Dashboard' : 'Record view: the same screens Bashir uses'); break;
      }
      case 'pmode': {
        const mode = t.dataset.mode;
        S.month = mode === 'all' ? '' : mode === 'week' ? thisWeek() : thisMonth();
        render(); if (S.tab === 'entries') loadChangeLog(); break;
      }
      case 'new': closeSheet(); openForm(t.dataset.kind); break;
      case 'open': openEntry(t.dataset.table, t.dataset.id); break;
      case 'batch': openBatch(t.dataset.id); break;
      case 'close': closeSheet(); break;
      case 'edit': { const table = t.dataset.table, r = S.data[table].find((x) => x.id === t.dataset.id); closeSheet(); openForm(KIND_BY_TABLE[table], r); break; }
      case 'del': deleteEntry(t.dataset.table, t.dataset.id); break;
      case 'rmphoto': S.form.file = null; S.form.preview = null; S.form.removePhoto = true; drawForm(); break;
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target; if (!t.dataset || !t.dataset.act) return;
    if (t.dataset.act === 'period') { S.month = t.value; render(); }
    if (t.dataset.act === 'fwho') { S.entryFilter.who = t.value; render(); loadChangeLog(); }
    if (t.dataset.act === 'fkind') { S.entryFilter.kind = t.value; render(); loadChangeLog(); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet();
    if (e.key === 'Enter' && e.target.matches && e.target.matches('li[data-act="open"]')) e.target.click();
  });
  window.addEventListener('online', () => document.querySelectorAll('.offline').forEach((x) => (x.hidden = true)));
  window.addEventListener('offline', () => document.querySelectorAll('.offline').forEach((x) => (x.hidden = false)));
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvt = e; if (S.data) render(); });

  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  boot();
})();
