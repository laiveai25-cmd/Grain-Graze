-- Checks the database rules after all migrations. Every check raises an error if a rule is broken.
-- Run with tests/db/run.sh (plain Postgres + supabase_stub.sql). Prints "ALL DATABASE CHECKS PASSED".
\set ON_ERROR_STOP on
set client_min_messages = warning;

-- People: an owner (Aminu), a worker (Bashir), a second owner, a login made in the dashboard (no access)
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'aminu@test',  '{"role":"owner","active":true}',  '{"full_name":"Aminu"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bashir@test', '{"role":"worker","active":true}', '{"full_name":"Bashir"}'),
  ('00000000-0000-0000-0000-00000000000c', 'owner2@test', '{"role":"owner","active":true}',  '{}'),
  ('00000000-0000-0000-0000-00000000000d', 'random@test', '{}', '{"role":"owner"}');

create or replace function pg_temp.as_user(id text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', id, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;

-- new logins
select pg_temp.check((select active from public.profiles where email = 'random@test') = false, 'dashboard-made login starts with no access');
select pg_temp.check((select role from public.profiles where email = 'random@test') = 'worker', 'user_metadata cannot make someone an owner');
select pg_temp.check((select active and role = 'owner' from public.profiles where email = 'aminu@test'), 'staff-made owner is active');

-- Bashir records a batch; server stamps who and when even if he sends other values
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.chicken_batches (id, batch_code, bought_on, qty, price_each, created_at)
  values ('10000000-0000-0000-0000-000000000001', 'W1-12-2026', '2026-12-01', 100, 900, '2030-01-01');
reset role;
select pg_temp.check((select created_at < now() + interval '1 minute' from public.chicken_batches where batch_code = 'W1-12-2026'), 'future created_at is replaced by now()');
select pg_temp.check((select created_by = '00000000-0000-0000-0000-00000000000b' from public.chicken_batches where batch_code = 'W1-12-2026'), 'created_by = the person signed in');

-- same id twice (offline entry sent again) is refused by the primary key
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  insert into public.chicken_batches (id, batch_code, bought_on, qty, price_each) values ('10000000-0000-0000-0000-000000000001', 'W2-12-2026', '2026-12-08', 1, 1);
  raise exception 'FAILED: duplicate id accepted';
exception when unique_violation then raise notice 'ok: duplicate id refused (offline resend is safe)';
end $$;

-- Bashir can change his own fresh entry; change is logged with him as the changer
update public.chicken_batches set qty = 120 where batch_code = 'W1-12-2026';
reset role;
select pg_temp.check((select count(*) = 1 from public.change_log where action = 'edit' and changed_by = '00000000-0000-0000-0000-00000000000b'), 'edit logged with changer');
-- make it 2 days old: Bashir can no longer change it, Aminu can
set session_replication_role = replica; -- skip triggers so the test can age the row
update public.chicken_batches set created_at = now() - interval '2 days';
set session_replication_role = origin;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update public.chicken_batches set qty = 130 where batch_code = 'W1-12-2026';
reset role;
select pg_temp.check((select qty = 120 from public.chicken_batches where batch_code = 'W1-12-2026'), 'worker cannot change entries older than 24h');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.chicken_batches set qty = 140, created_by = '00000000-0000-0000-0000-00000000000a' where batch_code = 'W1-12-2026';
reset role;
select pg_temp.check((select qty = 140 and created_by = '00000000-0000-0000-0000-00000000000b' from public.chicken_batches where batch_code = 'W1-12-2026'), 'owner can change; created_by cannot be rewritten');
select pg_temp.check((select (new_data->>'created_by') = '00000000-0000-0000-0000-00000000000b' from public.change_log order by id desc limit 1), 'change log shows the value actually saved');

-- worker cannot read the change log; owner can
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) = 0 from public.change_log), 'worker cannot read change log');
do $$ begin
  insert into public.change_log (table_name, action) values ('x', 'edit');
  raise exception 'FAILED: worker wrote to change_log';
