// Unit tests for form rules and who-may-do-what. Run: node --test tests/unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareRow, keepForNext, allEntries, animalOf } from '../../js/core/kinds.js';
import { makeFarm, emptyData } from '../../js/core/farm.js';
import { canChange, hasAccess, staffChangeProblem } from '../../js/core/rules.js';

const farmWith = (extra) => makeFarm({ ...emptyData(), ...extra });
const batch = { id: 'b1', batch_code: 'W1-12-2026', bought_on: '2026-12-01', qty: 10, price_each: 900, created_at: '2026-12-01T08:00:00Z' };
const TODAY = '2026-12-10';

test('required fields and whole numbers', () => {
  const farm = farmWith({ chicken_batches: [batch] });
  assert.match(prepareRow('sale', { batch_id: '', sold_on: TODAY, qty: '', price_each: '' }, null, farm, TODAY).error, /Which batch/);
  assert.match(prepareRow('sale', { batch_id: 'b1', sold_on: TODAY, qty: '2.5', price_each: '10' }, null, farm, TODAY).error, /whole number/);
  assert.match(prepareRow('sale', { batch_id: 'b1', sold_on: '2027-01-01', qty: '1', price_each: '10' }, null, farm, TODAY).error, /future/);
});

test('cannot sell more chickens than are alive', () => {
  const farm = farmWith({ chicken_batches: [batch], chicken_sales: [{ id: 's1', batch_id: 'b1', qty: 8, price_each: 1 }] });
  assert.match(prepareRow('sale', { batch_id: 'b1', sold_on: TODAY, qty: '3', price_each: '10' }, null, farm, TODAY).error, /only has 2/);
  // editing the existing sale of 8 to 10 is fine (its own 8 are given back first)
  assert.equal(prepareRow('sale', { batch_id: 'b1', sold_on: TODAY, qty: '10', price_each: '10' }, { id: 's1', batch_id: 'b1', qty: 8 }, farm, TODAY).error, undefined);
});

test('one batch per week, and the batch code is filled in', () => {
  const farm = farmWith({ chicken_batches: [batch] });
  assert.match(prepareRow('batch', { bought_on: '2026-12-05', qty: '5', price_each: '1' }, null, farm, TODAY).error, /already exists/);
  const ok = prepareRow('batch', { bought_on: '2026-12-08', qty: '5', price_each: '1,000'.replace(',', ''), supplier: '' }, null, farm, TODAY);
  assert.equal(ok.row.batch_code, 'W2-12-2026'); assert.equal(ok.row.qty, 5); assert.equal(ok.row.supplier, null);
});

test('goat rules: one starting count, no more deaths than goats, hidden price cleared', () => {
  const farm = farmWith({ goat_records: [{ id: 'g1', record_type: 'starting_count', record_on: '2026-11-01', qty: 4, males: 1, females: 3 }] });
  assert.match(prepareRow('goat', { record_type: 'starting_count', record_on: TODAY, males: '1', females: '2' }, null, farm, TODAY).error, /already recorded/);
  assert.match(prepareRow('goat', { record_type: 'death', record_on: TODAY, males: '2', females: '3' }, null, farm, TODAY).error, /only 4 goats/);
  assert.match(prepareRow('goat', { record_type: 'birth', record_on: TODAY, males: '1', females: '1', mothers: '4' }, null, farm, TODAY).error, /More mothers than female/);
  const r = prepareRow('goat', { record_type: 'death', record_on: TODAY, males: '0', females: '1', price_each: '5000', mothers: '2' }, null, farm, TODAY).row;
  assert.equal(r.price_each, null); assert.equal(r.mothers, null); assert.equal(r.qty, 1);
});

