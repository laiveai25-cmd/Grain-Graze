// Unit tests for the sums. Run: node --test tests/unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../js/core/calc.js';

const data = {
  batches: [{ id: 'b1', batch_code: 'W1-12-2026', bought_on: '2026-12-01', qty: 100, price_each: 900 }],
  sales: [{ batch_id: 'b1', sold_on: '2026-12-05', qty: 40, price_each: 5000 }, { batch_id: 'b1', sold_on: '2026-11-30', qty: 1, price_each: 1 }],
  deaths: [{ batch_id: 'b1', died_on: '2026-12-02', qty: 5 }],
  feed: [{ bought_on: '2026-12-03', bags: 2, price_per_bag: 20000, feed_type: 'chicken_feed' }, { bought_on: '2026-12-03', bags: 1, price_per_bag: 15000, feed_type: 'goat_feed' }, { bought_on: '2026-12-04', bags: 1, price_per_bag: 10000, feed_type: null }],
  misc: [{ spent_on: '2026-12-06', category: 'medicine', for_animal: 'goats', amount: 7000 }, { spent_on: '2026-12-06', category: 'electricity', for_animal: 'general', amount: 3000 }],
  goats: [{ record_on: '2026-11-01', record_type: 'starting_count', qty: 10 }, { record_on: '2026-12-02', record_type: 'birth', qty: 3, mothers: 2 }, { record_on: '2026-12-09', record_type: 'sold', qty: 2, price_each: 60000 }],
};

test('batch code follows W{week of month}-MM-YYYY', () => {
  assert.equal(C.batchCode('2026-12-01'), 'W1-12-2026');
  assert.equal(C.batchCode('2026-12-07'), 'W1-12-2026');
  assert.equal(C.batchCode('2026-12-08'), 'W2-12-2026');
  assert.equal(C.batchCode('2026-01-31'), 'W5-01-2026');
  assert.equal(C.batchCode(''), '');
});

test('weeks run Monday to Sunday', () => {
  assert.equal(C.mondayOf('2026-12-10'), '2026-12-07'); // Thursday
  assert.equal(C.mondayOf('2026-12-13'), '2026-12-07'); // Sunday
  assert.equal(C.mondayOf('2026-12-14'), '2026-12-14'); // Monday
  assert.ok(C.inPeriod('2026-12-13', 'W:2026-12-07'));
  assert.ok(!C.inPeriod('2026-12-14', 'W:2026-12-07'));
  assert.ok(C.inPeriod('2026-12-31', '2026-12'));
  assert.ok(C.inPeriod('anything', ''));
});

test('batch summary: alive, profit, death rate', () => {
  const s = C.batchSummary(data.batches[0], data.sales, data.deaths);
  assert.equal(s.sold, 41); assert.equal(s.died, 5); assert.equal(s.alive, 54);
  assert.equal(s.cost, 90000); assert.equal(s.salesMoney, 200001); assert.equal(s.profit, 110001);
  assert.equal(s.deathRate, 0.05); assert.equal(s.active, true);
});

test('goats now uses all time; other figures use the period', () => {
  const g = C.herdSummary(data.goats, '2026-12');
  assert.equal(g.now, 11); assert.equal(g.born, 3); assert.equal(g.mothers, 2); assert.equal(g.sold, 2); assert.equal(g.soldMoney, 120000);
});

test('money summary for December', () => {
  const m = C.moneySummary(data, '2026-12');
  assert.equal(m.chickSales, 200000);
  assert.equal(m.spend.chicks, 90000);
  assert.equal(m.spend.chicken_feed, 50000, 'feed with no type counts as chicken feed');
  assert.equal(m.spend.goat_feed, 15000);
  assert.equal(m.chickenFeedBags, 3); assert.equal(m.goatFeedBags, 1);
  assert.equal(m.moneyIn, 320000);
  assert.equal(m.moneyOut, 90000 + 50000 + 15000 + 7000 + 3000);
  assert.equal(m.profit, m.moneyIn - m.moneyOut);
});

test('animal split keeps whole-farm costs separate and adds up', () => {
  const a = C.animalSplit(data, '2026-12'), m = C.moneySummary(data, '2026-12');
  assert.equal(a.chickens.moneyOut, 90000 + 50000);
  assert.equal(a.goats.moneyOut, 15000 + 7000);
  assert.equal(a.goats.misc, 7000);
  assert.equal(a.farm.moneyOut, 3000);
  assert.equal(a.total, m.profit, 'chickens + goats − whole farm = farm profit');
});

test('period lists', () => {
  assert.deepEqual(C.lastMonths('2026-02', 3), ['2025-12', '2026-01', '2026-02']);
  assert.deepEqual(C.lastWeeks('2026-12-07', 2), ['W:2026-11-30', 'W:2026-12-07']);
});

