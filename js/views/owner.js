// Owner dashboard: Overview, Chickens, Goats & Sheep, Spending, Entries and Staff tabs.
import { S, render } from '../state.js';
import { repo } from '../data/repo.js';
import { moneySummary, animalSplit, herdSummary, sumWhere, inPeriod, lastMonths, lastWeeks, mondayOf, addDays } from '../core/calc.js';
import { KINDS, KIND_BY_TABLE, ANIMAL_LABEL, allEntries, dateKeys } from '../core/kinds.js';
import { esc, naira, count, fmtDate, fmtWhen, fmtWeek, fmtMonth, fmtPeriod, plWord, todayStr, thisMonth, thisWeek } from '../core/format.js';
import { app, $, closeSheet } from '../ui/dom.js';
import { header, entryList, plCell, batchBadge, kpi, who, ILLUS, accountFooter, genderLine, splitText } from '../ui/parts.js';
import { trendChart, bindChartTips } from '../ui/chart.js';
import { batchReport, batchOptions } from '../ui/batch.js';
import { exportButton } from '../ui/export.js';
import { renderStaff } from './staff.js';
import { on, onChange } from '../ui/actions.js';

const ICONS = {
  overview: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/></svg>',
  entries: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1.2"/><circle cx="4" cy="12" r="1.2"/><circle cx="4" cy="18" r="1.2"/></svg>',
  staff: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.2c3 .2 5.5 2.6 5.5 5.8"/></svg>',
};
const TABS = {
  overview: { label: 'Overview', icon: ICONS.overview, draw: overview },
  chickens: { label: 'Chickens', icon: ILLUS('chicken'), draw: chickens },
  goats: { label: 'Goats & Sheep', icon: ILLUS('goat'), draw: herds },
  spending: { label: 'Spending', icon: ILLUS('receipt'), draw: spending },
  entries: { label: 'Entries', icon: ICONS.entries, draw: entries, after: loadChangeLog },
  staff: { label: 'Staff', icon: ICONS.staff, draw: renderStaff },
};

// ---- period picker (Week / Month / All time)
const periodMode = () => (!S.period ? 'all' : S.period.startsWith('W:') ? 'week' : 'month');
function periodOptions(mode) {
  const first = S.farm.firstDate(dateKeys()) || todayStr();
  const out = [];
  if (mode === 'week') { for (let w = thisWeek(), firstW = 'W:' + mondayOf(first); w >= firstW && out.length < 104; w = 'W:' + addDays(w.slice(2), -7)) out.push(w); return out; }
  for (let m = thisMonth(); m >= first.slice(0, 7) && out.length < 120; m = lastMonths(m, 2)[0]) out.push(m);
  return out;
}
function periodBar() {
  const mode = periodMode();
  const seg = [['week', 'Week'], ['month', 'Month'], ['all', 'All time']].map(([m, t]) => `<button class="${mode === m ? 'on' : ''}" data-act="pmode" data-mode="${m}" aria-pressed="${mode === m}">${t}</button>`).join('');
  const opts = mode === 'all' ? '' : `<select class="month" data-act="period" aria-label="Choose ${mode}">${periodOptions(mode).map((x) => `<option value="${x}" ${x === S.period ? 'selected' : ''}>${mode === 'week' ? fmtWeek(x) : fmtMonth(x)}</option>`).join('')}</select>`;
  return `<div class="period"><div class="seg" role="group" aria-label="Period">${seg}</div>${opts}</div>`;
}
const pageHead = (title, eyebrow) => `<div class="page-head"><div><p class="eyebrow">${esc(eyebrow ?? fmtPeriod(S.period))}</p><h1 class="h1">${title}</h1></div>${eyebrow === undefined ? periodBar() : ''}</div>`;

export function renderOwner() {
  const tab = TABS[S.tab] || TABS.overview;
  const nav = (cls) => `<nav class="${cls}" aria-label="Sections">${Object.entries(TABS).map(([k, v]) => `<button class="${S.tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ''}><span class="ni">${v.icon}</span><span>${v.label}</span></button>`).join('')}</nav>`;
  app().innerHTML = `${header()}<div class="shell">${nav('side')}<main class="wrap wide">${tab.draw()}${accountFooter()}</main></div>${nav('bottom')}
    <button class="fab" data-act="chooser" aria-label="Record something"><span aria-hidden="true">＋</span> Record</button>`;
  bindChartTips();
  if (tab.after) tab.after();
}