test('goat gender: required, adds up to the total, checked by gender when known', () => {
  const farm = farmWith({ goat_records: [{ id: 'g1', record_type: 'starting_count', record_on: '2026-11-01', qty: 4, males: 1, females: 3 }] });
  assert.match(prepareRow('goat', { record_type: 'sold', record_on: TODAY, males: '', females: '1', price_each: '1' }, null, farm, TODAY).error, /Please fill in: Male goats sold/);
  assert.match(prepareRow('goat', { record_type: 'sold', record_on: TODAY, males: '0', females: '0', price_each: '1' }, null, farm, TODAY).error, /at least one/);
  assert.match(prepareRow('goat', { record_type: 'sold', record_on: TODAY, males: '2', females: '0', price_each: '1' }, null, farm, TODAY).error, /Only 1 male and 3 female/);
  assert.equal(prepareRow('goat', { record_type: 'sold', record_on: TODAY, males: '1', females: '2', price_each: '1' }, null, farm, TODAY).row.qty, 3);
});

test('goats with no gender recorded can count as either', () => {
  const farm = farmWith({ goat_records: [
    { id: 'old', record_type: 'starting_count', record_on: '2026-11-01', qty: 2 },            // before v2.1: no gender
    { id: 'b', record_type: 'birth', record_on: '2026-11-05', qty: 2, males: 1, females: 1, mothers: 1 },
  ] });
  // 1 male + 1 female known, 2 not recorded: selling 3 males is fine (1 + 2 unknown), 4 is not
  assert.equal(prepareRow('goat', { record_type: 'sold', record_on: TODAY, males: '3', females: '0', price_each: '1' }, null, farm, TODAY).error, undefined);
  assert.match(prepareRow('goat', { record_type: 'sold', record_on: TODAY, males: '4', females: '0', price_each: '1' }, null, farm, TODAY).error, /Only 1 male and 1 female goats are recorded \(plus 2 with no gender/);
  // changing an entry doesn't count it twice
  const farm2 = farmWith({ goat_records: [{ id: 's', record_type: 'starting_count', record_on: '2026-11-01', qty: 2, males: 1, females: 1 }, { id: 'd', record_type: 'death', record_on: '2026-11-02', qty: 1, males: 1, females: 0 }] });
  assert.equal(prepareRow('goat', { record_type: 'death', record_on: TODAY, males: '1', females: '0' }, farm2.data.goat_records[1], farm2, TODAY).error, undefined);
});

test('feed can be linked to a chicken batch; goat feed cannot', () => {
  const farm = farmWith({ chicken_batches: [batch] });
  assert.equal(prepareRow('feed', { feed_type: 'chicken_feed', batch_id: 'b1', bought_on: TODAY, bags: '2', price_per_bag: '100' }, null, farm, TODAY).row.batch_id, 'b1');
  assert.equal(prepareRow('feed', { feed_type: 'goat_feed', batch_id: 'b1', bought_on: TODAY, bags: '2', price_per_bag: '100' }, null, farm, TODAY).row.batch_id, null);
  assert.equal(prepareRow('misc', { category: 'medicine', for_animal: 'goats', batch_id: 'b1', spent_on: TODAY, amount: '100' }, null, farm, TODAY).row.batch_id, null);
});

test('other spending needs details when the category is Other', () => {
  const farm = farmWith({});
  assert.match(prepareRow('misc', { category: 'other', for_animal: 'general', spent_on: TODAY, amount: '100', description: '' }, null, farm, TODAY).error, /Details/);
});

test('save & record another keeps the useful choices', () => {
  const keep = keepForNext('sale', { batch_id: 'b1', sold_on: TODAY, qty: 3, price_each: 10, buyer: 'Market', notes: 'x' });
  assert.deepEqual(keep, { batch_id: 'b1', sold_on: TODAY, buyer: 'Market' });
});

test('who can change an entry', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const worker = { id: 'w', role: 'worker', active: true }, owner = { id: 'o', role: 'owner', active: true };
  const fresh = { created_by: 'w', created_at: '2026-12-10T00:00:00Z' }, old = { created_by: 'w', created_at: '2026-12-08T00:00:00Z' };
  assert.equal(canChange(worker, fresh, now), true);
  assert.equal(canChange(worker, old, now), false);
  assert.equal(canChange(owner, old, now), true);
  assert.equal(canChange({ ...owner, active: false }, old, now), false);
  assert.equal(canChange(worker, { ...old, _pending: true }, now), true, 'unsent entries can always be fixed by their maker');
  assert.equal(hasAccess({ role: 'worker', active: false }), false);
});

