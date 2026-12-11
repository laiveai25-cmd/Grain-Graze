// Staff tab (owners only): see everyone, add a worker, change role, remove or give back access, set a new password.
// Adding people and setting passwords go through the "staff" Edge Function (supabase/functions/staff),
// because creating logins needs a secret key that must never be in the app.
import { S, reload } from '../state.js';
import { repo, backend } from '../data/repo.js';
import { ROLES, staffChangeProblem } from '../core/rules.js';
import { esc, fmtDate, friendlyError } from '../core/format.js';
import { $, openSheet, closeSheet, sheetHead, toast, ask, formError } from '../ui/dom.js';
import { on } from '../ui/actions.js';

const people = () => Object.values(S.people).sort((a, b) => (b.active !== false) - (a.active !== false) || String(a.full_name || a.email).localeCompare(String(b.full_name || b.email)));
const statusTag = (p) => (p.active === false ? '<span class="badge off">No access</span>' : `<span class="badge">${ROLES[p.role] || p.role}</span>`);

/** A password that is easy to read out over the phone: three short words of letters and numbers. */
function tempPassword() {
  const parts = ['Farm', 'Goat', 'Chick', 'Grain', 'Graze', 'Feed', 'Barn', 'Kaduna', 'Field', 'Sun'];
  const pick = () => parts[Math.floor(Math.random() * parts.length)];
  return `${pick()}${pick()}${Math.floor(1000 + Math.random() * 9000)}`;
}

export function renderStaff() {
  const live = repo.mode === 'live';
  return `<div class="page-head"><div><p class="eyebrow">Who can use the app</p><h1 class="h1">Staff</h1></div><button class="btn" data-act="staffadd">Add a worker</button></div>
    <section class="card flush"><ul class="entries staff">${people().map((p) => `
      <li data-act="staffopen" data-id="${esc(p.id)}" tabindex="0">
        <span class="eico ${p.role === 'owner' ? 'a-goats' : 'a-chickens'}"><svg viewBox="0 0 24 24" aria-hidden="true" class="person"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg></span>
        <div class="emain"><b>${esc(p.full_name || p.email)}${p.id === S.profile.id ? ' <small class="muted">(you)</small>' : ''}</b><small>${esc(p.email || '')}</small><small class="muted">${statusTag(p)}${p.created_at ? ` · added ${fmtDate(String(p.created_at).slice(0, 10))}` : ''}</small></div>
      </li>`).join('')}</ul></section>
    <p class="note">Workers can record everything and change their own entries for 24 hours. Owners see the dashboard and can change anything. ${live ? 'People with “No access” can sign in but see nothing until an owner gives access back.' : 'Demo mode: staff changes are saved on this phone only.'}</p>`;
}

function openPerson(id) {
  const p = S.people[id]; if (!p) return;
  const me = p.id === S.profile.id, active = p.active !== false;
  openSheet(`${sheetHead(esc(p.full_name || p.email))}
    <table class="kv"><tr><th>Email</th><td>${esc(p.email || '')}</td></tr><tr><th>Role</th><td>${esc(ROLES[p.role] || p.role)}</td></tr><tr><th>Access</th><td>${active ? 'Yes' : 'No'}</td></tr></table>
    <div class="form-err" hidden></div>
    <div class="stack">
      ${me ? '<p class="muted small">This is you. Another owner must change your role or access.</p>' : `
        <button class="btn ghost" data-act="staffrole" data-id="${esc(p.id)}" data-role="${p.role === 'owner' ? 'worker' : 'owner'}">${p.role === 'owner' ? 'Make worker' : 'Make owner'}</button>
        <button class="btn ${active ? 'danger' : ''}" data-act="staffaccess" data-id="${esc(p.id)}" data-on="${active ? '0' : '1'}">${active ? 'Remove access' : 'Give access'}</button>`}
      <button class="btn ghost" data-act="staffpw" data-id="${esc(p.id)}">Set a new password</button>
    </div>`);
}

async function changePerson(id, patch, doneMsg) {
  const p = S.people[id];
  const problem = staffChangeProblem(Object.values(S.people), p, patch);
  if (problem) return toast(problem, true);
  try { await backend.updateProfile(id, patch); closeSheet(); toast(doneMsg); await reload(); }
  catch (e) { toast(friendlyError(e), true); }
}