// ---- Overview
function animalCards(split) {
  const ART = { general: 'receipt', chickens: 'chicken', goats: 'goat', sheep: 'sheep' };
  const head = (key) => `<div class="acard-h">${ILLUS(ART[key])}<b>${ANIMAL_LABEL[key]}</b></div>`;
  const row = (label, v) => `<div class="arow"><span>${label}</span><b>${naira(v)}</b></div>`;
  const card = (key, x, note) => `<div class="acard a-${key}">${head(key)}${key === 'general'
    ? `${row('Shared costs', x.moneyOut)}<p class="note">Electricity, transport and other costs tagged "Whole farm". Not split between animals.</p>`
    : `${row('Money in', x.moneyIn)}${row('Money out', x.moneyOut)}
       <div class="arow total ${x.profit >= 0 ? 'pos-t' : 'neg-t'}"><span>${plWord(x.profit)}</span><b>${naira(Math.abs(x.profit))}</b></div><p class="note">${note}</p>`}</div>`;
  return `<div class="acards">${card('chickens', split.chickens, 'Includes chicks, chicken feed and chicken medicine.')}${card('goats', split.goats, 'Includes goats bought, goat feed and goat medicine.')}${card('sheep', split.sheep, 'Includes sheep bought, sheep feed and sheep medicine.')}${card('general', split.farm)}</div>
    <div class="farm-total ${split.total >= 0 ? 'good' : 'bad'}"><span>Whole farm, after shared costs</span><b>${plWord(split.total)} ${naira(Math.abs(split.total))}</b></div>`;
}
function trendSeries() {
  const keys = periodMode() === 'week' ? lastWeeks(mondayOf(todayStr()), 8) : lastMonths(thisMonth(), 6);
  return keys.map((k) => { const sp = animalSplit(S.farm.bundle(), k); return { k, c: sp.chickens.profit, g: sp.goats.profit, s: sp.sheep.profit, t: sp.total }; });
}
const SPEND_LABELS = { chicks: 'Chicks bought', chicken_feed: 'Chicken feed', goat_feed: 'Goat feed', sheep_feed: 'Sheep feed', medicine: 'Medicine', light_bulbs: 'Light bulbs', electricity: 'Electricity', transport: 'Transport', other: 'Other', goats_bought: 'Goats bought', sheep_bought: 'Sheep bought' };
const SPEND_ANIMAL = { chicks: 'chickens', chicken_feed: 'chickens', goat_feed: 'goats', goats_bought: 'goats', sheep_feed: 'sheep', sheep_bought: 'sheep' };
const plKpi = (label, v, small) => kpi(`${plWord(v)}${label}`, naira(Math.abs(v)), small, v >= 0 ? 'good' : 'bad');