test('the last owner cannot be removed or demoted', () => {
  const a = { id: 'a', role: 'owner', active: true }, b = { id: 'b', role: 'worker', active: true };
  assert.match(staffChangeProblem([a, b], a, { active: false }), /at least one owner/);
  assert.match(staffChangeProblem([a, b], a, { role: 'worker' }), /at least one owner/);
  assert.equal(staffChangeProblem([a, b, { id: 'c', role: 'owner', active: true }], a, { active: false }), '');
});

test('entries list is newest first and knows each animal', () => {
  const farm = farmWith({ chicken_batches: [batch], feed_purchases: [{ id: 'f', bought_on: TODAY, bags: 1, price_per_bag: 5, feed_type: 'goat_feed', created_at: '2026-12-10T09:00:00Z' }] });
  const list = allEntries(farm);
  assert.equal(list[0].kind, 'feed');
  assert.equal(animalOf('feed', list[0].row), 'goats');
  assert.equal(list[0].title, 'Goat feed bought');
});

test('v2.4 sheep: same rules as goats, own table and words; goats and sheep counted apart', () => {
  const farm = farmWith({
    goat_records: [{ id: 'g1', record_type: 'starting_count', record_on: '2026-11-01', qty: 9, males: 4, females: 5 }],
    sheep_records: [{ id: 's1', record_type: 'starting_count', record_on: '2026-11-01', qty: 3, males: 1, females: 2 }],
  });
  assert.equal(farm.sheepNow(), 3); assert.equal(farm.goatsNow(), 9);
  assert.match(prepareRow('sheep', { record_type: 'starting_count', record_on: TODAY, males: '1', females: '1' }, null, farm, TODAY).error, /already recorded/);
  assert.match(prepareRow('sheep', { record_type: 'sold', record_on: TODAY, males: '2', females: '0', price_each: '1' }, null, farm, TODAY).error, /Only 1 male and 2 female sheep/);
  assert.match(prepareRow('sheep', { record_type: 'death', record_on: TODAY, males: '2', females: '2' }, null, farm, TODAY).error, /only 3 sheep/);
  assert.match(prepareRow('sheep', { record_type: 'birth', record_on: TODAY, males: '1', females: '', mothers: '1' }, null, farm, TODAY).error, /Female lambs born/);
  const r = prepareRow('sheep', { record_type: 'sold', record_on: TODAY, males: '1', females: '1', price_each: '90000' }, null, farm, TODAY).row;
  assert.equal(r.qty, 2);
  const e = allEntries(farmWith({ sheep_records: [{ ...r, id: 's2', created_at: '2026-12-10T09:00:00Z' }] }))[0];
  assert.equal(e.title, 'Sheep sold'); assert.equal(e.dir, 'in'); assert.equal(animalOf('sheep', r), 'sheep');
});

test('v2.4 sheep feed and transport', () => {
  const farm = farmWith({ chicken_batches: [batch] });
  const f = prepareRow('feed', { feed_type: 'sheep_feed', batch_id: 'b1', bought_on: TODAY, bags: '1', price_per_bag: '100' }, null, farm, TODAY).row;
  assert.equal(f.batch_id, null); assert.equal(animalOf('feed', f), 'sheep');
  const t = prepareRow('misc', { category: 'transport', for_animal: 'sheep', spent_on: TODAY, amount: '12000' }, null, farm, TODAY);
  assert.equal(t.error, undefined); assert.equal(t.row.category, 'transport'); assert.equal(animalOf('misc', t.row), 'sheep');
});
