// Sign-in, new-password and "no access" screens.
import { repo, backend } from '../data/repo.js';
import { esc, friendlyError } from '../core/format.js';
import { app, $, toast, openSheet, closeSheet, sheetHead } from '../ui/dom.js';
import { TAGLINE, LOGO_ALT, ILLUS } from '../ui/parts.js';
import { on } from '../ui/actions.js';

let afterSignIn = () => {};
export const setAfterSignIn = (fn) => { afterSignIn = fn; };

function shell(inner) {
  return `<div class="login"><div class="login-art" aria-hidden="true"><svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMax slice"><circle cx="300" cy="230" r="150" class="la-mint"/><path d="M40 240 A160 160 0 0 1 360 240" class="la-sun"/></svg></div>
    <div class="login-in"><img class="login-logo" src="brand/logo-original-style.svg" alt="${LOGO_ALT}">
    <p class="tagline">${TAGLINE}</p>${inner}<p class="foot">Farm records app · by Laive AI</p></div></div>`;
}

export function renderLogin() {
  if (repo.mode === 'demo') {
    const users = backend.demoUsers();
    app().innerHTML = shell(`<div class="card login-card">
        <div class="demo-note">Demo mode: sample data, saved on this phone only.</div>
        ${users.map((u, i) => `<button class="btn big ${i ? 'ghost ' : ''}role" data-act="demo" data-who="${esc(u.id)}">${ILLUS(u.art)}<span>Open as ${esc(u.full_name)}<small>${esc(u.blurb)}</small></span></button>`).join('')}
      </div>`);
    return;
  }
  const linkErr = backend.takeLinkError();
  app().innerHTML = shell(`<form class="card login-card" id="loginForm">${linkErr ? `<div class="form-err">${esc(linkErr)}</div>` : ''}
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
    try { await backend.signIn(String(f.get('email')).trim(), f.get('password')); afterSignIn(); }
    catch (err) { toast(friendlyError(err), true); btn.disabled = false; btn.textContent = 'Sign in'; }
  };
}

export function renderSetPassword() {
  app().innerHTML = shell(`<form class="card login-card" id="pwForm"><h2>Choose a new password</h2>
    <label>New password (at least 8 letters/numbers)<input type="password" name="p" minlength="8" required autocomplete="new-password"></label>
    <button class="btn big" type="submit">Save password</button></form>`);
  $('#pwForm').onsubmit = async (e) => {
    e.preventDefault();
    try { await backend.setPassword(new FormData(e.target).get('p')); toast('Password saved'); afterSignIn(); }
    catch (err) { toast(friendlyError(err), true); }
  };
}

export function renderNoAccess(profile) {
  const removed = profile && profile.active === false;
  app().innerHTML = `<div class="center-card"><h2>${removed ? 'Access removed' : 'Account not set up yet'}</h2><p>You are signed in as <b>${esc(profile && profile.email)}</b>, but ${removed ? 'an owner has removed your access to the farm records' : 'your account has not been given access to the farm records yet'}. Please contact Aminu or Laive AI.</p><button class="btn ghost" data-act="logout">Sign out</button></div>`;
}

function changePasswordSheet() {
  openSheet(`${sheetHead('Change your password')}
    <form id="cpForm"><label>New password (at least 8 letters or numbers)<input type="password" name="p1" minlength="8" required autocomplete="new-password"></label>
    <label>Type it again<input type="password" name="p2" minlength="8" required autocomplete="new-password"></label>
    <div class="form-err" hidden></div><button class="btn big" type="submit">Save new password</button></form>`);
  $('#cpForm').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target), err = ev.target.querySelector('.form-err');
    const show = (m) => { err.textContent = m; err.hidden = false; };
    if (String(f.get('p1')).length < 8) return show('Use at least 8 letters or numbers.');
    if (f.get('p1') !== f.get('p2')) return show('The two passwords are different. Type them again.');
    try { await backend.setPassword(f.get('p1')); closeSheet(); toast('Password changed ✓'); } catch (e2) { show(friendlyError(e2)); }
  };
}

on('demo', (el) => backend.signIn(el.dataset.who));
on('logout', () => backend.signOut());
on('changepw', changePasswordSheet);
on('togglepw', (el) => { const i = el.parentElement.querySelector('input'); i.type = i.type === 'password' ? 'text' : 'password'; el.textContent = i.type === 'password' ? 'Show' : 'Hide'; });
on('forgot', async () => {
  const email = ($('#loginForm input[name=email]').value || '').trim();
  if (!email) return toast('Type your email first, then tap “Forgot password?”', true);
  try { await backend.resetPassword(email); toast('Check your email for a link to set a new password.'); } catch (err) { toast(friendlyError(err), true); }
});
