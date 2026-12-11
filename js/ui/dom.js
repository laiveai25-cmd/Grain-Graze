// Small screen helpers: pop-up sheets, toasts and the in-app "are you sure?" box.
import { esc } from '../core/format.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const app = () => $('#app');

export function toast(msg, bad) {
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : '');
  t.setAttribute('role', bad ? 'alert' : 'status');
  t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, bad ? 5000 : 2200);
}

/** In-app confirm box (works everywhere, unlike the browser's confirm pop-up). Resolves true/false. */
export function ask(msg, yes = 'Yes', danger = true) {
  return new Promise((res) => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg ask';
    bg.innerHTML = `<div class="sheet"><p class="ask-msg">${esc(msg)}</p><div class="sheet-actions"><button class="btn ghost" data-ans="0">Cancel</button><button class="btn ${danger ? 'danger' : ''}" data-ans="1">${esc(yes)}</button></div></div>`;
    bg.addEventListener('click', (e) => { const b = e.target.closest('[data-ans]'); if (b || e.target === bg) { bg.remove(); res(!!(b && b.dataset.ans === '1')); } });
    document.body.appendChild(bg);
  });
}

const sheetClosers = [];
/** Run fn whenever a sheet closes (the form uses this to forget its state). */
export const onSheetClose = (fn) => sheetClosers.push(fn);

export function openSheet(html, cls = '') {
  closeSheet();
  const s = document.createElement('div');
  s.className = 'sheet-bg';
  s.innerHTML = `<div class="sheet ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  s.addEventListener('click', (e) => { if (e.target === s) closeSheet(); });
  document.body.appendChild(s); document.body.classList.add('noscroll');
  return s;
}
export function closeSheet() {
  $$('.sheet-bg:not(.ask)').forEach((x) => x.remove());
  document.body.classList.remove('noscroll');
  sheetClosers.forEach((fn) => fn());
}
/** Standard sheet title row with a close button. `title` is HTML (escape anything from data first). */
export const sheetHead = (title) => `<div class="sheet-h"><h2>${title}</h2><button class="x" data-act="close" aria-label="Close">✕</button></div>`;

/** Show a message inside a form's error box and scroll to it. */
export function formError(form, msg) {
  const box = form.querySelector('.form-err');
  box.textContent = msg; box.hidden = false;
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
