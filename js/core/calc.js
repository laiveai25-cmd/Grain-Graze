// All the farm sums in one place. Pure functions: no DOM, no database. Covered by tests/unit/calc.test.js.
//
// Periods: "" = all time, "YYYY-MM" = a month, "W:YYYY-MM-DD" = the week (Monday to Sunday) starting that Monday,
//          "R:YYYY-MM-DD:YYYY-MM-DD" = any date range, both days included (used by the Excel export).
// Money is counted on the day it moved (cash view).

const n = (v) => Number(v) || 0;
const pad = (x) => String(x).padStart(2, '0');
const ymdUTC = (dt) => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
export const monthKey = (d) => String(d || '').slice(0, 7);

/** Monday of the week a date falls in (weeks run Monday to Sunday). */
export function mondayOf(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return ymdUTC(dt);
}
export function addDays(dateStr, days) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return ymdUTC(new Date(Date.UTC(y, m - 1, d + days)));
}
export const rangePeriod = (from, to) => `R:${from || '0000-01-01'}:${to || '9999-12-31'}`;
export function inPeriod(d, p) {
  if (!p) return true;
  if (p.startsWith('W:')) return !!d && mondayOf(d) === p.slice(2);
  if (p.startsWith('R:')) { const [, from, to] = p.split(':'); return !!d && d >= from && d <= to; }
  return monthKey(d) === p;
}

/**
 * Add up `value(row)` for the rows that pass `keep(row)` and whose `dateKey` falls in period `p`.
 * Every total in the app goes through here, so the period rule is the same everywhere.
 */
export function sumWhere(rows, { dateKey, p = '', keep = () => true, value = (r) => n(r.qty) }) {
  let total = 0;
  for (const r of rows || []) if (keep(r) && (!dateKey || inPeriod(r[dateKey], p))) total += value(r);
  return total;
}
const qtyTimesPrice = (r) => n(r.qty) * n(r.price_each);

/** Batch code: W{week of month}-{MM}-{YYYY}. Days 1-7 = W1, 8-14 = W2 ... 29-31 = W5. */
export function batchCode(dateStr) {
  const [y, mo, d] = String(dateStr).split('-').map(Number);
  if (!y || !mo || !d) return '';
  return `W${Math.ceil(d / 7)}-${pad(mo)}-${y}`;
}

/**
 * One chicken batch. Profit = sales − chicks − chicken feed and chicken spending linked to this batch
 * (feed/misc rows with batch_id = this batch). Pass feed/misc to include them; older callers can leave them out.
 */
export function batchSummary(batch, sales, deaths, feed = [], misc = []) {
  const mine = (x) => x.batch_id === batch.id;
  const sold = sumWhere(sales, { keep: mine });
  const died = sumWhere(deaths, { keep: mine });
  const salesMoney = sumWhere(sales, { keep: mine, value: qtyTimesPrice });
  const feedBags = sumWhere(feed, { keep: mine, value: (x) => n(x.bags) });
  const feedCost = sumWhere(feed, { keep: mine, value: (x) => n(x.bags) * n(x.price_per_bag) });
  const otherCost = sumWhere(misc, { keep: mine, value: (x) => n(x.amount) });
  const bought = n(batch.qty), cost = bought * n(batch.price_each), alive = bought - sold - died;
  return {
    id: batch.id, code: batch.batch_code, bought_on: batch.bought_on,
    bought, price_each: n(batch.price_each), cost,
    sold, died, alive, salesMoney,
    feedBags, feedCost, otherCost,
    avgSalePrice: sold ? salesMoney / sold : 0,
    profit: salesMoney - cost - feedCost - otherCost,
    deathRate: bought ? died / bought : 0,
    active: alive > 0,
  };
}

