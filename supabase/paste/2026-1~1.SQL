-- =====================================================================
-- GRAIN-GRAZE DATABASE UPDATE FOR APP v2.1  (paste the whole file into Supabase → SQL Editor → Run)
--
-- Contains migration 0002 (Staff tab, safety fixes) and 0003 (goat gender, feed/spending linked to a batch).
-- Both are safe to run even if 0002 was already applied: nothing is deleted, existing records and logins stay.
-- Run it BEFORE uploading the v2.1 app. Takes a few seconds. The last result shows a check table:
-- every row should say "yes".
-- =====================================================================

-- =====================================================================
-- 0002 — app v2.0: QA fixes, staff management, offline-safe inserts.
-- Safe to re-run. Keeps all existing records and the existing logins.
--
-- What it changes (each part is numbered below):
--  1. profiles.active: owners can remove someone's access without deleting them
--  2. is_owner()/is_member() respect "active"; new logins made outside the app start with no access
--  3. Owners can change role/access in the app; nobody can remove the last owner or demote themselves
--  4. The server sets created_by/created_at on every new entry (stops back- or future-dated entries
--     that would let a worker keep editing past 24 hours) and keeps the change log accurate
--  5. Tighter grants (no TRUNCATE for app users; change_log is read-only)
--  6. Faster policies and indexes (Supabase advisor recommendations)
-- =====================================================================

-- ---------- 1. Access flag ---------------------------------------------
alter table public.profiles add column if not exists active boolean not null default true;
comment on column public.profiles.active is 'false = no access (removed by an owner, or a new login not yet approved)';

-- ---------- 2. Who counts as staff ------------------------------------
create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'owner' and active);
$$;

create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('owner','worker') and active);
$$;

-- New logins: the app's Staff tab (Edge Function "staff") sets app_metadata.role and .active.
-- app_metadata can only be set with the secret key, so a stranger signing up can't give themselves access.
-- Logins made any other way (e.g. the Supabase dashboard) start with no access until an owner gives it.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  app jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  r text := case when app->>'role' in ('owner','worker') then app->>'role' else 'worker' end;
begin
  insert into public.profiles (id, email, full_name, role, active)
  values (new.id, new.email,
          coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
          r, coalesce((app->>'active')::boolean, false))
  on conflict (id) do nothing;
  return new;
end $$;

-- ---------- 3. Owners manage staff -------------------------------------
create or replace function public.guard_staff_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.id := old.id; new.email := old.email; new.created_at := old.created_at;
  if (new.role is distinct from old.role or new.active is distinct from old.active) then
    if old.id = auth.uid() then
      raise exception 'Another owner must change your own role or access.';
    end if;
    if old.role = 'owner' and old.active and not (new.role = 'owner' and new.active)
       and (select count(*) from public.profiles where role = 'owner' and active and id <> old.id) = 0 then
      raise exception 'There must always be at least one owner.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_staff on public.profiles;
create trigger trg_guard_staff before update on public.profiles
  for each row execute function public.guard_staff_change();

drop policy if exists "owners manage staff" on public.profiles;
create policy "owners manage staff" on public.profiles for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

revoke update on public.profiles from authenticated;
grant update (full_name, role, active) on public.profiles to authenticated;

-- ---------- 4. Server-set "who and when" + one accurate change log --------
create or replace function public.stamp_new_row()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then new.created_by := auth.uid(); end if;
  new.created_at := now();
  new.updated_at := null;
  return new;
end $$;

