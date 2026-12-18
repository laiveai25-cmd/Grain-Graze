// Start-up: decide which screen to show, keep records fresh, send offline entries when signal returns.
window.__ggStarted = true; // index.html shows "The app could not start" if this never runs
import { S, setHooks, render } from './state.js';
import { repo, backend } from './data/repo.js';
import { makeFarm } from './core/farm.js';
import { hasAccess } from './core/rules.js';
import { esc, friendlyError } from './core/format.js';
import { app, $, toast, ask, closeSheet } from './ui/dom.js';
import { startActions, on } from './ui/actions.js';
import { loadingScreen, showDashboard, ownerView, syncBar } from './ui/parts.js';
import { renderLogin, renderSetPassword, renderNoAccess, setAfterSignIn } from './views/login.js';
import { renderWorker } from './views/worker.js';
import { renderOwner } from './views/owner.js';
import './ui/form.js';
import './ui/sheets.js';

function draw() {
  if (!S.loaded || !hasAccess(S.profile)) return;
  if (showDashboard()) renderOwner(); else renderWorker();
}

async function load() {
  const { profile, people, data, fromCache } = await repo.load();
  S.profile = profile;
  S.people = Object.fromEntries(people.map((p) => [p.id, p]));
  S.farm = makeFarm(data);
  S.fromCache = fromCache;
  S.loaded = true;
}

async function reload() {
  try { await load(); } catch (e) { toast(friendlyError(e), true); }
  draw();
}

async function start() {
  app().innerHTML = loadingScreen('Loading farm records…');
  try {
    await load();
    if (!hasAccess(S.profile)) return renderNoAccess(S.profile);
    draw();
    repo.flush().then((sent) => { if (sent) { toast(`${sent} waiting entr${sent === 1 ? 'y' : 'ies'} sent ✓`); reload(); } });
  } catch (e) {
    const raw = String((e && e.message) || e || '');
    const setup = /permission denied|row-level security|relation .* does not exist|function .* does not exist/i.test(raw);
    app().innerHTML = `<div class="center-card"><h2>Could not load records</h2>
      <p>${setup ? 'The farm database is not fully set up yet. Please contact Laive AI.' : esc(friendlyError(e))}</p>
      ${raw ? `<p class="note">Details for Laive AI: ${esc(raw)}</p>` : ''}
      <button class="btn" data-act="retry">Try again</button> <button class="btn ghost" data-act="logout">Sign out</button></div>`;
  }
}

function signedOut() {
  S.profile = null; S.loaded = false; S.farm = makeFarm(null); S.tab = 'overview';
  closeSheet(); renderLogin();
}

async function boot() {
  setHooks({ render: draw, reload });
  setAfterSignIn(start);
  startActions();
  backend.onAuth((evt) => {
    if (evt === 'PASSWORD_RECOVERY') return renderSetPassword();
    if (evt === 'SIGNED_OUT') return signedOut();
    if (evt === 'SIGNED_IN') return start();
  });
  const sess = await backend.session();
  if (sess === 'recovery') return; // the auth listener shows the new-password screen
  if (sess) start(); else renderLogin();
}

// ---- send offline entries when the signal comes back, and keep the banner current
const sendWaiting = async () => { const sent = await repo.flush(); if (sent) { toast(`${sent} waiting entr${sent === 1 ? 'y' : 'ies'} sent ✓`); reload(); } };
repo.onStatus(() => { const bar = $('#syncbar'); if (bar) bar.innerHTML = syncBar(); });
window.addEventListener('online', () => { const bar = $('#syncbar'); if (bar) bar.innerHTML = syncBar(); sendWaiting(); });
window.addEventListener('offline', () => { const bar = $('#syncbar'); if (bar) bar.innerHTML = syncBar(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.loaded) sendWaiting(); });
setInterval(() => { if (S.loaded && repo.status().pending && navigator.onLine) sendWaiting(); }, 60000);

// ---- app-wide actions
on('retry', start);
on('sendnow', sendWaiting);
on('demoreset', async () => { if (await ask('Reset the demo back to the sample data?', 'Reset')) backend.reset(); });
on('install', () => { if (S.installEvt) { S.installEvt.prompt(); S.installEvt = null; render(); } });
on('switchview', () => {
  try { localStorage.setItem(`gg-view:${S.profile.id}`, ownerView() === 'owner' ? 'worker' : 'owner'); } catch (e) { /* storage blocked */ }
  closeSheet(); render(); window.scrollTo(0, 0);
  toast(ownerView() === 'owner' ? 'Dashboard' : 'Record view: the same screens Bashir uses');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheet();
  if (e.key === 'Enter' && e.target.matches && e.target.matches('li[data-act]')) e.target.click();
});
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvt = e; if (S.loaded) render(); });
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

boot();