/** Chickens alive in a batch after each day something happened: [{ date, alive }], starting on the day bought. */
export function aliveSeries(batch, sales, deaths) {
  const change = {};
  const add = (d, v) => { if (d) change[d] = (change[d] || 0) + v; };
  add(batch.bought_on, n(batch.qty));
  for (const s of sales || []) if (s.batch_id === batch.id) add(s.sold_on, -n(s.qty));
  for (const d of deaths || []) if (d.batch_id === batch.id) add(d.died_on, -n(d.qty));
  let alive = 0;
  return Object.keys(change).sort().map((date) => ({ date, alive: (alive += change[date]) }));
}

const ADDS = ['starting_count', 'birth', 'bought'], REMOVES = ['death', 'sold'];
/** Has this goat/sheep entry got a male/female split? Goat entries made before v2.3 have none ("Not recorded"). */
export const hasGender = (r) => r.males !== null && r.males !== undefined && r.females !== null && r.females !== undefined;
/** Male / female / not-recorded numbers for one entry. */
export const genderOf = (r) => (hasGender(r) ? { m: n(r.males), f: n(r.females), u: 0 } : { m: 0, f: 0, u: n(r.qty) });

/**
 * Goats (or sheep) alive now split by gender (all time). Animals with no gender recorded stay "not recorded".
 * If more males (or females) left than were recorded arriving, the extra came out of the not-recorded goats.
 * `except` = an entry id to leave out (used when an entry is being changed).
 */
export function herdGenders(records, except = null) {
  let m = 0, f = 0, u = 0;
  for (const r of records || []) {
    if (r.id && r.id === except) continue;
    const sign = ADDS.includes(r.record_type) ? 1 : REMOVES.includes(r.record_type) ? -1 : 0;
    const g = genderOf(r);
    m += sign * g.m; f += sign * g.f; u += sign * g.u;
  }
  if (m < 0) { u += m; m = 0; }
  if (f < 0) { u += f; f = 0; }
  if (u < 0) u = 0;
  return { males: m, females: f, unknown: u, now: m + f + u };
}

/** Goats or sheep: alive now = starting count + born + bought − died − sold (all time). The rest are for period p. */
export function herdSummary(records, p) {
  const ofType = (t) => (r) => r.record_type === t;
  const qty = (t, period) => sumWhere(records, { dateKey: 'record_on', p: period, keep: ofType(t) });
  const money = (t) => sumWhere(records, { dateKey: 'record_on', p, keep: ofType(t), value: qtyTimesPrice });
  const split = (t) => ({
    m: sumWhere(records, { dateKey: 'record_on', p, keep: ofType(t), value: (r) => genderOf(r).m }),
    f: sumWhere(records, { dateKey: 'record_on', p, keep: ofType(t), value: (r) => genderOf(r).f }),
    u: sumWhere(records, { dateKey: 'record_on', p, keep: ofType(t), value: (r) => genderOf(r).u }),
  });
  const g = herdGenders(records);
  return {
    now: qty('starting_count', '') + qty('birth', '') + qty('bought', '') - qty('death', '') - qty('sold', ''),
    males: g.males, females: g.females, unknown: g.unknown,
    mothers: sumWhere(records, { dateKey: 'record_on', p, keep: ofType('birth'), value: (r) => n(r.mothers) }),
    born: qty('birth', p), died: qty('death', p), bought: qty('bought', p), sold: qty('sold', p),
    bornBy: split('birth'), diedBy: split('death'), boughtBy: split('bought'), soldBy: split('sold'),
    boughtMoney: money('bought'), soldMoney: money('sold'),
  };
}

/** Which animals a feed purchase is for. Older entries with no type count as chicken feed. */
export const feedAnimal = (row) => (row.feed_type === 'goat_feed' ? 'goats' : row.feed_type === 'sheep_feed' ? 'sheep' : 'chickens');