-- Replaces the v1 pair (log_change + protect_created), which ran in name order and could log a
-- value that protect_created then overwrote. Now one function: protect, then log what is saved.
create or replace function public.log_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_at := now();
    insert into public.change_log(table_name, row_id, action, old_data, new_data, changed_by)
    values (tg_table_name, old.id, 'edit', to_jsonb(old), to_jsonb(new), auth.uid());
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.change_log(table_name, row_id, action, old_data, changed_by)
    values (tg_table_name, old.id, 'delete', to_jsonb(old), auth.uid());
    return old;
  end if;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['chicken_batches','chicken_sales','chicken_deaths','feed_purchases','misc_expenses','goat_records']
  loop
    execute format('drop trigger if exists trg_protect on public.%I', t);
    execute format('drop trigger if exists trg_stamp on public.%I', t);
    execute format('create trigger trg_stamp before insert on public.%I for each row execute function public.stamp_new_row()', t);
    execute format('drop trigger if exists trg_log on public.%I', t);
    execute format('create trigger trg_log before update or delete on public.%I for each row execute function public.log_change()', t);

    -- 6. Same rules as v1, written so Postgres checks the login once per query instead of once per row
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select to authenticated using ((select public.is_member()))', t);
    execute format('drop policy if exists "members add" on public.%I', t);
    execute format('create policy "members add" on public.%I for insert to authenticated with check ((select public.is_member()) and created_by = (select auth.uid()))', t);
    execute format('drop policy if exists "edit rule" on public.%I', t);
    execute format('create policy "edit rule" on public.%I for update to authenticated using ((select public.is_owner()) or ((select public.is_member()) and created_by = (select auth.uid()) and created_at > now() - interval ''24 hours'')) with check ((select public.is_owner()) or ((select public.is_member()) and created_by = (select auth.uid()) and created_at > now() - interval ''24 hours''))', t);
    execute format('drop policy if exists "delete rule" on public.%I', t);
    execute format('create policy "delete rule" on public.%I for delete to authenticated using ((select public.is_owner()) or ((select public.is_member()) and created_by = (select auth.uid()) and created_at > now() - interval ''24 hours''))', t);

    execute format('create index if not exists %I on public.%I (created_at desc)', t || '_created_at_idx', t);
    execute format('create index if not exists %I on public.%I (created_by)', t || '_created_by_idx', t);
  end loop;
end $$;

drop function if exists public.protect_created();

drop policy if exists "read profiles" on public.profiles;
create policy "read profiles" on public.profiles for select to authenticated using ((select public.is_member()) or id = (select auth.uid()));

drop policy if exists "owner reads log" on public.change_log;
create policy "owner reads log" on public.change_log for select to authenticated using ((select public.is_owner()));

-- ---------- 5. Grants ------------------------------------------------------
revoke truncate, references, trigger on all tables in schema public from authenticated, anon;
revoke insert, update, delete on public.change_log from authenticated;
revoke insert, delete on public.profiles from authenticated;
revoke execute on function public.is_owner(), public.is_member() from anon, public;
grant execute on function public.is_owner(), public.is_member() to authenticated;
revoke execute on function public.handle_new_user(), public.log_change(), public.stamp_new_row(), public.guard_staff_change() from anon, authenticated, public;

-- ---------- 6. Indexes for lookups by batch and for the change history --------
create index if not exists chicken_sales_batch_id_idx  on public.chicken_sales (batch_id);
create index if not exists chicken_deaths_batch_id_idx on public.chicken_deaths (batch_id);
create index if not exists change_log_changed_at_idx   on public.change_log (changed_at desc);
create index if not exists change_log_changed_by_idx   on public.change_log (changed_by);

-- Receipts: removed staff lose photo access too (is_member checks "active"); same policies, faster form.
drop policy if exists "members upload receipts" on storage.objects;
create policy "members upload receipts" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (select public.is_member()));
drop policy if exists "members view receipts" on storage.objects;
create policy "members view receipts" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (select public.is_member()));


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


-- ---------- Check (every row should say yes) ----------------------------
select 'profiles.active column' as item, case when exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='active') then 'yes' else 'NO' end as ok
union all select 'goat_records.males / females', case when (select count(*) from information_schema.columns where table_schema='public' and table_name='goat_records' and column_name in ('males','females')) = 2 then 'yes' else 'NO' end
union all select 'feed_purchases.batch_id', case when exists (select 1 from information_schema.columns where table_schema='public' and table_name='feed_purchases' and column_name='batch_id') then 'yes' else 'NO' end
union all select 'misc_expenses.batch_id', case when exists (select 1 from information_schema.columns where table_schema='public' and table_name='misc_expenses' and column_name='batch_id') then 'yes' else 'NO' end
union all select 'who/when stamped by the server', case when exists (select 1 from information_schema.triggers where trigger_name='trg_stamp') then 'yes' else 'NO' end
union all select 'every owner and worker still has access', case when not exists (select 1 from public.profiles where active is not true and role in ('owner','worker') and created_at < now() - interval '1 minute') then 'yes' else 'check the Staff tab' end;
