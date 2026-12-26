-- =====================================================================
-- GRAIN-GRAZE DATABASE UPDATE FOR APP v2.4  (paste the whole file into Supabase → SQL Editor → Run)
--
-- Contains migration 0004: Sheep, "Sheep feed", and "Transport" under Other spending.
-- Safe to run more than once. Nothing is deleted: existing records, logins and passwords stay.
-- Run it BEFORE uploading the v2.4 app. Takes a few seconds. The last result shows a check table:
-- every row should say "yes".
-- =====================================================================

-- =====================================================================
-- 0004 — app v2.4: sheep, sheep feed, "Transport" spending.
-- Safe to re-run. Keeps all existing records. Needs 0001, 0002 and 0003 first.
--
--  1. sheep_records: works exactly like goat_records (same events, male/female split, mothers, price),
--     with the same rules: server-set who/when, change log, 24-hour edit window for workers, owners any time.
--  2. feed_purchases.feed_type may now be 'sheep_feed'.
--  3. misc_expenses.for_animal may now be 'sheep'; misc_expenses.category may now be 'transport'.
-- =====================================================================

-- ---------- 1. Sheep ----------------------------------------------------
create table if not exists public.sheep_records (
  id           uuid primary key default gen_random_uuid(),
  record_on    date not null,
  record_type  text not null check (record_type in ('starting_count','birth','death','bought','sold')),
  qty          integer not null check (qty > 0),     -- sheep counted / lambs born / died / bought / sold
  mothers      integer check (mothers is null or mothers > 0), -- births only: how many ewes gave birth
  price_each   numeric(12,2) check (price_each is null or price_each >= 0), -- bought / sold only
  males        integer,
  females      integer,
  notes        text,
  receipt_path text,
  created_by   uuid not null default auth.uid() references auth.users(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz,
  constraint sheep_gender_adds_up check (
    (males is null and females is null)
    or (males is not null and females is not null and males >= 0 and females >= 0 and males + females = qty))
);
comment on table public.sheep_records is 'One row per sheep event. Sheep alive now = start + born + bought - died - sold.';

alter table public.sheep_records enable row level security;

drop trigger if exists trg_stamp on public.sheep_records;
create trigger trg_stamp before insert on public.sheep_records for each row execute function public.stamp_new_row();
drop trigger if exists trg_log on public.sheep_records;
create trigger trg_log before update or delete on public.sheep_records for each row execute function public.log_change();

drop policy if exists "members read" on public.sheep_records;
create policy "members read" on public.sheep_records for select to authenticated using ((select public.is_member()));
drop policy if exists "members add" on public.sheep_records;
create policy "members add" on public.sheep_records for insert to authenticated
  with check ((select public.is_member()) and created_by = (select auth.uid()));
drop policy if exists "edit rule" on public.sheep_records;
create policy "edit rule" on public.sheep_records for update to authenticated
  using ((select public.is_owner()) or ((select public.is_member()) and created_by = (select auth.uid()) and created_at > now() - interval '24 hours'))
  with check ((select public.is_owner()) or ((select public.is_member()) and created_by = (select auth.uid()) and created_at > now() - interval '24 hours'));
drop policy if exists "delete rule" on public.sheep_records;
create policy "delete rule" on public.sheep_records for delete to authenticated
  using ((select public.is_owner()) or ((select public.is_member()) and created_by = (select auth.uid()) and created_at > now() - interval '24 hours'));

grant select, insert, update, delete on public.sheep_records to authenticated;
revoke all on public.sheep_records from anon;

create index if not exists sheep_records_created_at_idx on public.sheep_records (created_at desc);
create index if not exists sheep_records_created_by_idx on public.sheep_records (created_by);

-- ---------- 2 + 3. Allow the new choices ------------------------------------
-- The live database was set up by hand before migrations existed, so the old rules may have other names.
-- Remove every "one of this list" rule on these three columns, whatever it is called (the batch-link rules
-- from 0003 mention batch_id and are kept), then add the new lists.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid in ('public.feed_purchases'::regclass, 'public.misc_expenses'::regclass)
      and pg_get_constraintdef(c.oid) !~* 'batch_id'
      and pg_get_constraintdef(c.oid) ~* '(feed_type|category|for_animal)\s*(=\s*any|in\s*\()'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

-- Sheep feed
alter table public.feed_purchases add constraint feed_purchases_feed_type_check
  check (feed_type in ('chicken_feed','goat_feed','sheep_feed'));
-- Spending for sheep, and Transport
alter table public.misc_expenses add constraint misc_expenses_for_animal_check
  check (for_animal in ('chickens','goats','sheep','general'));
alter table public.misc_expenses add constraint misc_expenses_category_check
  check (category in ('medicine','light_bulbs','electricity','transport','other'));

-- ---------- Check (every row should say yes) ----------------------------
select 'sheep_records table' as item, case when to_regclass('public.sheep_records') is not null then 'yes' else 'NO' end as ok
union all select 'sheep: only staff can see or add (4 rules on)', case when (select relrowsecurity from pg_class where oid = to_regclass('public.sheep_records')) and (select count(*) from pg_policies where schemaname='public' and tablename='sheep_records') = 4 then 'yes' else 'NO' end
union all select 'sheep: who/when stamped, changes logged', case when (select count(*) from information_schema.triggers where event_object_table='sheep_records' and trigger_name in ('trg_stamp','trg_log')) >= 2 then 'yes' else 'NO' end
union all select 'feed can be "Sheep feed"', case when exists (select 1 from pg_constraint where conrelid='public.feed_purchases'::regclass and contype='c' and pg_get_constraintdef(oid) like '%sheep_feed%') then 'yes' else 'NO' end
union all select 'spending can be "Transport"', case when exists (select 1 from pg_constraint where conrelid='public.misc_expenses'::regclass and contype='c' and pg_get_constraintdef(oid) like '%transport%') then 'yes' else 'NO' end
union all select 'spending can be for sheep', case when exists (select 1 from pg_constraint where conrelid='public.misc_expenses'::regclass and contype='c' and pg_get_constraintdef(oid) ~ 'for_animal.*sheep') then 'yes' else 'NO' end
union all select 'batch links still chicken-only', case when (select count(*) from pg_constraint where conname in ('feed_batch_is_chicken_feed','misc_batch_is_for_chickens')) = 2 then 'yes' else 'NO' end;
