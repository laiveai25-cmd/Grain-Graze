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
  const farm = farmWith({ goat_records: [{ id: 'g1', record_type: 'starting_count', record_on: '2026-11-01', qty: 4 }] });
  assert.match(prepareRow('goat', { record_type: 'starting_count', record_on: TODAY, qty: '3' }, null, farm, TODAY).error, /already recorded/);
  assert.match(prepareRow('goat', { record_type: 'death', record_on: TODAY, qty: '5' }, null, farm, TODAY).error, /only 4 goats/);
  assert.match(prepareRow('goat', { record_type: 'birth', record_on: TODAY, qty: '2', mothers: '5' }, null, farm, TODAY).error, /More mothers/);
  const r = prepareRow('goat', { record_type: 'death', record_on: TODAY, qty: '1', price_each: '5000', mothers: '2' }, null, farm, TODAY).row;
  assert.equal(r.price_each, null); assert.equal(r.mothers, null);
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
