// The Excel export's content: a Summary sheet, one sheet per kind of record, and the change history.
// Pure (no DOM, no network): give it the farm, the people, the change log, the date range and receipt links.
// Record sheets are built from the field lists in kinds.js, so a new kind of record is exported automatically.
import { moneySummary, animalSplit, herdSummary, sumWhere, rangePeriod, inPeriod } from './calc.js';
import { KINDS, KIND_BY_TABLE, labelOf } from './kinds.js';
import { fmtDate, fmtWhen } from './format.js';
import { excelDate, excelDateTime } from './xlsx.js';

const n = (v) => Number(v) || 0;
const money = (v) => ({ v: n(v), s: 'money' });
const int = (v) => ({ v: n(v), s: 'int' });
const head = (...h) => h.map((v) => ({ v, s: 'head' }));
const bold = (v) => ({ v, s: 'bold' });

/** Column header from a form field: drop "?" and "(optional)". */
export const headerOf = (f) => f.exportLabel || String(labelOf(f, {})).replace(/\?$/, '').replace(/\s*\(optional\)/i, '').trim();

function cellFor(f, row, farm) {
  const v = row[f.key];
  if (v === null || v === undefined || v === '') return null;
  if (f.type === 'date') return { v: excelDate(v), s: 'date' };
  if (f.type === 'money') return money(v);
  if (f.type === 'int' || f.type === 'count') return int(v);
  if (f.type === 'batch') return farm.batchName(v);
  if (f.options) return f.options[v] || v;
  return String(v);
}

/** One sheet for one kind of record: every entry dated inside the range. */
export function recordSheet(kind, farm, people, range, links) {
  const k = KINDS[kind], p = rangePeriod(range.from, range.to);
  const fields = k.fields.filter((f) => !['info', 'photo'].includes(f.type) && f.key !== k.date);
  const rows = farm.data[k.table].filter((r) => inPeriod(r[k.date], p)).sort((a, b) => String(a[k.date]).localeCompare(String(b[k.date])) || String(a.created_at).localeCompare(String(b.created_at)));
  // Columns: date, extras with no "after", then each field followed by any extras placed after it.
  const extras = k.exportExtra || [];
  const cols = [...extras.filter((x) => !x.after).map((x) => ({ x }))];
  for (const f of fields) { cols.push({ f }); extras.filter((x) => x.after === f.key).forEach((x) => cols.push({ x })); }
  const header = head('Date', ...cols.map((c) => (c.x ? c.x.header : c.f.type === 'total' ? c.f.text : headerOf(c.f))), 'Receipt / photo', 'Recorded by', 'Recorded at', 'Last changed');
  const body = rows.map((r) => [
    { v: excelDate(r[k.date]), s: 'date' },
    ...cols.map(({ x, f }) => (x ? x.cell(r) : f.type === 'total' ? (f.showIf && !f.showIf(r) ? null : money(f.calc(r))) : cellFor(f, r, farm))),
    r.receipt_path ? (links[r.receipt_path] ? { v: 'Open photo', s: 'link', link: links[r.receipt_path] } : 'Yes (open in the app)') : null,
    (people[r.created_by] && (people[r.created_by].full_name || people[r.created_by].email)) || '',
    r.created_at ? { v: excelDateTime(r.created_at), s: 'datetime' } : null,
    r.updated_at ? { v: excelDateTime(r.updated_at), s: 'datetime' } : null,
  ]);
  const widths = header.map((h) => Math.min(40, Math.max(11, String(h.v).length + 3)));
  return { name: k.sheet || k.btn, rows: [header, ...body], cols: widths, freeze: true, filter: true };
}

/** Goats or sheep: alive now and the period's events, by gender. */
const herdRows = (Many, Young, g, bags) => [
  head(Many, 'Total', 'Male', 'Female', 'Not recorded'),
  [`${Many} alive now`, int(g.now), int(g.males), int(g.females), int(g.unknown)],
  [`${Young} born in the period`, int(g.born), int(g.bornBy.m), int(g.bornBy.f), int(g.bornBy.u)],
  ['Died in the period', int(g.died), int(g.diedBy.m), int(g.diedBy.f), int(g.diedBy.u)],
  ['Bought in the period', int(g.bought), int(g.boughtBy.m), int(g.boughtBy.f), int(g.boughtBy.u)],
  ['Sold in the period', int(g.sold), int(g.soldBy.m), int(g.soldBy.f), int(g.soldBy.u)],
  [`${Many === 'Goats' ? 'Goat' : 'Sheep'} feed bags bought`, int(bags)],
];