/** Money in / money out for period p. `data` = { batches, sales, deaths?, feed, misc, goats, sheep? }. */
export function moneySummary(data, p) {
  const { batches, sales, feed, misc, goats, sheep = [] } = data;
  const chickSales = sumWhere(sales, { dateKey: 'sold_on', p, value: qtyTimesPrice });
  const g = herdSummary(goats, p), sh = herdSummary(sheep, p);
  const feedOf = (animal, value) => sumWhere(feed, { dateKey: 'bought_on', p, keep: (x) => feedAnimal(x) === animal, value });
  const feedMoney = (x) => n(x.bags) * n(x.price_per_bag), feedBags = (x) => n(x.bags);
  const miscBy = (c) => sumWhere(misc, { dateKey: 'spent_on', p, keep: (x) => x.category === c, value: (x) => n(x.amount) });
  const spend = {
    chicks: sumWhere(batches, { dateKey: 'bought_on', p, value: qtyTimesPrice }),
    chicken_feed: feedOf('chickens', feedMoney), goat_feed: feedOf('goats', feedMoney), sheep_feed: feedOf('sheep', feedMoney),
    medicine: miscBy('medicine'), light_bulbs: miscBy('light_bulbs'), electricity: miscBy('electricity'), transport: miscBy('transport'), other: miscBy('other'),
    goats_bought: g.boughtMoney, sheep_bought: sh.boughtMoney,
  };
  const chickenFeedBags = feedOf('chickens', feedBags), goatFeedBags = feedOf('goats', feedBags), sheepFeedBags = feedOf('sheep', feedBags);
  const moneyIn = chickSales + g.soldMoney + sh.soldMoney;
  const moneyOut = Object.values(spend).reduce((a, v) => a + v, 0);
  return { chickSales, goatSales: g.soldMoney, sheepSales: sh.soldMoney, moneyIn, spend, moneyOut, profit: moneyIn - moneyOut, chickenFeedBags, goatFeedBags, sheepFeedBags, feedBags: chickenFeedBags + goatFeedBags + sheepFeedBags };
}

/** Other spending (medicine, bulbs, ...) tagged for one animal, or "general" for whole farm. */
export const miscFor = (misc, animal, p) => sumWhere(misc, { dateKey: 'spent_on', p, keep: (x) => (x.for_animal || 'general') === animal, value: (x) => n(x.amount) });

/**
 * Money split by animal. Chicken feed counts under chickens, goat feed under goats, sheep feed under sheep.
 * Spending tagged "Whole farm" stays on its own line and is never guessed onto an animal.
 */
export function animalSplit(data, p) {
  const m = moneySummary(data, p);
  const chickenMisc = miscFor(data.misc, 'chickens', p), goatMisc = miscFor(data.misc, 'goats', p), sheepMisc = miscFor(data.misc, 'sheep', p);
  const chickens = { moneyIn: m.chickSales, moneyOut: m.spend.chicks + m.spend.chicken_feed + chickenMisc, misc: chickenMisc };
  const goats = { moneyIn: m.goatSales, moneyOut: m.spend.goats_bought + m.spend.goat_feed + goatMisc, misc: goatMisc };
  const sheep = { moneyIn: m.sheepSales, moneyOut: m.spend.sheep_bought + m.spend.sheep_feed + sheepMisc, misc: sheepMisc };
  for (const a of [chickens, goats, sheep]) a.profit = a.moneyIn - a.moneyOut;
  const farm = { moneyOut: miscFor(data.misc, 'general', p) };
  return { chickens, goats, sheep, farm, total: chickens.profit + goats.profit + sheep.profit - farm.moneyOut };
}

export function lastMonths(endMonth, howMany) {
  const [y, m] = endMonth.split('-').map(Number);
  const out = [];
  for (let i = howMany - 1; i >= 0; i--) { const d = new Date(Date.UTC(y, m - 1 - i, 1)); out.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`); }
  return out;
}
export function lastWeeks(endMonday, howMany) {
  const out = [];
  for (let i = howMany - 1; i >= 0; i--) out.push('W:' + addDays(endMonday, -7 * i));
  return out;
}
