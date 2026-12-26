// Sample farm used by demo mode (dates are relative to today so the demo always looks current).
import { batchCode } from '../core/calc.js';
import { uid } from '../core/format.js';

export const DEMO_USERS = [
  { id: 'u-bashir', full_name: 'Bashir', email: 'bashir@demo', role: 'worker', active: true, blurb: 'Field worker: record things', art: 'chick' },
  { id: 'u-aminu', full_name: 'Aminu', email: 'aminu@demo', role: 'owner', active: true, blurb: 'Owner: see the dashboard', art: 'sale' },
];

export function seed() {
  const ago = (days) => new Date(Date.now() - days * 864e5);
  const ymd = (d) => d.toISOString().slice(0, 10);
  const mk = (o, days) => ({ id: uid(), created_by: 'u-bashir', created_at: ago(days).toISOString(), ...o });
  const b1 = mk({ bought_on: ymd(ago(95)), qty: 200, price_each: 850, supplier: 'Zartech, Kaduna' }, 95);
  const b2 = mk({ bought_on: ymd(ago(50)), qty: 300, price_each: 900, supplier: 'Zartech, Kaduna' }, 50);
  const b3 = mk({ bought_on: ymd(ago(9)), qty: 250, price_each: 950, supplier: 'Chi Farms' }, 9);
  [b1, b2, b3].forEach((b) => (b.batch_code = batchCode(b.bought_on)));
  return {
    users: DEMO_USERS.map(({ blurb, art, ...u }) => ({ ...u, created_at: ago(120).toISOString() })),
    chicken_batches: [b3, b2, b1],
    chicken_sales: [
      mk({ batch_id: b1.id, sold_on: ymd(ago(50)), qty: 120, price_each: 5500, buyer: 'Market women, Kawo' }, 50),
      mk({ batch_id: b1.id, sold_on: ymd(ago(44)), qty: 68, price_each: 6000, buyer: 'Restaurant order' }, 44),
      mk({ batch_id: b2.id, sold_on: ymd(ago(4)), qty: 150, price_each: 6500, buyer: 'Central market' }, 4),
    ],
    chicken_deaths: [
      mk({ batch_id: b1.id, died_on: ymd(ago(80)), qty: 12, reason: 'Sickness' }, 80),
      mk({ batch_id: b2.id, died_on: ymd(ago(30)), qty: 9, reason: 'Heat' }, 30),
      mk({ batch_id: b3.id, died_on: ymd(ago(2)), qty: 3, reason: 'Unknown' }, 2),
    ],
    feed_purchases: [
      mk({ bought_on: ymd(ago(90)), bags: 10, price_per_bag: 21000, feed_type: 'chicken_feed', batch_id: b1.id }, 90),
      mk({ bought_on: ymd(ago(60)), bags: 15, price_per_bag: 20500, feed_type: 'chicken_feed', batch_id: b1.id }, 60),
      mk({ bought_on: ymd(ago(40)), bags: 4, price_per_bag: 15000, feed_type: 'goat_feed' }, 40),
      mk({ bought_on: ymd(ago(35)), bags: 12, price_per_bag: 22000, feed_type: 'chicken_feed', batch_id: b2.id }, 35),
      mk({ bought_on: ymd(ago(8)), bags: 14, price_per_bag: 22500, feed_type: 'chicken_feed' }, 8),
      mk({ bought_on: ymd(ago(4)), bags: 3, price_per_bag: 15500, feed_type: 'goat_feed' }, 4),
      mk({ bought_on: ymd(ago(25)), bags: 3, price_per_bag: 14500, feed_type: 'sheep_feed' }, 25),
      mk({ bought_on: ymd(ago(3)), bags: 2, price_per_bag: 15000, feed_type: 'sheep_feed' }, 3),
    ],
    misc_expenses: [
      mk({ spent_on: ymd(ago(70)), category: 'medicine', for_animal: 'chickens', description: 'Vaccines', amount: 18000, batch_id: b1.id }, 70),
      mk({ spent_on: ymd(ago(40)), category: 'electricity', for_animal: 'general', description: 'Prepaid units', amount: 15000 }, 40),
      mk({ spent_on: ymd(ago(6)), category: 'light_bulbs', for_animal: 'chickens', description: '4 bulbs', amount: 6000 }, 6),
      mk({ spent_on: ymd(ago(5)), category: 'medicine', for_animal: 'goats', description: 'Dewormer', amount: 7500 }, 5),
      mk({ spent_on: ymd(ago(26)), category: 'transport', for_animal: 'sheep', description: 'Bringing 4 sheep from market', amount: 12000 }, 26),
      mk({ spent_on: ymd(ago(9)), category: 'transport', for_animal: 'general', description: 'Feed delivery', amount: 8000 }, 9),
      mk({ spent_on: ymd(ago(4)), category: 'medicine', for_animal: 'sheep', description: 'Dewormer', amount: 5000 }, 4),
    ],
    goat_records: [
      mk({ record_on: ymd(ago(100)), record_type: 'starting_count', qty: 18, males: 6, females: 12 }, 100),
      mk({ record_on: ymd(ago(45)), record_type: 'birth', qty: 5, mothers: 3, males: 2, females: 3 }, 45),
      mk({ record_on: ymd(ago(20)), record_type: 'sold', qty: 2, price_each: 65000, males: 2, females: 0 }, 20),
      mk({ record_on: ymd(ago(7)), record_type: 'death', qty: 1, notes: 'Old age', males: 0, females: 1 }, 7),
      mk({ record_on: ymd(ago(3)), record_type: 'birth', qty: 2, mothers: 2, males: 1, females: 1 }, 3),
    ],
    sheep_records: [
      mk({ record_on: ymd(ago(95)), record_type: 'starting_count', qty: 10, males: 3, females: 7 }, 95),
      mk({ record_on: ymd(ago(26)), record_type: 'bought', qty: 4, price_each: 70000, males: 1, females: 3 }, 26),
      mk({ record_on: ymd(ago(15)), record_type: 'birth', qty: 3, mothers: 2, males: 2, females: 1 }, 15),
      mk({ record_on: ymd(ago(10)), record_type: 'sold', qty: 2, price_each: 95000, males: 2, females: 0 }, 10),
      mk({ record_on: ymd(ago(2)), record_type: 'birth', qty: 1, mothers: 1, males: 0, females: 1 }, 2),
    ],
    change_log: [],
  };
}