/** Totals for the range, chickens vs goats vs sheep, goats and sheep by gender, and every batch's whole life. */
export function summarySheet(farm, range, meta) {
  const p = rangePeriod(range.from, range.to), bundle = farm.bundle(), d = farm.data;
  const m = moneySummary(bundle, p), a = animalSplit(bundle, p), g = herdSummary(d.goat_records, p), sh = herdSummary(d.sheep_records, p);
  const plLabel = (v) => (v >= 0 ? 'Profit' : 'Loss');
  const rows = [
    [{ v: 'Grain-Graze records', s: 'title' }],
    [{ v: `Period: ${range.from ? fmtDate(range.from) : 'the start'} to ${range.to ? fmtDate(range.to) : 'today'}`, s: 'bold' }],
    [{ v: `Made ${fmtWhen(meta.at)} by ${meta.by}. Money is counted on the day it was paid or received.`, s: 'muted' }],
    [],
    head('Money', 'Amount'),
    ['Money in', { v: m.moneyIn, s: 'moneyBold' }],
    ['   Chicken sales', money(m.chickSales)],
    ['   Goat sales', money(m.goatSales)],
    ['   Sheep sales', money(m.sheepSales)],
    ['Money out', { v: m.moneyOut, s: 'moneyBold' }],
    ['   Chicks bought', money(m.spend.chicks)],
    ['   Chicken feed', money(m.spend.chicken_feed)],
    ['   Goat feed', money(m.spend.goat_feed)],
    ['   Sheep feed', money(m.spend.sheep_feed)],
    ['   Goats bought', money(m.spend.goats_bought)],
    ['   Sheep bought', money(m.spend.sheep_bought)],
    ['   Medicine', money(m.spend.medicine)],
    ['   Light bulbs', money(m.spend.light_bulbs)],
    ['   Electricity', money(m.spend.electricity)],
    ['   Transport', money(m.spend.transport)],
    ['   Other', money(m.spend.other)],
    [bold(plLabel(m.profit)), { v: m.profit, s: 'moneyBold' }],
    [],
    head('Chickens, goats and sheep', 'Money in', 'Money out', 'Profit / loss'),
    ['Chickens', money(a.chickens.moneyIn), money(a.chickens.moneyOut), money(a.chickens.profit)],
    ['Goats', money(a.goats.moneyIn), money(a.goats.moneyOut), money(a.goats.profit)],
    ['Sheep', money(a.sheep.moneyIn), money(a.sheep.moneyOut), money(a.sheep.profit)],
    ['Whole farm (shared costs)', null, money(a.farm.moneyOut), null],
    [bold('Farm total'), null, null, { v: a.total, s: 'moneyBold' }],
    [],
    head('Chickens', 'Number'),
    ['Chicks bought in the period', int(sumWhere(d.chicken_batches, { dateKey: 'bought_on', p }))],
    ['Sold in the period', int(sumWhere(d.chicken_sales, { dateKey: 'sold_on', p }))],
    ['Died in the period', int(sumWhere(d.chicken_deaths, { dateKey: 'died_on', p }))],
    ['Chicken feed bags bought', int(m.chickenFeedBags)],
    ['Chickens alive now', int(farm.chickensAlive())],
    [],
    ...herdRows('Goats', 'Kids', g, m.goatFeedBags),
    [],
    ...herdRows('Sheep', 'Lambs', sh, m.sheepFeedBags),
    [],
    head('Chicken batches (whole life)', 'Bought on', 'Status', 'Bought', 'Sold', 'Died', 'Alive', 'Paid for chicks', 'Feed & other linked', 'Sales', 'Profit / loss'),
    ...[...farm.summaries()].sort((x, y) => String(x.bought_on).localeCompare(String(y.bought_on))).map((s) => [
      s.code, { v: excelDate(s.bought_on), s: 'date' }, s.active ? 'Active' : 'Finished', int(s.bought), int(s.sold), int(s.died), int(s.alive),
      money(s.cost), money(s.feedCost + s.otherCost), money(s.salesMoney), money(s.profit)]),
  ];
  return { name: 'Summary', rows, cols: [34, 14, 14, 14, 14, 10, 10, 16, 18, 14, 14] };
}

/** Edits and deletes made inside the range. */
export function historySheet(log, farm, people, range) {
  const p = rangePeriod(range.from, range.to);
  const inRange = log.filter((l) => inPeriod(String(l.changed_at).slice(0, 10), p)).sort((a, b) => String(a.changed_at).localeCompare(String(b.changed_at)));
  const rows = inRange.map((l) => {
    const k = KINDS[KIND_BY_TABLE[l.table_name]];
    let what = k ? k.label : l.table_name;
    try { if (k && l.old_data) what = k.describe(l.old_data, farm).title; } catch (e) { /* old row shape */ }
    let changes = '';
    if (l.action === 'edit' && l.old_data && l.new_data) {
      const skip = ['updated_at', 'created_at', 'receipt_path'];
      changes = Object.keys(l.new_data).filter((x) => !skip.includes(x) && String(l.old_data[x] ?? '') !== String(l.new_data[x] ?? ''))
        .map((x) => `${x.replace(/_/g, ' ')}: ${l.old_data[x] ?? '—'} → ${l.new_data[x] ?? '—'}`).join('; ');
    }
    return [{ v: excelDateTime(l.changed_at), s: 'datetime' }, (people[l.changed_by] && (people[l.changed_by].full_name || people[l.changed_by].email)) || 'Someone', l.action === 'edit' ? 'Changed' : 'Deleted', what, changes];
  });
  return { name: 'Change history', rows: [head('When', 'Who', 'Action', 'Entry', 'What changed'), ...rows], cols: [18, 16, 10, 24, 80], freeze: true, filter: true };
}

/** All sheets, Summary first. */
export function buildReport({ farm, people, log, range, links = {}, meta }) {
  return [summarySheet(farm, range, meta), ...Object.keys(KINDS).map((kind) => recordSheet(kind, farm, people, range, links)), historySheet(log || [], farm, people, range)];
}

/** Receipt paths in the range (so the app can ask for links in one go). */
export function receiptPaths(farm, range) {
  const p = rangePeriod(range.from, range.to), out = [];
  for (const k of Object.values(KINDS)) for (const r of farm.data[k.table]) if (r.receipt_path && inPeriod(r[k.date], p) && !String(r.receipt_path).startsWith('data:') && !String(r.receipt_path).startsWith('pending-photo:')) out.push(r.receipt_path);
  return out;
}
