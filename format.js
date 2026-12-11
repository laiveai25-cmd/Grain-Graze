// Formatting helpers: money, counts, dates, HTML escaping. Pure functions, no DOM.
import { addDays, mondayOf } from './calc.js';

export const n = (v) => Number(v) || 0;
export const pad = (x) => String(x).padStart(2, '0');

/** Escape text before putting it inside HTML. Use for EVERY value that came from a person or the database. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** "YYYY-MM-DD" for a Date, in the phone's own time zone (not UTC). */
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => ymd(new Date());
export const yesterdayStr = () => addDays(todayStr(), -1);
export const thisMonth = () => todayStr().slice(0, 7);
export const thisWeek = () => 'W:' + mondayOf(todayStr());

export const naira = (v) => (v < 0 ? '−' : '') + '₦' + Math.abs(Math.round(n(v))).toLocaleString('en-NG');
export const count = (v) => n(v).toLocaleString('en-NG');
export const moneyInput = (v) => (v === '' || v === null || v === undefined ? '' : Number(v).toLocaleString('en-NG'));

const toDate = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const fmtDate = (s) => (s ? toDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const fmtMonth = (m) => (m ? toDate(m + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : 'All time');
export const fmtMonthShort = (m) => toDate(m + '-01').toLocaleDateString('en-GB', { month: 'short' });
export const fmtDayShort = (s) => toDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export function fmtWeek(k) {
  const mon = k.slice(2), a = toDate(mon), b = toDate(addDays(mon, 6));
  const sameMonth = a.getMonth() === b.getMonth();
  return `${a.toLocaleDateString('en-GB', { day: 'numeric', month: sameMonth ? undefined : 'short' })} – ${b.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
/** A period is "" (all time), "YYYY-MM" (a month) or "W:YYYY-MM-DD" (a week starting Monday). */
export const fmtPeriod = (p) => (!p ? 'All time' : p.startsWith('W:') ? 'Week of ' + fmtWeek(p) : fmtMonth(p));
export const fmtWhen = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Profit/loss word with its arrow. Colour alone is never used for profit or loss. */
export const plWord = (v) => (v >= 0 ? '▲ Profit' : '▼ Loss');
export const plArrow = (v) => (v >= 0 ? '▲' : '▼');

/** Make a label like "How many chicks?" read well inside an error message. */
export const labelText = (label) => String(label || '').replace(/\?$/, '');

export const uid = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));

/** Turn any error into one plain sentence for the person using the app. */
export function friendlyError(e) {
  const m = String((e && (e.message || e)) || '') || 'Something went wrong';
  if (/batch_code|chicken_batches_batch_code_key/i.test(m)) return 'A batch already exists for that week. Pick that batch or check the date.';
  if (/Failed to fetch|NetworkError|network|Load failed/i.test(m)) return 'No connection. Check your signal and try again.';
  if (/Invalid login/i.test(m)) return 'Email or password is wrong.';
  if (/row-level security|permission denied|not allowed/i.test(m)) return 'You are not allowed to do that. Ask Aminu.';
  return m;
}
