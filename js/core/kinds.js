// THE LIST OF THINGS PEOPLE CAN RECORD.
// Each entry ("kind") describes one database table: its form fields, rules, and how a row is shown in lists.
// To add a new kind of record, read docs/ARCHITECTURE.md → "Adding a new kind of record".
import { batchCode, batchSummary, feedAnimal, herdGenders, hasGender } from './calc.js';
import { n, naira, count, fmtDate, labelText } from './format.js';

export const REASONS = ['Sickness', 'Heat', 'Cold', 'Attacked by animal', 'Crushed / injured', 'Unknown', 'Other'];
export const MISC_CATS = { medicine: 'Medicine', light_bulbs: 'Light bulbs', electricity: 'Electricity', transport: 'Transport', other: 'Other' };
/** Example shown in the "Details" label of Other spending, by category. */
const DETAILS_HINT = { medicine: 'Details (e.g. name of medicine)', transport: 'Details (e.g. what was carried, from where)', light_bulbs: 'Details (e.g. how many bulbs)', electricity: 'Details (e.g. prepaid units)', other: 'Details' };
export const FOR = { chickens: 'Chickens', goats: 'Goats', sheep: 'Sheep', general: 'Whole farm' };
export const ANIMAL_LABEL = FOR;
export const FEED_TYPES = { chicken_feed: 'Chicken feed', goat_feed: 'Goat feed', sheep_feed: 'Sheep feed' };
// Goats and sheep are recorded the same way. Only the words differ.
const HERDS = {
  goat: { one: 'goat', many: 'goats', One: 'Goat', Many: 'Goats', young: 'kids', mothersQ: 'How many goats gave birth?' },
  sheep: { one: 'sheep', many: 'sheep', One: 'Sheep', Many: 'Sheep', young: 'lambs', mothersQ: 'How many ewes gave birth?' },
};
const herdTypes = (w) => ({ birth: `${w.Many} gave birth`, death: `${w.One} died`, bought: `${w.Many} bought`, sold: `${w.Many} sold`, starting_count: 'Starting count' });
export const GOAT_TYPES = herdTypes(HERDS.goat);
export const SHEEP_TYPES = herdTypes(HERDS.sheep);
// Gender questions for each event: [males label, females label]
const herdSex = (w) => ({
  starting_count: [`Male ${w.many} on the farm now`, `Female ${w.many} on the farm now`],
  birth: [`Male ${w.young} born`, `Female ${w.young} born`],
  death: [`Male ${w.many} that died`, `Female ${w.many} that died`],
  bought: [`Male ${w.many} bought`, `Female ${w.many} bought`],
  sold: [`Male ${w.many} sold`, `Female ${w.many} sold`],
});
const herdWord = (w, k) => `${count(k)} ${k === 1 ? w.one : w.many}`;
const MONEY_EVENTS = ['bought', 'sold'];
/** "(1 male, 2 female)" or " · gender not recorded" for entries made before v2.1. */
export const genderText = (r) => (hasGender(r) ? ` (${count(r.males)} male, ${count(r.females)} female)` : ' · gender not recorded');
/** Optional link from chicken feed / chicken spending to one batch (so batch profit includes it). */
const batchLink = (showIf) => ({ key: 'batch_id', label: 'For which batch? (optional)', exportLabel: 'Batch', type: 'batch', optional: true, keep: true, showIf });
const batchNote = (r, farm) => (r.batch_id ? ` · Batch ${farm.batchName(r.batch_id)}` : '');

// Fields shared by every kind
const notes = (extra = {}) => ({ key: 'notes', label: 'Notes (optional)', type: 'textarea', ...extra });
const photo = (label = 'Receipt photo (optional)', extra = {}) => ({ key: 'receipt_path', label, type: 'photo', ...extra });
const total = (text, a, b, extra = {}) => ({ key: '_total', type: 'total', text, calc: (v) => n(v[a]) * n(v[b]), ...extra });

/** Sales and deaths can't be more than the chickens still alive in that batch. */
function aliveCheck(v, old, farm, word) {
  const b = farm.batch(v.batch_id);
  if (!b) return 'Choose a batch.';
  let alive = batchSummary(b, farm.data.chicken_sales, farm.data.chicken_deaths).alive;
  if (old && old.batch_id === v.batch_id) alive += n(old.qty);
  if (n(v.qty) > alive) return `Batch ${b.batch_code} only has ${alive} chickens left. You can't record ${v.qty} ${word}.`;
  return '';
}

