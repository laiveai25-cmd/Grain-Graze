// A read-only view over the loaded records with the derived numbers the screens and rules need.
// Pure: built from plain data, so it can be tested without a browser.
import { batchSummary, goatSummary } from './calc.js';

export const TABLES = ['chicken_batches', 'chicken_sales', 'chicken_deaths', 'feed_purchases', 'misc_expenses', 'goat_records'];

export const emptyData = () => Object.fromEntries(TABLES.map((t) => [t, []]));

export function makeFarm(data) {
  const d = data || emptyData();
  let sums = null;
  const farm = {
    data: d,
    /** The shape calc.moneySummary / animalSplit expect. */
    bundle: () => ({ batches: d.chicken_batches, sales: d.chicken_sales, deaths: d.chicken_deaths, feed: d.feed_purchases, misc: d.misc_expenses, goats: d.goat_records }),
    batch: (id) => d.chicken_batches.find((x) => x.id === id) || null,
    batchName: (id) => { const b = farm.batch(id); return b ? b.batch_code : '(deleted batch)'; },
    summaries: () => (sums ||= d.chicken_batches.map((b) => batchSummary(b, d.chicken_sales, d.chicken_deaths))),
    summary: (id) => farm.summaries().find((s) => s.id === id) || null,
    activeBatches: () => farm.summaries().filter((s) => s.active),
    chickensAlive: () => farm.summaries().reduce((a, s) => a + Math.max(0, s.alive), 0),
    goatsNow: () => goatSummary(d.goat_records, '').now,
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
