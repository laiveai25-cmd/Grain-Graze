// All the farm sums in one place. Pure functions: no DOM, no database. Covered by tests/unit/calc.test.js.
//
// Periods: "" = all time, "YYYY-MM" = a month, "W:YYYY-MM-DD" = the week (Monday to Sunday) starting that Monday.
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
export function inPeriod(d, p) {
  if (!p) return true;
  if (p.startsWith('W:')) return !!d && mondayOf(d) === p.slice(2);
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

export function batchSummary(batch, sales, deaths) {
  const mine = (x) => x.batch_id === batch.id;
  const sold = sumWhere(sales, { keep: mine });
  const died = sumWhere(deaths, { keep: mine });
  const salesMoney = sumWhere(sales, { keep: mine, value: qtyTimesPrice });
  const bought = n(batch.qty), cost = bought * n(batch.price_each), alive = bought - sold - died;
  return {
    id: batch.id, code: batch.batch_code, bought_on: batch.bought_on,
    bought, price_each: n(batch.price_each), cost,
    sold, died, alive, salesMoney,
    avgSalePrice: sold ? salesMoney / sold : 0,
    profit: salesMoney - cost, // sales minus what the chicks cost
    deathRate: bought ? died / bought : 0,
    active: alive > 0,
  };
}

/** Goats now = starting count + born + bought − died − sold (all time). The rest are for period p. */
export function goatSummary(records, p) {
  const ofType = (t) => (r) => r.record_type === t;
  const qty = (t, period) => sumWhere(records, { dateKey: 'record_on', p: period, keep: ofType(t) });
  const money = (t) => sumWhere(records, { dateKey: 'record_on', p, keep: ofType(t), value: qtyTimesPrice });
  return {
    now: qty('starting_count', '') + qty('birth', '') + qty('bought', '') - qty('death', '') - qty('sold', ''),
    mothers: sumWhere(records, { dateKey: 'record_on', p, keep: ofType('birth'), value: (r) => n(r.mothers) }),
    born: qty('birth', p), died: qty('death', p), bought: qty('bought', p), sold: qty('sold', p),
    boughtMoney: money('bought'), soldMoney: money('sold'),
  };
}

/** Which animals a feed purchase is for. Older entries with no type count as chicken feed. */
export const feedAnimal = (row) => (row.feed_type === 'goat_feed' ? 'goats' : 'chickens');

/** Money in / money out for period p. `data` = { batches, sales, deaths?, feed, misc, goats }. */
export function moneySummary(data, p) {
  const { batches, sales, feed, misc, goats } = data;
  const chickSales = sumWhere(sales, { dateKey: 'sold_on', p, value: qtyTimesPrice });
  const g = goatSummary(goats, p);
  const feedOf = (animal, value) => sumWhere(feed, { dateKey: 'bought_on', p, keep: (x) => feedAnimal(x) === animal, value });
  const feedMoney = (x) => n(x.bags) * n(x.price_per_bag), feedBags = (x) => n(x.bags);
  const miscBy = (c) => sumWhere(misc, { dateKey: 'spent_on', p, keep: (x) => x.category === c, value: (x) => n(x.amount) });
  const spend = {
    chicks: sumWhere(batches, { dateKey: 'bought_on', p, value: qtyTimesPrice }),
    chicken_feed: feedOf('chickens', feedMoney), goat_feed: feedOf('goats', feedMoney),
    medicine: miscBy('medicine'), light_bulbs: miscBy('light_bulbs'), electricity: miscBy('electricity'), other: miscBy('other'),
    goats_bought: g.boughtMoney,
  };
  const chickenFeedBags = feedOf('chickens', feedBags), goatFeedBags = feedOf('goats', feedBags);
  const moneyIn = chickSales + g.soldMoney;
  const moneyOut = Object.values(spend).reduce((a, v) => a + v, 0);
  return { chickSales, goatSales: g.soldMoney, moneyIn, spend, moneyOut, profit: moneyIn - moneyOut, chickenFeedBags, goatFeedBags, feedBags: chickenFeedBags + goatFeedBags };
}

/** Other spending (medicine, bulbs, ...) tagged for one animal, or "general" for whole farm. */
export const miscFor = (misc, animal, p) => sumWhere(misc, { dateKey: 'spent_on', p, keep: (x) => (x.for_animal || 'general') === animal, value: (x) => n(x.amount) });

/**
 * Money split by animal. Chicken feed counts under chickens, goat feed under goats.
 * Spending tagged "Whole farm" stays on its own line and is never guessed onto an animal.
 */
export function animalSplit(data, p) {
  const m = moneySummary(data, p);
  const chickenMisc = miscFor(data.misc, 'chickens', p), goatMisc = miscFor(data.misc, 'goats', p);
  const chickens = { moneyIn: m.chickSales, moneyOut: m.spend.chicks + m.spend.chicken_feed + chickenMisc, misc: chickenMisc };
  const goats = { moneyIn: m.goatSales, moneyOut: m.spend.goats_bought + m.spend.goat_feed + goatMisc, misc: goatMisc };
  chickens.profit = chickens.moneyIn - chickens.moneyOut;
  goats.profit = goats.moneyIn - goats.moneyOut;
  const farm = { moneyOut: miscFor(data.misc, 'general', p) };
  return { chickens, goats, farm, total: chickens.profit + goats.profit - farm.moneyOut };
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