test('date ranges include both days', () => {
  const p = C.rangePeriod('2026-12-01', '2026-12-05');
  assert.ok(C.inPeriod('2026-12-01', p)); assert.ok(C.inPeriod('2026-12-05', p)); assert.ok(!C.inPeriod('2026-12-06', p));
  assert.ok(C.inPeriod('2020-01-01', C.rangePeriod('', '2026-12-05')));
});

test('batch profit includes feed and spending linked to it', () => {
  const s = C.batchSummary(data.batches[0], data.sales, data.deaths,
    [{ batch_id: 'b1', bags: 2, price_per_bag: 20000 }, { batch_id: 'other', bags: 9, price_per_bag: 1 }],
    [{ batch_id: 'b1', amount: 5000 }]);
  assert.equal(s.feedBags, 2); assert.equal(s.feedCost, 40000); assert.equal(s.otherCost, 5000);
  assert.equal(s.profit, 200001 - 90000 - 40000 - 5000);
  assert.equal(C.batchSummary(data.batches[0], data.sales, data.deaths).profit, 110001, 'without feed/misc: sales minus chicks');
});

test('chickens alive over time', () => {
  assert.deepEqual(C.aliveSeries(data.batches[0], data.sales, data.deaths), [
    { date: '2026-11-30', alive: -1 }, { date: '2026-12-01', alive: 99 }, { date: '2026-12-02', alive: 94 }, { date: '2026-12-05', alive: 54 }]);
});

test('goats by gender: unknowns stay unknown, period splits', () => {
  const recs = [
    { id: 'a', record_type: 'starting_count', record_on: '2026-11-01', qty: 10 },
    { id: 'b', record_type: 'birth', record_on: '2026-12-02', qty: 3, males: 1, females: 2, mothers: 2 },
    { id: 'c', record_type: 'sold', record_on: '2026-12-09', qty: 2, males: 2, females: 0, price_each: 1 },
  ];
  assert.deepEqual(C.herdGenders(recs), { males: 0, females: 2, unknown: 9, now: 11 }, '1 male born, 2 sold: the extra male came from the not-recorded goats');
  const g = C.herdSummary(recs, '2026-12');
  assert.deepEqual(g.bornBy, { m: 1, f: 2, u: 0 }); assert.deepEqual(g.soldBy, { m: 2, f: 0, u: 0 });
  assert.equal(g.now, 11); assert.equal(g.unknown, 9);
});

test('v2.4: sheep and transport in the money sums and the animal split', () => {
  const d = {
    ...data,
    feed: [...data.feed, { bought_on: '2026-12-03', bags: 2, price_per_bag: 14000, feed_type: 'sheep_feed' }],
    misc: [...data.misc, { spent_on: '2026-12-07', category: 'transport', for_animal: 'sheep', amount: 5000 }, { spent_on: '2026-12-07', category: 'transport', for_animal: 'general', amount: 2000 }],
    sheep: [{ record_on: '2026-11-01', record_type: 'starting_count', qty: 6, males: 2, females: 4 }, { record_on: '2026-12-03', record_type: 'bought', qty: 2, price_each: 70000, males: 1, females: 1 }, { record_on: '2026-12-08', record_type: 'sold', qty: 1, price_each: 100000, males: 1, females: 0 }],
  };
  const m = C.moneySummary(d, '2026-12'), base = C.moneySummary(data, '2026-12');
  assert.equal(m.sheepSales, 100000); assert.equal(m.spend.sheep_feed, 28000); assert.equal(m.spend.sheep_bought, 140000); assert.equal(m.spend.transport, 7000);
  assert.equal(m.sheepFeedBags, 2); assert.equal(m.feedBags, base.feedBags + 2);
  assert.equal(m.moneyIn, base.moneyIn + 100000); assert.equal(m.moneyOut, base.moneyOut + 28000 + 140000 + 7000);
  const a = C.animalSplit(d, '2026-12');
  assert.deepEqual(a.sheep, { moneyIn: 100000, moneyOut: 140000 + 28000 + 5000, misc: 5000, profit: 100000 - 173000 });
  assert.equal(a.farm.moneyOut, 3000 + 2000, 'whole-farm transport is a shared cost');
  assert.equal(a.total, m.profit, 'animal split adds up to the farm profit');
  assert.equal(C.herdSummary(d.sheep, '2026-12').now, 7);
  assert.equal(C.feedAnimal({ feed_type: 'sheep_feed' }), 'sheep');
  assert.deepEqual(C.moneySummary(data, '2026-12').spend.sheep_bought, 0, 'data from before sheep still works');
});
