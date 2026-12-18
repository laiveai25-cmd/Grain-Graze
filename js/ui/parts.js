// Small pieces of HTML used on many screens: header, status banner, entry list, badges.
import { S } from '../state.js';
import { repo } from '../data/repo.js';
import { KINDS, ANIMAL_LABEL, animalOf } from '../core/kinds.js';
import { isOwner } from '../core/rules.js';
import { esc, naira, count, fmtDate, fmtWhen, plArrow } from '../core/format.js';

export const TAGLINE = 'Healthy birds. Happy goats. Honest prices.';
export const LOGO_ALT = 'Grain-Graze Agricultural &amp; Consultancy LTD';
export const ILLUS = (name, cls = '') => `<img${cls ? ` class="${cls}"` : ''} src="illus/${name}.svg" alt="">`;
export const art = (kind, cls = 'art') => ILLUS(KINDS[kind].art, cls);
export const who = (id) => (S.people[id] && (S.people[id].full_name || S.people[id].email)) || 'Someone';
export const ownerView = () => { try { return localStorage.getItem(`gg-view:${S.profile && S.profile.id}`) || 'owner'; } catch (e) { return 'owner'; } };
export const showDashboard = () => isOwner(S.profile) && ownerView() === 'owner';

export const brand = () => `<div class="brand"><img src="icon.svg" alt="" width="40" height="40"><div><b>Grain-Graze</b><small>Agricultural &amp; Consultancy LTD</small></div></div>`;
export const loadingScreen = (msg = '') => `<div class="loading"><img class="loading-logo" src="brand/logo-original-style.svg" alt="${LOGO_ALT}"><div class="spinner"></div>${msg ? `<span>${esc(msg)}</span>` : ''}</div>`;

export function header() {
  const install = S.installEvt ? '<button class="chip" data-act="install">Install app</button>' : '';
  const sw = isOwner(S.profile) ? `<button class="chip switch" data-act="switchview" aria-label="Switch to ${ownerView() === 'owner' ? 'record screens' : 'dashboard'}">${ownerView() === 'owner' ? 'Record view' : 'Dashboard'}</button>` : '';
  return `<header class="top">${brand()}<div class="top-r">${install}${sw}<span class="me">${esc(S.profile.full_name || S.profile.email)}</span>${repo.mode === 'live' ? '<button class="chip pw-chip" data-act="changepw">Password</button>' : ''}<button class="chip" data-act="logout">Sign out</button></div></header>
    ${repo.mode === 'demo' ? '<div class="demo-bar">Demo mode: sample data only <button class="link" data-act="demoreset">Reset demo</button></div>' : ''}
    <div id="syncbar">${syncBar()}</div>`;
}

/** Offline / waiting-to-send banner. Redrawn by itself when the outbox changes (see main.js). */
export function syncBar() {
  const st = repo.status(), offline = st.offline || !navigator.onLine;
  const parts = [];
  if (offline) parts.push(`No signal.${S.fromCache && st.cachedAt ? ` Showing records saved on this phone (${fmtWhen(st.cachedAt)}).` : ''} New entries are kept and sent when you're back online.`);
  if (st.pending) {
    const waiting = st.pending - st.failed;
    if (waiting) parts.push(`${waiting} entr${waiting === 1 ? 'y' : 'ies'} waiting to send${st.syncing ? '… sending now' : ''}.`);
    if (st.failed) parts.push(`${st.failed} entr${st.failed === 1 ? 'y' : 'ies'} could not be sent. Tap it below to fix or delete it.`);
  }
  if (!parts.length) return '';
  const send = st.pending && !offline && !st.syncing ? ' <button class="link" data-act="sendnow">Send now</button>' : '';
  return `<div class="offline${st.failed ? '' : offline ? '' : ' wait'}" role="status">${esc(parts.join(' '))}${send}</div>`;
}

/** Phones are too narrow for the Password button in the header, so live mode repeats it at the bottom. */
export const accountFooter = () => (repo.mode === 'live'
  ? `<p class="acct-foot">Signed in as <b>${esc(S.profile.full_name || S.profile.email)}</b> · <button class="link" data-act="changepw">Change password</button></p>` : '');

/** "1 male · 2 female" (+ "· 3 not recorded" for goats from before gender was asked). */
export const genderLine = (g) => `${count(g.males)} male · ${count(g.females)} female${g.unknown ? ` · ${count(g.unknown)} not recorded` : ''}`;
/** "1 male, 2 female" for a period figure ({ m, f, u }). */
export const splitText = (s) => [s.m && `${count(s.m)} male`, s.f && `${count(s.f)} female`, s.u && `${count(s.u)} not recorded`].filter(Boolean).join(', ');

export const batchBadge = (active) => (active ? '<span class="badge">Active</span>' : '<span class="badge off">Finished</span>');
export const plCell = (v) => `<span class="${v >= 0 ? 'pos-t' : 'neg-t'}">${plArrow(v)} ${naira(Math.abs(v))}</span>`;
export const kpi = (label, value, small = '', cls = '') => `<div class="kpi${cls ? ' ' + cls : ''}"><span>${label}</span><b>${value}</b>${small ? `<small>${small}</small>` : ''}</div>`;

function stateTag(row) {
  if (row._error) return ' · <span class="pend bad">Not sent</span>';
  if (row._pending) return ' · <span class="pend">Waiting to send</span>';
  return '';
}

export function entryList(list) {
  if (!list.length) return '<p class="muted empty">Nothing recorded yet.</p>';
  return `<ul class="entries">${list.map((e) => {
    const an = animalOf(e.kind, e.row);
    return `
    <li data-act="open" data-table="${e.k.table}" data-id="${esc(e.row.id)}" tabindex="0">
      <span class="eico a-${an}">${art(e.kind)}</span>
      <div class="emain"><b>${esc(e.title)}</b><small>${esc(e.detail)}</small><small class="muted"><span class="atag a-${an}">${ANIMAL_LABEL[an]}</span> ${fmtDate(e.date)} · by ${esc(who(e.row.created_by))}${e.row.receipt_path ? ' · receipt' : ''}${e.row.updated_at ? ' · edited' : ''}${stateTag(e.row)}</small></div>
      ${e.amount ? `<span class="eamt ${e.dir}">${e.dir === 'in' ? '+' : '−'}${naira(e.amount)}</span>` : ''}
    </li>`;
  }).join('')}</ul>`;
}

/** The six big "what do you want to record?" buttons. */
export const recordGrid = () => `<div class="grid">${Object.entries(KINDS).map(([k, v]) => `<button class="tile a-${animalOf(k)}" data-act="new" data-kind="${k}">${art(k, 'tile-art')}<span>${esc(v.btn)}</span></button>`).join('')}</div>`;