function overview() {
  const p = S.period, money = moneySummary(S.farm.bundle(), p), split = animalSplit(S.farm.bundle(), p), g = herdSummary(S.farm.data.goat_records, p), sh = herdSummary(S.farm.data.sheep_records, p);
  const bags = { chicken_feed: money.chickenFeedBags, goat_feed: money.goatFeedBags, sheep_feed: money.sheepFeedBags };
  const maxSpend = Math.max(1, ...Object.values(money.spend));
  const unit = periodMode() === 'week' ? 'week' : 'month';
  const spendRows = Object.entries(money.spend).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => `
    <div class="hbar"><div class="hbar-l"><span>${SPEND_LABELS[k]}${bags[k] ? ` <small>(${count(bags[k])} bags)</small>` : ''}</span><b>${naira(v)}</b></div><div class="hbar-t"><i class="${SPEND_ANIMAL[k] ? 'h-' + SPEND_ANIMAL[k] : ''}" style="width:${(v / maxSpend) * 100}%"></i></div></div>`).join('');
  return `${pageHead('At a glance')}
    <div class="page-tools">${exportButton()}</div>
    <div class="kpis">
      ${kpi('Money in', naira(money.moneyIn), `Chickens ${naira(money.chickSales)} · Goats ${naira(money.goatSales)} · Sheep ${naira(money.sheepSales)}`)}
      ${kpi('Money out', naira(money.moneyOut), 'Chicks, feed, goats, sheep and other spending')}
      ${plKpi('', money.profit, 'Money in minus money out')}
      ${kpi('Chickens alive now', count(S.farm.chickensAlive()), `${S.farm.activeBatches().length} active batch(es)`, 'a-chickens')}
      ${kpi('Goats alive now', count(S.farm.goatsNow()), `${genderLine(g)}<br>${g.born} kids born · ${g.died} died`, 'a-goats')}
      ${kpi('Sheep alive now', count(S.farm.sheepNow()), `${genderLine(sh)}<br>${sh.born} lambs born · ${sh.died} died`, 'a-sheep')}
    </div>
    <section class="card"><h3>Chickens, goats and sheep</h3>${animalCards(split)}</section>
    <div class="two">
      <section class="card"><h3>Profit or loss by ${unit === 'week' ? 'week (last 8)' : 'month (last 6)'}</h3>${trendChart(trendSeries(), unit)}</section>
      <section class="card"><h3>Where the money went</h3>${money.moneyOut ? spendRows : '<p class="muted">No spending recorded for this period.</p>'}</section>
    </div>
    <section class="card"><h3>Chicken batches</h3>${batchTable()}</section>
    <section class="card flush-b"><h3>Latest entries</h3>${entryList(allEntries(S.farm).slice(0, 6))}<button class="link" data-act="tab" data-tab="entries">See all entries →</button></section>`;
}

function batchTable() {
  const sorted = batchOptions();
  if (!sorted.length) return '<p class="muted">No batches yet.</p>';
  const cards = `<div class="bcards">${sorted.map((s) => `<div class="bcard" data-act="batch" data-id="${esc(s.id)}">
    <div class="bc-h"><b>${esc(s.code)}</b>${batchBadge(s.active)}</div>
    <small class="muted">Bought ${fmtDate(s.bought_on)}</small>
    <div class="bc-g"><div><span>Bought</span><b>${count(s.bought)}</b></div><div><span>Sold</span><b>${count(s.sold)}</b></div><div><span>Died</span><b>${count(s.died)}</b></div><div><span>Alive</span><b>${count(s.alive)}</b></div></div>
    <div class="bc-m"><span>Chicks ${naira(s.cost)} · Feed &amp; other ${naira(s.feedCost + s.otherCost)} · Sales ${naira(s.salesMoney)}</span>${plCell(s.profit)}</div></div>`).join('')}</div>`;
  return cards + `<div class="tscroll"><table class="tbl"><thead><tr><th>Batch</th><th>Bought</th><th>Sold</th><th>Died</th><th>Alive</th><th>Paid for chicks</th><th>Feed &amp; other</th><th>Sales</th><th>Profit / loss*</th></tr></thead><tbody>
    ${sorted.map((s) => `<tr data-act="batch" data-id="${esc(s.id)}"><td><b>${esc(s.code)}</b><br><small class="muted">${fmtDate(s.bought_on)} · ${batchBadge(s.active)}</small></td>
      <td>${count(s.bought)}</td><td>${count(s.sold)}</td><td>${count(s.died)}${s.died ? ` <small class="muted">(${(s.deathRate * 100).toFixed(1)}%)</small>` : ''}</td><td><b>${count(s.alive)}</b></td>
      <td>${naira(s.cost)}</td><td>${naira(s.feedCost + s.otherCost)}</td><td>${naira(s.salesMoney)}</td><td>${plCell(s.profit)}</td></tr>`).join('')}
    </tbody></table></div><p class="note">* Batch profit/loss = chicken sales minus the chicks, and minus chicken feed and spending linked to that batch (“For which batch?”). Feed and spending not linked to a batch are counted in the farm totals above only. Tap a batch for details.</p>`;
}

/** "Track a batch": pick any batch and see its whole life. */
function trackBatch() {
  const opts = batchOptions();
  if (!opts.length) return '';
  if (!opts.some((o) => o.id === S.trackBatch)) S.trackBatch = opts[0].id;
  return `<section class="card track"><div class="track-h"><h3>Track a batch</h3>
      <select data-act="trackbatch" aria-label="Choose a batch">${opts.map((o) => `<option value="${esc(o.id)}" ${o.id === S.trackBatch ? 'selected' : ''}>${esc(o.code)} · ${o.active ? `${count(o.alive)} alive` : 'finished'}</option>`).join('')}</select></div>
    <p class="note">The whole life of the batch, whatever period is chosen above.</p>
    ${batchReport(S.trackBatch)}</section>`;
}