/** A herd kind (goats, sheep): starting count, births, deaths, bought, sold, with male/female split. */
function herdKind(key, table, animal, art) {
  const w = HERDS[key], types = herdTypes(w), sex = herdSex(w);
  return {
    table, art, animal, label: w.Many, btn: w.Many, date: 'record_on', rememberBy: 'record_type',
    fields: [
      { key: 'record_type', label: 'What happened?', type: 'choice', options: types, req: true, keep: true },
      { key: 'record_on', label: 'Date', type: 'date', req: true },
      { key: 'mothers', label: w.mothersQ, exportLabel: 'Mothers', type: 'int', req: true, showIf: (v) => v.record_type === 'birth' },
      { key: 'males', label: (v) => (sex[v.record_type] || ['Male'])[0], exportLabel: 'Male', type: 'count', req: true, showIf: (v) => !!v.record_type },
      { key: 'females', label: (v) => (sex[v.record_type] || ['', 'Female'])[1], exportLabel: 'Female', type: 'count', req: true, showIf: (v) => !!v.record_type },
      { key: '_herd', type: 'info', showIf: (v) => !!v.record_type, html: (v) => `Total: <b>${herdWord(w, n(v.males) + n(v.females))}</b>` },
      { key: 'price_each', label: `Price for each ${w.one} (₦)`, type: 'money', req: true, showIf: (v) => MONEY_EVENTS.includes(v.record_type) },
      { key: '_total', type: 'total', text: 'Total', calc: (v) => ((n(v.males) + n(v.females)) || n(v.qty)) * n(v.price_each), showIf: (v) => MONEY_EVENTS.includes(v.record_type) },
      notes({ showIf: (v) => !!v.record_type }), photo(undefined, { showIf: (v) => !!v.record_type }),
    ],
    exportExtra: [{ after: 'females', header: w.Many, cell: (r) => ({ v: Number(r.qty) || 0, s: 'int' }) }, { after: 'females', header: 'Gender', cell: (r) => (hasGender(r) ? '' : 'Not recorded') }],
    /** qty is not asked: it is males + females. */
    derive: (v) => { if (v.males !== null && v.males !== '' && v.females !== null && v.females !== '') v.qty = Number(v.males) + Number(v.females); },
    before: (v) => { if (v.record_type !== 'birth') v.mothers = null; if (!MONEY_EVENTS.includes(v.record_type)) v.price_each = null; },
    validate(v, old, farm) {
      if (n(v.qty) < 1) return `Enter at least one male or female ${w.one}.`;
      const records = farm.data[table];
      if (v.record_type === 'starting_count') {
        const ex = records.find((r) => r.record_type === 'starting_count' && (!old || r.id !== old.id));
        if (ex) return `The starting count was already recorded on ${fmtDate(ex.record_on)}. Use “gave birth”, “bought”, “died” or “sold” instead.`;
      }
      // Animals on the farm without this entry (so changing an entry doesn't count it twice).
      const pool = herdGenders(records, old && old.id);
      if (['death', 'sold'].includes(v.record_type)) {
        if (n(v.qty) > pool.now) return `There are only ${herdWord(w, pool.now)} recorded. Check the number.`;
        // Animals with no gender recorded can count as either.
        const extra = Math.max(0, n(v.males) - pool.males) + Math.max(0, n(v.females) - pool.females);
        if (extra > pool.unknown) return `Only ${count(pool.males)} male and ${count(pool.females)} female ${w.many} are recorded${pool.unknown ? ` (plus ${count(pool.unknown)} with no gender recorded)` : ''}. Check the numbers.`;
      }
      // Mothers are females already on the farm.
      if (v.record_type === 'birth' && n(v.mothers) > pool.females + pool.unknown) return `More mothers than female ${w.many} on the farm. Check the number.`;
      return '';
    },
    describe(r) {
      const t = r.record_type, g = genderText(r);
      if (t === 'birth') return { title: types.birth, detail: `${count(r.mothers)} gave birth · ${count(r.qty)} ${w.young} born${g}`, amount: 0, dir: 'none' };
      if (t === 'death') return { title: types.death, detail: `${count(r.qty)} died${g}`, amount: 0, dir: 'none' };
      if (t === 'starting_count') return { title: `${w.Many} counted (start)`, detail: `${herdWord(w, n(r.qty))}${g}`, amount: 0, dir: 'none' };
      if (t === 'bought') return { title: types.bought, detail: `${count(r.qty)} × ${naira(r.price_each)}${g}`, amount: n(r.qty) * n(r.price_each), dir: 'out' };
      return { title: types.sold, detail: `${count(r.qty)} × ${naira(r.price_each)}${g}`, amount: n(r.qty) * n(r.price_each), dir: 'in' };
    },
  };
}

