/* Grain-Graze — all the sums in one place (used by the app and by the tests) */
(function (root) {
  const n = (v) => Number(v) || 0;
  const monthKey = (d) => String(d || '').slice(0, 7); // "2026-12"
  const pad = (x) => String(x).padStart(2, '0');
  const ymdUTC = (dt) => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
  // Monday of the week a date falls in (weeks run Monday to Sunday)
  function mondayOf(dateStr) {
    const [y, m, d] = String(dateStr).split('-').map(Number);
    if (!y || !m || !d) return '';
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
    return ymdUTC(dt);
  }
  function addDays(dateStr, n) {
    const [y, m, d] = String(dateStr).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return ymdUTC(dt);
  }
  // A period is "" (all time), "YYYY-MM" (a month) or "W:YYYY-MM-DD" (the week starting that Monday)
  function inPeriod(d, p) {
    if (!p) return true;
    if (p.startsWith('W:')) return !!d && mondayOf(d) === p.slice(2);
    return monthKey(d) === p;
  }
  const inMonth = inPeriod; // older name, same rule

  // Batch code: W{week of month}-{MM}-{YYYY}. Days 1-7 = W1, 8-14 = W2 ... 29-31 = W5
  function batchCode(dateStr) {
    const [y, mo, d] = String(dateStr).split('-').map(Number);
    if (!y || !mo || !d) return '';
    return `W${Math.ceil(d / 7)}-${String(mo).padStart(2, '0')}-${y}`;
  }

  function batchSummary(batch, sales, deaths) {
    const s = sales.filter((x) => x.batch_id === batch.id);
    const dd = deaths.filter((x) => x.batch_id === batch.id);
    const sold = s.reduce((a, x) => a + n(x.qty), 0);
    const died = dd.reduce((a, x) => a + n(x.qty), 0);
    const salesMoney = s.reduce((a, x) => a + n(x.qty) * n(x.price_each), 0);
    const cost = n(batch.qty) * n(batch.price_each);
    const alive = n(batch.qty) - sold - died;
    return {
      id: batch.id, code: batch.batch_code, bought_on: batch.bought_on,
      bought: n(batch.qty), price_each: n(batch.price_each), cost,
      sold, died, alive, salesMoney,
      avgSalePrice: sold ? salesMoney / sold : 0,
      profit: salesMoney - cost,                 // sales minus what the chicks cost
      deathRate: n(batch.qty) ? died / n(batch.qty) : 0,
      active: alive > 0,
    };
  }

  function goatSummary(records, month) {
    const sumType = (t, m) => records.filter((r) => r.record_type === t && inMonth(r.record_on, m)).reduce((a, r) => a + n(r.qty), 0);
    const now = sumType('starting_count') + sumType('birth') + sumType('bought') - sumType('death') - sumType('sold');
    const mothers = records.filter((r) => r.record_type === 'birth' && inMonth(r.record_on, month)).reduce((a, r) => a + n(r.mothers), 0);
    const moneyOf = (t) => records.filter((r) => r.record_type === t && inMonth(r.record_on, month)).reduce((a, r) => a + n(r.qty) * n(r.price_each), 0);
    return {
      now,
      mothers, born: sumType('birth', month), died: sumType('death', month),
      bought: sumType('bought', month), sold: sumType('sold', month),
      boughtMoney: moneyOf('bought'), soldMoney: moneyOf('sold'),
    };
  }

  // Money in / money out for a month ("" = all time). Cash view: counted on the day it happened.
  function moneySummary(data, month) {
    const { batches, sales, feed, misc, goats } = data;
    const chickSales = sales.filter((x) => inMonth(x.sold_on, month)).reduce((a, x) => a + n(x.qty) * n(x.price_each), 0);
    const g = goatSummary(goats, month);
    const chicks = batches.filter((x) => inMonth(x.bought_on, month)).reduce((a, x) => a + n(x.qty) * n(x.price_each), 0);
    // Feed is either chicken feed or goat feed. Older entries with no type count as chicken feed.
    const feedIn = feed.filter((x) => inMonth(x.bought_on, month));
    const isGoat = (x) => x.feed_type === 'goat_feed';
    const feedMoneyOf = (goat) => feedIn.filter((x) => isGoat(x) === goat).reduce((a, x) => a + n(x.bags) * n(x.price_per_bag), 0);
    const feedBagsOf = (goat) => feedIn.filter((x) => isGoat(x) === goat).reduce((a, x) => a + n(x.bags), 0);
    const chickenFeedBags = feedBagsOf(false), goatFeedBags = feedBagsOf(true);
    const miscBy = (c) => misc.filter((x) => x.category === c && inMonth(x.spent_on, month)).reduce((a, x) => a + n(x.amount), 0);
    const spend = {
      chicks, chicken_feed: feedMoneyOf(false), goat_feed: feedMoneyOf(true),
      medicine: miscBy('medicine'), light_bulbs: miscBy('light_bulbs'),
      electricity: miscBy('electricity'), other: miscBy('other'),
      goats_bought: g.boughtMoney,
    };
    const moneyIn = chickSales + g.soldMoney;
    const moneyOut = Object.values(spend).reduce((a, v) => a + v, 0);
    return { chickSales, goatSales: g.soldMoney, moneyIn, spend, moneyOut, profit: moneyIn - moneyOut,
      chickenFeedBags, goatFeedBags, feedBags: chickenFeedBags + goatFeedBags };
  }

  function lastMonths(endMonth, count) {
    const [y, m] = endMonth.split('-').map(Number);
    const out = [];
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(Date.UTC(y, m - 1 - i, 1));
      out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    }
    return out;
  }

  function lastWeeks(endMonday, count) {
    const out = [];
    for (let i = count - 1; i >= 0; i--) out.push('W:' + addDays(endMonday, -7 * i));
    return out;
  }

  // Money split by animal. Chicken feed counts under chickens, goat feed under goats.
  // Spending tagged "Whole farm" stays on its own line and is never guessed onto an animal.
  function animalSplit(data, p) {
    const m = moneySummary(data, p);
    const miscFor = (a) => data.misc.filter((x) => (x.for_animal || 'general') === a && inPeriod(x.spent_on, p)).reduce((s, x) => s + n(x.amount), 0);
    const chickens = { moneyIn: m.chickSales, moneyOut: m.spend.chicks + m.spend.chicken_feed + miscFor('chickens') };
    const goats = { moneyIn: m.goatSales, moneyOut: m.spend.goats_bought + m.spend.goat_feed + miscFor('goats') };
    chickens.profit = chickens.moneyIn - chickens.moneyOut;
    goats.profit = goats.moneyIn - goats.moneyOut;
    const farm = { moneyOut: miscFor('general') };
    return { chickens, goats, farm, total: chickens.profit + goats.profit - farm.moneyOut };
  }

  const api = { batchCode, batchSummary, goatSummary, moneySummary, animalSplit, lastMonths, lastWeeks, mondayOf, addDays, monthKey, inMonth, inPeriod };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