exception when insufficient_privilege then raise notice 'ok: change_log is read-only';
end $$;
do $$ begin
  truncate public.chicken_sales;
  raise exception 'FAILED: truncate allowed';
exception when insufficient_privilege then raise notice 'ok: no truncate';
end $$;
-- worker cannot change staff
update public.profiles set role = 'owner' where email = 'bashir@test';
reset role;
select pg_temp.check((select role = 'worker' from public.profiles where email = 'bashir@test'), 'worker cannot make himself owner');

-- owner manages staff
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.profiles set active = true where email = 'random@test';
reset role;
select pg_temp.check((select active from public.profiles where email = 'random@test'), 'owner can give access');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  update public.profiles set active = false where email = 'aminu@test';
  raise exception 'FAILED: owner removed own access';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: cannot remove own access';
end $$;
update public.profiles set active = false where email = 'owner2@test';
reset role;
select pg_temp.check((select not active from public.profiles where email = 'owner2@test'), 'owner can remove another owner');
-- last owner protection (owner2 is removed, so Aminu is the last one): a direct admin change is still blocked
do $$ begin
  update public.profiles set role = 'worker' where email = 'aminu@test';
  raise exception 'FAILED: last owner demoted';
exception when raise_exception then
  if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: last owner cannot be removed';
end $$;

-- removed person sees nothing
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) = 0 from public.chicken_batches), 'removed staff see no records');
select pg_temp.check((select count(*) = 1 from public.profiles), 'removed staff can still read their own profile (to see "Access removed")');
do $$ begin
  insert into public.goat_records (record_on, record_type, qty) values ('2026-12-01', 'birth', 1);
  raise exception 'FAILED: removed staff inserted';
exception when insufficient_privilege then raise notice 'ok: removed staff cannot record';
end $$;
reset role;

-- signed-out visitors get nothing
set role anon;
do $$ begin
  perform 1 from public.chicken_batches limit 1;
  raise exception 'FAILED: anon read records';
exception when insufficient_privilege then raise notice 'ok: signed-out visitors blocked';
end $$;
reset role;

-- 0003: goat gender must add up; older entries may have none
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.goat_records (record_on, record_type, qty) values ('2026-12-01', 'starting_count', 4);
insert into public.goat_records (record_on, record_type, qty, males, females, mothers) values ('2026-12-02', 'birth', 3, 1, 2, 2);
do $$ begin
  insert into public.goat_records (record_on, record_type, qty, males, females) values ('2026-12-03', 'sold', 3, 1, 1);
  raise exception 'FAILED: gender not adding up was accepted';
exception when check_violation then raise notice 'ok: male + female must equal the total';
end $$;
do $$ begin
  insert into public.goat_records (record_on, record_type, qty, males) values ('2026-12-03', 'sold', 1, 1);
  raise exception 'FAILED: only one gender given was accepted';
exception when check_violation then raise notice 'ok: both genders or neither';
end $$;
-- 0003: feed/spending linked to a batch
insert into public.feed_purchases (bought_on, bags, price_per_bag, feed_type, batch_id) values ('2026-12-02', 2, 100, 'chicken_feed', '10000000-0000-0000-0000-000000000001');
do $$ begin
  insert into public.feed_purchases (bought_on, bags, price_per_bag, feed_type, batch_id) values ('2026-12-02', 2, 100, 'goat_feed', '10000000-0000-0000-0000-000000000001');
  raise exception 'FAILED: goat feed linked to a chicken batch';
exception when check_violation then raise notice 'ok: only chicken feed can be linked to a batch';
end $$;
do $$ begin
  insert into public.misc_expenses (spent_on, category, for_animal, amount, batch_id) values ('2026-12-02', 'medicine', 'goats', 100, '10000000-0000-0000-0000-000000000001');
  raise exception 'FAILED: goat spending linked to a chicken batch';
exception when check_violation then raise notice 'ok: only chicken spending can be linked to a batch';
end $$;
reset role;
do $$ begin
  delete from public.chicken_batches where id = '10000000-0000-0000-0000-000000000001';
  raise exception 'FAILED: batch with linked feed deleted';
