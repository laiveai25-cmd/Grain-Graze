// One chicken batch, start to finish: counts, money, "chickens alive" chart and timeline.
// Used by "Track a batch" on the Chickens tab and by the batch pop-up (tap a batch anywhere).
import { S } from '../state.js';
import { aliveSeries } from '../core/calc.js';
import { allEntries } from '../core/kinds.js';
import { esc, naira, count, fmtDate, fmtDayShort, plWord, todayStr } from '../core/format.js';
import { kpi, batchBadge, entryList } from './parts.js';

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** Entries that belong to a batch: its purchase, sales, deaths, and feed/spending linked to it. */
export const batchEntries = (id) => allEntries(S.farm).filter((e) => e.row.id === id || e.row.batch_id === id);

/** Step chart of chickens alive, from the day bought to today (or to the last sale/death once finished). */
export function aliveChart(batch, s) {
  const d = S.farm.data, pts = aliveSeries(batch, d.chicken_sales, d.chicken_deaths);
  if (!pts.length) return '';
  const end = s.active ? todayStr() : pts.at(-1).date;
  const W = Math.min(600, Math.max(320, ((document.querySelector('main') || {}).clientWidth || 600) - 40)), H = 200, L = 40, R = 12, T = 14, B = 28;
  const span = Math.max(1, daysBetween(batch.bought_on, end));
  const X = (date) => L + (daysBetween(batch.bought_on, date) / span) * (W - L - R);
  const Y = (v) => T + (1 - v / Math.max(1, s.bought)) * (H - T - B);
  let path = `M${X(pts[0].date)},${Y(pts[0].alive)}`;
  pts.slice(1).forEach((p) => { path += ` H${X(p.date)} V${Y(p.alive)}`; });
  path += ` H${X(end)}`;
  const area = `${path} V${Y(0)} H${X(pts[0].date)} Z`;
  const what = {};
  for (const x of d.chicken_sales) if (x.batch_id === batch.id) (what[x.sold_on] ||= []).push(`${count(x.qty)} sold`);
  for (const x of d.chicken_deaths) if (x.batch_id === batch.id) (what[x.died_on] ||= []).push(`${count(x.qty)} died`);
  const marks = pts.map((p, i) => `<g class="bar" data-tip="${esc(`${fmtDate(p.date)}: ${count(p.alive)} alive${i ? ` (${(what[p.date] || []).join(', ')})` : ' (bought)'}`)}">
      <circle cx="${X(p.date)}" cy="${Y(p.alive)}" r="12" fill="transparent"/><circle cx="${X(p.date)}" cy="${Y(p.alive)}" r="4.5" class="dot-chicken"/></g>`).join('');
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Chickens alive in batch ${esc(batch.batch_code)} over time">
      <line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" class="zero"/>
      <text x="${L - 6}" y="${Y(s.bought) + 4}" class="axis" text-anchor="end">${count(s.bought)}</text>
      <text x="${L - 6}" y="${Y(0) + 4}" class="axis" text-anchor="end">0</text>
      <path d="${area}" class="area-chicken"/><path d="${path}" class="line-chicken"/>${marks}
      <text x="${L}" y="${H - 8}" class="axis">${fmtDayShort(batch.bought_on)}</text>
      <text x="${W - R}" y="${H - 8}" class="axis" text-anchor="end">${end === todayStr() ? 'Today' : fmtDayShort(end)}</text></svg>
    <div class="legend"><span class="muted">Chickens alive. Tap a dot for the date and what happened.</span></div><div class="tip" hidden></div>
    <table class="sr-only"><tr><th>Date</th><th>Chickens alive</th></tr>${pts.map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${p.alive}</td></tr>`).join('')}</table></div>`;
}

/** The full report for one batch (HTML). */
export function batchReport(id) {
  const b = S.farm.batch(id), s = S.farm.summary(id);
  if (!b || !s) return '<p class="muted">Choose a batch.</p>';
  const lastDate = aliveSeries(b, S.farm.data.chicken_sales, S.farm.data.chicken_deaths).at(-1).date;
  const age = s.active ? daysBetween(b.bought_on, todayStr()) : daysBetween(b.bought_on, lastDate);
  const ageText = s.active ? `${count(age)} days old (week ${Math.floor(age / 7) + 1})` : `Finished after ${count(age)} days`;
  return `<div class="batch-h"><b>${esc(b.batch_code)}</b>${batchBadge(s.active)}<span class="muted">Bought ${fmtDate(b.bought_on)} · ${ageText}</span></div>
    <div class="kpis small">
      ${kpi('Bought', count(s.bought), `${naira(s.price_each)} each`)}
      ${kpi('Sold', count(s.sold), s.sold ? `avg ${naira(s.avgSalePrice)} each` : '')}
      ${kpi('Died', count(s.died), `${(s.deathRate * 100).toFixed(1)}% of batch`)}
      ${kpi('Alive', count(s.alive), '', 'a-chickens')}
    </div>
    <div class="kpis small">
      ${kpi('Paid for chicks', naira(s.cost))}
      ${kpi('Feed', naira(s.feedCost), `${count(s.feedBags)} bags linked`)}
      ${kpi('Medicine and other', naira(s.otherCost))}
      ${kpi('Sales', naira(s.salesMoney))}
      ${kpi(plWord(s.profit), naira(Math.abs(s.profit)), `Sales minus chicks, feed and spending${s.active ? ' so far' : ''}`, s.profit >= 0 ? 'good' : 'bad')}
    </div>
    <h3>Chickens alive</h3>${aliveChart(b, s)}
    <h3>Timeline</h3>${entryList(batchEntries(id))}
    <p class="note">Feed and spending count here only when “For which batch?” was chosen. Everything is still counted in the totals for the farm.</p>`;
}

/** Batches for the drop-down: active first, then finished; newest first in each. */
export const batchOptions = () => [...S.farm.summaries()].sort((a, b) => (b.active - a.active) || String(b.bought_on).localeCompare(String(a.bought_on)));