function addSheet() {
  const pw = tempPassword();
  openSheet(`${sheetHead('Add a worker')}
    <form id="staffForm" novalidate>
      <label>Full name<input type="text" name="full_name" required autocomplete="off"></label>
      <label>Email<input type="email" name="email" required inputmode="email" autocomplete="off"></label>
      <fieldset><legend>Role</legend><div class="choices">${Object.entries(ROLES).map(([k, t]) => `<label class="choice ${k === 'worker' ? 'on' : ''}"><input type="radio" name="role" value="${k}" ${k === 'worker' ? 'checked' : ''}>${t}</label>`).join('')}</div></fieldset>
      <label>First password<input type="text" name="password" value="${pw}" minlength="8" required autocomplete="off"><small class="hint">Give this to them. They can change it after signing in.</small></label>
      <div class="form-err" hidden></div>
      <div class="form-actions"><button class="btn big" type="submit">Add</button></div>
    </form>`);
  const form = $('#staffForm');
  form.onchange = (e) => { if (e.target.name === 'role') form.querySelectorAll('.choice').forEach((c) => c.classList.toggle('on', c.querySelector('input').checked)); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    f.email = String(f.email || '').trim().toLowerCase(); f.full_name = String(f.full_name || '').trim();
    if (!f.full_name) return formError(form, 'Please fill in: Full name');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) return formError(form, 'That email does not look right.');
    if (String(f.password).length < 8) return formError(form, 'The password needs at least 8 letters or numbers.');
    const btn = form.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Adding…';
    try {
      await backend.staffAction({ action: 'create', ...f });
      closeSheet(); await reload();
      openSheet(`${sheetHead('Added ✓')}<p>${esc(f.full_name)} can now sign in at <b>www.graingraze.org</b> with:</p>
        <table class="kv"><tr><th>Email</th><td>${esc(f.email)}</td></tr><tr><th>Password</th><td><b>${esc(f.password)}</b></td></tr></table>
        <p class="note">Write this down or send it to them now. For safety, it is not shown again.</p><div class="sheet-actions"><button class="btn" data-act="close">Done</button></div>`);
    } catch (err) { btn.disabled = false; btn.textContent = 'Add'; formError(form, friendlyError(err)); }
  };
}

function passwordSheet(id) {
  const p = S.people[id], pw = tempPassword();
  openSheet(`${sheetHead(`New password for ${esc(p.full_name || p.email)}`)}
    <form id="staffPw" novalidate><label>New password<input type="text" name="password" value="${pw}" minlength="8" required autocomplete="off"></label>
    <p class="note">Their old password stops working straight away. Give them this one; they can change it after signing in.</p>
    <div class="form-err" hidden></div><div class="form-actions"><button class="btn big" type="submit">Set password</button></div></form>`);
  const form = $('#staffPw');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const password = String(new FormData(form).get('password'));
    if (password.length < 8) return formError(form, 'The password needs at least 8 letters or numbers.');
    try {
      await backend.staffAction({ action: 'set_password', user_id: id, password });
      openSheet(`${sheetHead('Password set ✓')}<p>Tell ${esc(p.full_name || 'them')} to sign in with:</p><table class="kv"><tr><th>Email</th><td>${esc(p.email || '')}</td></tr><tr><th>Password</th><td><b>${esc(password)}</b></td></tr></table><div class="sheet-actions"><button class="btn" data-act="close">Done</button></div>`);
    }
    catch (err) { formError(form, friendlyError(err)); }
  };
}

on('staffopen', (el) => openPerson(el.dataset.id));
on('staffadd', addSheet);
on('staffpw', (el) => passwordSheet(el.dataset.id));
on('staffrole', (el) => changePerson(el.dataset.id, { role: el.dataset.role }, el.dataset.role === 'owner' ? 'Now an owner ✓' : 'Now a worker ✓'));
on('staffaccess', async (el) => {
  const give = el.dataset.on === '1', p = S.people[el.dataset.id];
  if (!give && !(await ask(`Remove ${p.full_name || p.email}'s access? They won't be able to see or record anything. Their past entries stay.`, 'Remove access'))) return;
  changePerson(el.dataset.id, { active: give }, give ? 'Access given ✓' : 'Access removed');
});
