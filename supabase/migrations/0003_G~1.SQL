-- =====================================================================
-- 0003 — app v2.1: goat gender, and feed/medicine linked to a chicken batch.
-- Safe to re-run. Keeps all existing records. Needs 0001 and 0002 first.
--
--  1. goat_records.males / .females: how many of the goats in the entry are male / female.
--     Both empty = an older entry with no gender ("Not recorded"). When given, they must add up to qty.
--  2. feed_purchases.batch_id: optional, chicken feed only.
--     misc_expenses.batch_id: optional, spending "for chickens" only.
--     A batch with feed or spending linked to it can't be deleted (same as sales and deaths).
-- =====================================================================

-- ---------- 1. Goat gender ---------------------------------------------
alter table public.goat_records add column if not exists males   integer;
alter table public.goat_records add column if not exists females integer;
comment on column public.goat_records.males   is 'Male goats in this entry (kids born, died, bought, sold or counted). NULL on entries made before v2.1.';
comment on column public.goat_records.females is 'Female goats in this entry. NULL on entries made before v2.1.';

alter table public.goat_records drop constraint if exists goat_gender_adds_up;
alter table public.goat_records add constraint goat_gender_adds_up check (
  (males is null and females is null)
  or (males is not null and females is not null and males >= 0 and females >= 0 and males + females = qty)
);

-- ---------- 2. Feed and chicken spending linked to a batch -------------
alter table public.feed_purchases add column if not exists batch_id uuid references public.chicken_batches(id) on delete restrict;
alter table public.misc_expenses  add column if not exists batch_id uuid references public.chicken_batches(id) on delete restrict;

alter table public.feed_purchases drop constraint if exists feed_batch_is_chicken_feed;
alter table public.feed_purchases add constraint feed_batch_is_chicken_feed check (batch_id is null or feed_type = 'chicken_feed');
alter table public.misc_expenses drop constraint if exists misc_batch_is_for_chickens;
alter table public.misc_expenses add constraint misc_batch_is_for_chickens check (batch_id is null or for_animal = 'chickens');

create index if not exists feed_purchases_batch_id_idx on public.feed_purchases (batch_id);
create index if not exists misc_expenses_batch_id_idx  on public.misc_expenses (batch_id);