exception when foreign_key_violation then raise notice 'ok: a batch with linked feed cannot be deleted';
end $$;
select pg_temp.check((select count(*) = 1 from public.feed_purchases where batch_id is not null), 'feed linked to its batch');

-- 0004: sheep (same rules as goats), sheep feed, transport
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.sheep_records (id, record_on, record_type, qty, males, females, created_by, created_at)
  values ('30000000-0000-0000-0000-000000000001', '2026-12-20', 'starting_count', 5, 2, 3, '00000000-0000-0000-0000-00000000000a', '2030-01-01');
reset role;
select pg_temp.check((select created_by = '00000000-0000-0000-0000-00000000000b' and created_at < now() + interval '1 minute' from public.sheep_records), 'sheep: server stamps who and when');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  insert into public.sheep_records (record_on, record_type, qty, males, females) values ('2026-12-21', 'sold', 3, 1, 1);
  raise exception 'FAILED: sheep gender not adding up was accepted';
exception when check_violation then raise notice 'ok: sheep male + female must equal the total';
end $$;
do $$ begin
  insert into public.sheep_records (record_on, record_type, qty) values ('2026-12-21', 'shorn', 1);
  raise exception 'FAILED: unknown sheep event accepted';
exception when check_violation then raise notice 'ok: sheep events limited to the five kinds';
end $$;
update public.sheep_records set qty = 6, females = 4 where id = '30000000-0000-0000-0000-000000000001';
insert into public.feed_purchases (bought_on, bags, price_per_bag, feed_type) values ('2026-12-21', 1, 14000, 'sheep_feed');
insert into public.misc_expenses (spent_on, category, for_animal, amount) values ('2026-12-21', 'transport', 'sheep', 12000);
insert into public.misc_expenses (spent_on, category, for_animal, amount) values ('2026-12-21', 'transport', 'general', 8000);
do $$ begin
  insert into public.feed_purchases (bought_on, bags, price_per_bag, feed_type, batch_id) values ('2026-12-21', 1, 100, 'sheep_feed', '10000000-0000-0000-0000-000000000001');
  raise exception 'FAILED: sheep feed linked to a chicken batch';
exception when check_violation then raise notice 'ok: sheep feed cannot be linked to a chicken batch';
end $$;
do $$ begin
  insert into public.misc_expenses (spent_on, category, for_animal, amount) values ('2026-12-21', 'fuel', 'general', 1);
  raise exception 'FAILED: unknown spending category accepted';
exception when check_violation then raise notice 'ok: spending categories still limited';
end $$;
reset role;
select pg_temp.check((select count(*) = 1 from public.change_log where table_name = 'sheep_records' and action = 'edit'), 'sheep: edits are logged');
select pg_temp.check((select count(*) = 1 from public.feed_purchases where feed_type = 'sheep_feed'), 'sheep feed saved');
select pg_temp.check((select count(*) = 2 from public.misc_expenses where category = 'transport'), 'transport saved (for sheep and whole farm)');
set session_replication_role = replica;
update public.sheep_records set created_at = now() - interval '2 days';
set session_replication_role = origin;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update public.sheep_records set notes = 'late' where id = '30000000-0000-0000-0000-000000000001';
delete from public.sheep_records where id = '30000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.check((select count(*) = 1 and bool_and(notes is null) from public.sheep_records), 'sheep: worker cannot change or delete after 24h');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
delete from public.sheep_records where id = '30000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.check((select count(*) = 0 from public.sheep_records), 'sheep: owner can delete');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) = 0 from public.sheep_records), 'sheep: removed staff see nothing');
reset role;
set role anon;
do $$ begin
  perform 1 from public.sheep_records limit 1;
  raise exception 'FAILED: anon read sheep';
exception when insufficient_privilege then raise notice 'ok: signed-out visitors blocked from sheep';
end $$;
reset role;

select 'ALL DATABASE CHECKS PASSED' as result;