export const KINDS = {
  batch: {
    table: 'chicken_batches', art: 'chick', animal: 'chickens', label: 'New chicken batch', btn: 'Bought chicks', date: 'bought_on',
    fields: [
      { key: 'bought_on', label: 'Date bought', type: 'date', req: true },
      { key: '_code', type: 'info', html: (v) => (v.bought_on ? `Batch ID: <b>${batchCode(v.bought_on)}</b>` : '') },
      { key: 'qty', label: 'How many chicks?', type: 'int', req: true },
      { key: 'price_each', label: 'Price for each chick (₦)', type: 'money', req: true },
      total('Total paid', 'qty', 'price_each'),
      { key: 'supplier', label: 'Bought from (optional)', type: 'text', keep: true },
      notes(), photo(),
    ],
    exportExtra: [{ header: 'Batch ID', cell: (r) => r.batch_code }],
    before: (v) => { v.batch_code = batchCode(v.bought_on); },
    validate(v, old, farm) {
      const code = batchCode(v.bought_on);
      const clash = farm.data.chicken_batches.find((b) => b.batch_code === code && (!old || b.id !== old.id));
      if (clash) return `Batch ${code} already exists (bought ${fmtDate(clash.bought_on)}). Only one batch per week.`;
      if (old) {
        const s = batchSummary({ ...old, qty: v.qty }, farm.data.chicken_sales, farm.data.chicken_deaths);
        if (s.alive < 0) return `This batch already has ${s.sold} sold and ${s.died} died. Chicks bought can't be less than ${s.sold + s.died}.`;
      }
      return '';
    },
    describe: (r) => ({ title: 'Chicks bought', detail: `Batch ${r.batch_code} · ${count(r.qty)} chicks × ${naira(r.price_each)}`, amount: n(r.qty) * n(r.price_each), dir: 'out' }),
  },

  sale: {
    table: 'chicken_sales', art: 'sale', animal: 'chickens', label: 'Sell chickens', btn: 'Sold chickens', date: 'sold_on',
    fields: [
      { key: 'batch_id', label: 'Which batch?', exportLabel: 'Batch', type: 'batch', req: true, keep: true },
      { key: 'sold_on', label: 'Date sold', type: 'date', req: true },
      { key: 'qty', label: 'How many sold?', type: 'int', req: true },
      { key: 'price_each', label: 'Price for each chicken (₦)', type: 'money', req: true },
      total('Total received', 'qty', 'price_each'),
      { key: 'buyer', label: 'Sold to (optional)', type: 'text', keep: true },
      notes(), photo(),
    ],
    validate: (v, old, farm) => aliveCheck(v, old, farm, 'sold'),
    describe: (r, farm) => ({ title: 'Chickens sold', detail: `Batch ${farm.batchName(r.batch_id)} · ${count(r.qty)} × ${naira(r.price_each)}${r.buyer ? ' · ' + r.buyer : ''}`, amount: n(r.qty) * n(r.price_each), dir: 'in' }),
  },

  death: {
    table: 'chicken_deaths', art: 'feather', animal: 'chickens', label: 'Chickens died', btn: 'Chickens died', date: 'died_on',
    fields: [
      { key: 'batch_id', label: 'Which batch?', exportLabel: 'Batch', type: 'batch', req: true, keep: true },
      { key: 'died_on', label: 'Date', type: 'date', req: true },
      { key: 'qty', label: 'How many died?', type: 'int', req: true },
      { key: 'reason', label: 'Why? (best guess)', exportLabel: 'Why', type: 'select', options: Object.fromEntries(REASONS.map((r) => [r, r])), keep: true },
      notes(), photo('Photo (optional)'),
    ],
    validate: (v, old, farm) => aliveCheck(v, old, farm, 'died'),
    describe: (r, farm) => ({ title: 'Chickens died', detail: `Batch ${farm.batchName(r.batch_id)} · ${count(r.qty)} died${r.reason ? ' · ' + r.reason : ''}`, amount: 0, dir: 'none' }),
  },

  feed: {
    table: 'feed_purchases', art: 'feed-sack', animal: feedAnimal, label: 'Feed bought', btn: 'Feed bought', date: 'bought_on', rememberBy: 'feed_type',
    fields: [
      { key: 'feed_type', label: 'Which feed?', type: 'choice', options: FEED_TYPES, req: true, keep: true },
      batchLink((v) => v.feed_type === 'chicken_feed'),
      { key: 'bought_on', label: 'Date bought', type: 'date', req: true },
      { key: 'bags', label: 'How many bags?', type: 'int', req: true },
      { key: 'price_per_bag', label: 'Price for each bag (₦)', type: 'money', req: true },
      total('Total paid', 'bags', 'price_per_bag'),
      notes(), photo(),
    ],
    describe: (r, farm) => ({ title: FEED_TYPES[r.feed_type] ? FEED_TYPES[r.feed_type] + ' bought' : 'Feed bought', detail: `${count(r.bags)} bags × ${naira(r.price_per_bag)}${batchNote(r, farm)}`, amount: n(r.bags) * n(r.price_per_bag), dir: 'out' }),
  },

  misc: {
    table: 'misc_expenses', art: 'receipt', animal: (r) => r.for_animal || 'general', label: 'Other spending', btn: 'Other spending', date: 'spent_on',
    defaults: { for_animal: 'chickens' },
    fields: [
      { key: 'category', label: 'What was it for?', type: 'choice', options: MISC_CATS, req: true, keep: true },
      { key: 'for_animal', label: 'For which animals?', type: 'choice', options: FOR, req: true, keep: true },
      batchLink((v) => v.for_animal === 'chickens'),
      { key: 'spent_on', label: 'Date', type: 'date', req: true },
      { key: 'amount', label: 'Amount paid (₦)', type: 'money', req: true },
      { key: 'description', label: (v) => DETAILS_HINT[v.category] || 'Details', exportLabel: 'Details', type: 'text', reqIf: (v) => v.category === 'other' },
      photo(),
    ],
    describe: (r, farm) => ({ title: MISC_CATS[r.category] || 'Spending', detail: `${FOR[r.for_animal] || ''}${batchNote(r, farm)}${r.description ? ' · ' + r.description : ''}`, amount: n(r.amount), dir: 'out' }),
  },

  goat: herdKind('goat', 'goat_records', 'goats', 'goat'),
  sheep: herdKind('sheep', 'sheep_records', 'sheep', 'sheep'),
};

