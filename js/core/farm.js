// A read-only view over the loaded records with the derived numbers the screens and rules need.
// Pure: built from plain data, so it can be tested without a browser.
import { batchSummary, herdSummary, herdGenders } from './calc.js';

export const TABLES = ['chicken_batches', 'chicken_sales', 'chicken_deaths', 'feed_purchases', 'misc_expenses', 'goat_records', 'sheep_records'];

export const emptyData = () => Object.fromEntries(TABLES.map((t) => [t, []]));

export function makeFarm(data) {
  const d = data || emptyData();
  let sums = null;
  const farm = {
    data: d,
    /** The shape calc.moneySummary / animalSplit expect. */
    bundle: () => ({ batches: d.chicken_batches, sales: d.chicken_sales, deaths: d.chicken_deaths, feed: d.feed_purchases, misc: d.misc_expenses, goats: d.goat_records, sheep: d.sheep_records }),
    batch: (id) => d.chicken_batches.find((x) => x.id === id) || null,
    batchName: (id) => { const b = farm.batch(id); return b ? b.batch_code : '(deleted batch)'; },
    summaries: () => (sums ||= d.chicken_batches.map((b) => batchSummary(b, d.chicken_sales, d.chicken_deaths, d.feed_purchases, d.misc_expenses))),
    summary: (id) => farm.summaries().find((s) => s.id === id) || null,
    activeBatches: () => farm.summaries().filter((s) => s.active),
    chickensAlive: () => farm.summaries().reduce((a, s) => a + Math.max(0, s.alive), 0),
    goatsNow: () => herdSummary(d.goat_records, '').now,
    sheepNow: () => herdSummary(d.sheep_records, '').now,
    /** { males, females, unknown, now } — unknown = goats recorded before gender was asked. */
    goatGenders: () => herdGenders(d.goat_records),
    sheepGenders: () => herdGenders(d.sheep_records),
    /** Anything linked to this batch (sales, deaths, feed, spending)? Then it can't be deleted. */
    batchInUse: (id) => ['chicken_sales', 'chicken_deaths', 'feed_purchases', 'misc_expenses'].some((t) => d[t].some((x) => x.batch_id === id)),
    find: (table, id) => (d[table] || []).find((x) => x.id === id) || null,
    /** Earliest date of any record (for the period pickers). */
    firstDate: (dateKeys) => {
      let first = '';
      for (const [table, key] of dateKeys) for (const r of d[table]) if (r[key] && (!first || r[key] < first)) first = r[key];
      return first;
    },
  };
  return farm;
}
