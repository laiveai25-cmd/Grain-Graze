-- READ-ONLY health check of the live database. Changes nothing. Run in SQL Editor (or via the connector).
-- Compare the results with supabase/migrations/ to spot drift.

-- 1. Tables: row-level security on? how many rows?
select c.relname as table_name, c.relrowsecurity as rls_on, c.reltuples::bigint as approx_rows
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' order by 1;

-- 2. Policies
select tablename, policyname, cmd, roles::text, qual, with_check
from pg_policies where schemaname in ('public', 'storage') order by 1, 2;

-- 3. What signed-out (anon) and signed-in (authenticated) users may do, table by table
select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated')
group by 1, 2 order by 1, 2;

-- 4. Triggers on our tables
select event_object_table as table_name, trigger_name, action_timing, string_agg(event_manipulation, ',') as events, action_statement
from information_schema.triggers where event_object_schema = 'public'
group by 1, 2, 3, 5 order by 1, 2;

-- 5. Our functions: security definer? fixed search_path?
select p.proname, p.prosecdef as security_definer, p.proconfig as settings
from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' order by 1;

-- 6. Columns (spot missing/extra columns)
select table_name, string_agg(column_name || ':' || data_type || case when is_nullable = 'NO' then '!' else '' end, ', ' order by ordinal_position) as columns
from information_schema.columns where table_schema = 'public' group by 1 order by 1;

-- 7. People and roles (no passwords; emails only)
select p.email, p.full_name, p.role, to_jsonb(p) ? 'active' as has_active_column, u.last_sign_in_at
from public.profiles p left join auth.users u on u.id = p.id order by p.role, p.email;

-- 8. Logins with no profile (would see "Account not set up")
select u.email from auth.users u left join public.profiles p on p.id = u.id where p.id is null;

-- 9. Receipt storage bucket must be private
select id, public from storage.buckets;

-- 10. Indexes
select tablename, indexname from pg_indexes where schemaname = 'public' order by 1, 2;