export const KIND_BY_TABLE = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [v.table, k]));

/** Which animals a row belongs to: 'chickens', 'goats' or 'general'. Without a row, the kind's default. */
export function animalOf(kind, row) {
  const a = KINDS[kind].animal;
  if (typeof a === 'string') return a;
  return row ? a(row) : 'general';
}
export const labelOf = (f, v) => (typeof f.label === 'function' ? f.label(v) : f.label);
export const visibleFields = (kind, v) => KINDS[kind].fields.filter((f) => !f.showIf || f.showIf(v));
/** Fields that hold a value in the database (not totals/info lines). */
export const dataFields = (kind) => KINDS[kind].fields.filter((f) => !f.key.startsWith('_'));
export const dateKeys = () => Object.values(KINDS).map((k) => [k.table, k.date]);

/** Every record as one list, newest first. Each item: { kind, k, row, date, title, detail, amount, dir }. */
export function allEntries(farm) {
  const out = [];
  for (const [kind, k] of Object.entries(KINDS)) for (const row of farm.data[k.table]) out.push({ kind, k, row, date: row[k.date], ...k.describe(row, farm) });
  return out.sort((a, b) => String(b.row.created_at).localeCompare(String(a.row.created_at)));
}

/**
 * Check and tidy a form's values before saving. Returns { error } or { row } ready for the database.
 * Same rules for online saves, offline saves and edits.
 */
export function prepareRow(kind, values, old, farm, today) {
  const k = KINDS[kind], v = { ...values };
  for (const f of visibleFields(kind, v)) {
    if (f.key.startsWith('_') || f.type === 'photo') continue;
    const label = labelText(labelOf(f, v));
    const empty = v[f.key] === '' || v[f.key] === null || v[f.key] === undefined;
    if ((f.req || (f.reqIf && f.reqIf(v))) && empty) return { error: `Please fill in: ${label}` };
    if (empty) continue;
    if (f.type === 'count') {
      if (!Number.isInteger(Number(v[f.key])) || Number(v[f.key]) < 0) return { error: `${label} must be a whole number (0 or more).` };
      v[f.key] = Number(v[f.key]);
    }
    if (f.type === 'int') {
      if (!Number.isInteger(Number(v[f.key])) || Number(v[f.key]) <= 0) return { error: `${label} must be a whole number above 0.` };
      v[f.key] = Number(v[f.key]);
    }
    if (f.type === 'money') {
      if (isNaN(Number(v[f.key])) || Number(v[f.key]) < 0) return { error: `${label} is not a valid amount.` };
      v[f.key] = Number(v[f.key]);
    }
    if (f.type === 'date' && v[f.key] > today) return { error: 'The date cannot be in the future.' };
  }
  if (k.derive) k.derive(v);
  const problem = k.validate && k.validate(v, old, farm);
  if (problem) return { error: problem };
  if (k.before) k.before(v);
  // Hidden fields are cleared so a changed goat event doesn't keep an old price.
  for (const f of dataFields(kind)) if (f.showIf && !f.showIf(v) && f.type !== 'photo') v[f.key] = null;
  for (const key of Object.keys(v)) if (v[key] === '') v[key] = null;
  return { row: v };
}

/** Values carried into the next form after "Save & record another". */
export function keepForNext(kind, row) {
  const keep = {};
  for (const f of KINDS[kind].fields) if ((f.keep || f.type === 'date') && row[f.key] !== null && row[f.key] !== undefined) keep[f.key] = row[f.key];
  return keep;
}
