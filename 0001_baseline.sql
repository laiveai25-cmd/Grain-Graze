-- =====================================================================
-- 0001 BASELINE — the Grain-Graze database as it was live on 2026-12-10 (app v1.x).
-- Already applied to the live project. Kept so a new/test project can be rebuilt from zero:
-- run 0001, then every later file in number order.
-- Safe to re-run. Do NOT edit an applied migration: add a new numbered file instead.
-- =====================================================================
-- ---------- 1. People (Bashir = worker, Aminu = owner) ----------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  full_name  text,
  role       text not null default 'worker' check (role in ('worker','owner')),
  created_at timestamptz not null default now()
);

-- Every new login account gets a profile automatically (role = worker).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'owner');
$$;

create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid());
$$;

-- ---------- 2. Chickens ----------------------------------------------
-- A batch = one purchase of chicks. Batch code = W{week of month}-{MM}-{YYYY}
create table if not exists public.chicken_batches (
  id           uuid primary key default gen_random_uuid(),
  batch_code   text not null unique,
  bought_on    date not null,
  qty          integer not null check (qty > 0),
  price_each   numeric(12,2) not null check (price_each >= 0),
  supplier     text,
  notes        text,
  receipt_path text,
  created_by   uuid not null default auth.uid() references auth.users(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz
);

create table if not exists public.chicken_sales (
  id           uuid primary key default gen_random_uuid(),
  batch_id     uuid not null references public.chicken_batches(id) on delete restrict,
  sold_on      date not null,
  qty          integer not null check (qty > 0),
  price_each   numeric(12,2) not null check (price_each >= 0),
  buyer        text,
  notes        text,
  receipt_path text,
  created_by   uuid not null default auth.uid() references auth.users(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz
);

create table if not exists public.chicken_deaths (
  id           uuid primary key default gen_random_uuid(),
  batch_id     uuid not null references public.chicken_batches(id) on delete restrict,
  died_on      date not null,
  qty          integer not null check (qty > 0),
  reason       text,
  notes        text,
  receipt_path text,
  created_by   uuid not null default auth.uid() references auth.users(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz
);

-- Feed = general farm stock (not tied to a batch)
create table if not exists public.feed_purchases (
  id            uuid primary key default gen_random_uuid(),
  bought_on     date not null,
  bags          integer not null check (bags > 0),
  price_per_bag numeric(12,2) not null check (price_per_bag >= 0),
  feed_type     text not null check (feed_type in ('chicken_feed','goat_feed')),
  notes         text,
  receipt_path  text,
  created_by    uuid not null default auth.uid() references auth.users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz
);

-- Feed type is required: chicken feed or goat feed (safe to re-run on an existing database)
update public.feed_purchases set feed_type = 'chicken_feed' where feed_type is null or feed_type not in ('chicken_feed','goat_feed');
alter table public.feed_purchases alter column feed_type set not null;
alter table public.feed_purchases drop constraint if exists feed_purchases_feed_type_check;
alter table public.feed_purchases add constraint feed_purchases_feed_type_check check (feed_type in ('chicken_feed','goat_feed'));

-- ---------- 3. Other spending (medicine, bulbs, electricity, other) ---
create table if not exists public.misc_expenses (
  id           uuid primary key default gen_random_uuid(),
  spent_on     date not null,
  category     text not null check (category in ('medicine','light_bulbs','electricity','other')),
  for_animal   text not null default 'general' check (for_animal in ('chickens','goats','general')),
  description  text,
  amount       numeric(12,2) not null check (amount >= 0),
  receipt_path text,
  created_by   uuid not null default auth.uid() references auth.users(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz
);

-- ---------- 4. Goats --------------------------------------------------
-- One table, one row per event. Goats now = start + born + bought - died - sold
create table if not exists public.goat_records (
  id           uuid primary key default gen_random_uuid(),
  record_on    date not null,
  record_type  text not null check (record_type in ('starting_count','birth','death','bought','sold')),
  qty          integer not null check (qty > 0),     -- goats counted / kids born / died / bought / sold
  mothers      integer check (mothers is null or mothers > 0), -- births only: how many goats gave birth
  price_each   numeric(12,2) check (price_each is null or price_each >= 0), -- bought / sold only
  notes        text,
  receipt_path text,
  created_by   uuid not null default auth.uid() references auth.users(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz
);

-- ---------- 5. Change history (every edit and delete is kept) ---------
create table if not exists public.change_log (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  row_id      uuid,
  action      text not null,
  old_data    jsonb,
  new_data    jsonb,
  changed_by  uuid default auth.uid(),
  changed_at  timestamptz not null default now()
);

create or replace function public.log_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    insert into public.change_log(table_name,row_id,action,old_data,new_data)
    values (tg_table_name, old.id, 'edit', to_jsonb(old), to_jsonb(new));
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.change_log(table_name,row_id,action,old_data)
    values (tg_table_name, old.id, 'delete', to_jsonb(old));
    return old;
  end if;
  return null;
end $$;

-- Stop anyone rewriting who created a row or when
create or replace function public.protect_created()
returns trigger language plpgsql as $$
begin
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['chicken_batches','chicken_sales','chicken_deaths','feed_purchases','misc_expenses','goat_records']
  loop
    execute format('drop trigger if exists trg_log on public.%I', t);
    execute format('create trigger trg_log before update or delete on public.%I for each row execute function public.log_change()', t);
    execute format('drop trigger if exists trg_protect on public.%I', t);
    execute format('create trigger trg_protect before update on public.%I for each row execute function public.protect_created()', t);
    execute format('alter table public.%I enable row level security', t);

    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select to authenticated using (public.is_member())', t);

    execute format('drop policy if exists "members add" on public.%I', t);
    execute format('create policy "members add" on public.%I for insert to authenticated with check (public.is_member() and created_by = auth.uid())', t);

    -- Owner: edit anytime. Worker: only own entries, within 24 hours.
    execute format('drop policy if exists "edit rule" on public.%I', t);
    execute format('create policy "edit rule" on public.%I for update to authenticated using (public.is_owner() or (created_by = auth.uid() and created_at > now() - interval ''24 hours'')) with check (public.is_owner() or (created_by = auth.uid() and created_at > now() - interval ''24 hours''))', t);

    execute format('drop policy if exists "delete rule" on public.%I', t);
    execute format('create policy "delete rule" on public.%I for delete to authenticated using (public.is_owner() or (created_by = auth.uid() and created_at > now() - interval ''24 hours''))', t);
  end loop;
end $$;

alter table public.profiles   enable row level security;
alter table public.change_log enable row level security;

drop policy if exists "read profiles" on public.profiles;
create policy "read profiles" on public.profiles for select to authenticated using (public.is_member());

drop policy if exists "owner reads log" on public.change_log;
create policy "owner reads log" on public.change_log for select to authenticated using (public.is_owner());

-- ---------- Grants (the v1 file granted these three times; same effect, written once) ----
-- Row-level security above still decides which rows each person can see or change.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.is_owner(), public.is_member() to authenticated;
revoke all on
  public.chicken_batches, public.chicken_sales, public.chicken_deaths,
  public.feed_purchases, public.misc_expenses, public.goat_records,
  public.profiles, public.change_log
  from anon;

-- ---------- 6. Receipt photos (private storage) -----------------------
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

drop policy if exists "members upload receipts" on storage.objects;
create policy "members upload receipts" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.is_member());

drop policy if exists "members view receipts" on storage.objects;
create policy "members view receipts" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_member());


-- ---------- After creating logins, set roles (v1 way; from v2.0 owners use the Staff tab) ------
-- update public.profiles set role = 'owner'  where email = '...';