// ---- Chickens / Goats / Spending
function chickens() {
  const p = S.period, d = S.farm.data, money = moneySummary(S.farm.bundle(), p), split = animalSplit(S.farm.bundle(), p).chickens;
  return `${pageHead('Chickens')}
    ${trackBatch()}
    <h2 class="sec">Chickens in this period</h2>
    <div class="kpis">
      ${kpi('Chickens alive now', count(S.farm.chickensAlive()), '', 'a-chickens')}
      ${kpi('Sold', count(sumWhere(d.chicken_sales, { dateKey: 'sold_on', p })), naira(money.chickSales))}
      ${kpi('Died', count(sumWhere(d.chicken_deaths, { dateKey: 'died_on', p })))}
      ${kpi('Chicken feed bought', `${count(money.chickenFeedBags)} bags`, naira(money.spend.chicken_feed))}
      ${kpi('Medicine and other', naira(split.misc))}
      ${plKpi(' on chickens', split.profit, 'Sales minus chicks, chicken feed and medicine')}
    </div>
    <section class="card"><h3>All batches</h3>${batchTable()}</section>`;
}
const HERD_TABS = {
  goats: { kind: 'goat', table: 'goat_records', One: 'Goat', Many: 'Goats', many: 'goats', young: 'kids', feedBags: 'goatFeedBags', feed: 'goat_feed' },
  sheep: { kind: 'sheep', table: 'sheep_records', One: 'Sheep', Many: 'Sheep', many: 'sheep', young: 'lambs', feedBags: 'sheepFeedBags', feed: 'sheep_feed' },
};
/** Goats & Sheep tab: one switch at the top, the same figures for whichever herd is chosen. */
function herds() {
  const key = HERD_TABS[S.herd] ? S.herd : 'goats', h = HERD_TABS[key];
  const p = S.period, g = herdSummary(S.farm.data[h.table], p), split = animalSplit(S.farm.bundle(), p)[key], money = moneySummary(S.farm.bundle(), p);
  const list = allEntries(S.farm).filter((e) => e.kind === h.kind && inPeriod(e.date, p));
  const sw = `<div class="herd-switch" role="group" aria-label="Goats or sheep">${Object.entries(HERD_TABS).map(([k, v]) => `<button class="a-${k}" data-act="herd" data-herd="${k}" aria-pressed="${k === key}">${v.Many}</button>`).join('')}</div>`;
  return `${pageHead('Goats &amp; Sheep')}
    ${sw}
    <div class="kpis">
      ${kpi(`${h.Many} alive now`, count(g.now), genderLine(g), `a-${key}`)}
      ${kpi('Gave birth', count(g.mothers), `${count(g.born)} ${h.young} born${g.born ? ` (${splitText(g.bornBy)})` : ''}`)}
      ${kpi('Died', count(g.died), splitText(g.diedBy))}
      ${kpi('Bought', count(g.bought), `${naira(g.boughtMoney)}${g.bought ? ` · ${splitText(g.boughtBy)}` : ''}`)}
      ${kpi('Sold', count(g.sold), `${naira(g.soldMoney)}${g.sold ? ` · ${splitText(g.soldBy)}` : ''}`)}
      ${kpi(`${h.One} feed bought`, `${count(money[h.feedBags])} bags`, naira(money.spend[h.feed]))}
      ${kpi('Medicine and other', naira(split.misc))}
      ${plKpi(` on ${h.many}`, split.profit, `Sales minus ${h.many} bought, ${h.many === 'goats' ? 'goat' : 'sheep'} feed and medicine`)}
    </div>
    <section class="card flush-b"><h3>${h.One} records</h3>${entryList(list)}</section>`;
}
function spending() {
  const p = S.period, money = moneySummary(S.farm.bundle(), p), split = animalSplit(S.farm.bundle(), p);
  const list = allEntries(S.farm).filter((e) => e.dir === 'out' && inPeriod(e.date, p)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const withReceipt = list.filter((e) => e.row.receipt_path).length;
  return `${pageHead('Spending')}
    <div class="kpis">
      ${kpi('Total spent', naira(money.moneyOut))}
      ${kpi('On chickens', naira(split.chickens.moneyOut), `Chicks ${naira(money.spend.chicks)} · Feed ${naira(money.spend.chicken_feed)}`, 'a-chickens')}
      ${kpi('On goats', naira(split.goats.moneyOut), `Goats ${naira(money.spend.goats_bought)} · Feed ${naira(money.spend.goat_feed)}`, 'a-goats')}
      ${kpi('On sheep', naira(split.sheep.moneyOut), `Sheep ${naira(money.spend.sheep_bought)} · Feed ${naira(money.spend.sheep_feed)}`, 'a-sheep')}
      ${kpi('Whole farm', naira(split.farm.moneyOut), 'Electricity, transport and shared costs')}
      ${kpi('Transport', naira(money.spend.transport), 'All transport, for any animal')}
      ${kpi('Receipts attached', `${withReceipt} of ${list.length}`)}
    </div>
    <section class="card flush-b"><h3>Every payment</h3>${entryList(list)}</section>`;
}

// ---- All entries + change history
function entries() {
  const f = S.entryFilter;
  let list = allEntries(S.farm);
  if (f.who) list = list.filter((e) => e.row.created_by === f.who);
  if (f.kind) list = list.filter((e) => e.kind === f.kind);
  return `${pageHead('All entries', 'Everything recorded')}
    <div class="page-tools">${exportButton()}</div>
    <div class="filters">
      <select data-act="fwho" aria-label="Recorded by"><option value="">Everyone</option>${Object.values(S.people).map((p) => `<option value="${esc(p.id)}" ${f.who === p.id ? 'selected' : ''}>${esc(p.full_name || p.email)}</option>`).join('')}</select>
      <select data-act="fkind" aria-label="Type"><option value="">All types</option>${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${f.kind === k ? 'selected' : ''}>${esc(v.btn)}</option>`).join('')}</select>
    </div>
    <section class="card flush">${entryList(list.slice(0, 300))}</section>
    <section class="card"><h3>Change history</h3><div id="clog"><p class="muted">Loading…</p></div></section>`;
}
async function loadChangeLog() {
  const el = $('#clog'); if (!el) return;
  const log = await repo.changeLog();
  if (!$('#clog')) return; // the person moved to another tab meanwhile
  if (!log.length) { el.innerHTML = '<p class="muted">No entries have been changed or deleted.</p>'; return; }
  el.innerHTML = `<ul class="clog">${log.map((l) => {
    const k = KINDS[KIND_BY_TABLE[l.table_name]];
    let what = k ? k.label : l.table_name;
    try { if (k && l.old_data) what = k.describe(l.old_data, S.farm).title; } catch (e) { /* old row shape */ }
    let detail = '';
    if (l.action === 'edit' && l.old_data && l.new_data) {
      const skip = ['updated_at', 'created_at', 'receipt_path'];
      detail = Object.keys(l.new_data).filter((x) => !skip.includes(x) && String(l.old_data[x] ?? '') !== String(l.new_data[x] ?? ''))
        .map((x) => `${x.replace(/_/g, ' ')}: ${esc(l.old_data[x] ?? '—')} → ${esc(l.new_data[x] ?? '—')}`).join('; ');
    }
    return `<li><b>${esc(who(l.changed_by))}</b> ${l.action === 'edit' ? 'changed' : 'deleted'} <b>${esc(what)}</b> <small class="muted">· ${fmtWhen(l.changed_at)}</small>${detail ? `<br><small>${detail}</small>` : ''}</li>`;
  }).join('')}</ul>`;
}

on('tab', (el) => { closeSheet(); S.tab = el.dataset.tab; render(); window.scrollTo(0, 0); });
on('pmode', (el) => { const m = el.dataset.mode; S.period = m === 'all' ? '' : m === 'week' ? thisWeek() : thisMonth(); render(); });
onChange('period', (el) => { S.period = el.value; render(); });
on('herd', (el) => { S.herd = el.dataset.herd; render(); });
onChange('trackbatch', (el) => { S.trackBatch = el.value; render(); });
onChange('fwho', (el) => { S.entryFilter.who = el.value; render(); });
onChange('fkind', (el) => { S.entryFilter.kind = el.value; render(); });
