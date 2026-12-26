# Database (Supabase)

Project: **Grain-Graze Pro** (renamed from "Grain-Graze Free"; LaiveAI org). Everything the database needs is in this folder.

## Migrations

Run in number order. Each file is safe to re-run. **Never edit a file that has been applied; add the next number.**

| File | What | Applied to live |
|---|---|---|
| `migrations/0001_baseline.sql` | Tables, rules, triggers, receipt storage as of app v1 (2026-12-10) | yes (as the old schema.sql) |
| `migrations/0002_v2_hardening_staff.sql` | Access flag + staff management, server-set who/when, one change-log trigger, tighter grants, faster policies, indexes | yes (18 Dec 2026, paste file) |
| `migrations/0003_goat_gender_batch_costs.sql` | Goat males/females; feed and chicken spending linked to a batch | yes (18 Dec 2026, paste file) |
| `migrations/0004_sheep_transport.sql` | Sheep table (same rules as goats), "Sheep feed", spending for sheep, "Transport" | not yet — `paste/2026-12-25_v2.4_database_update.sql` |

**Paste-in files** (`paste/`): one file per app release that bundles the migrations it needs, safe to re-run, ending with a yes/no check table. `paste/2026-12-16_v2.1_database_update.sql` = 0002 + 0003 (run on live 18 Dec 2026, all checks yes). `paste/2026-12-25_v2.4_database_update.sql` = 0004. Update the table above to "yes (date)" once it has been run on live.

**New project from zero:** SQL Editor → run `0001`, then `0002`, … in order. Then deploy the Edge Function (below).

**Health check (read-only):** `audit.sql` lists tables, rules, grants, triggers, people and indexes so the live database can be compared with these files.

**Test before applying:** `bash tests/db/run.sh` (needs local Postgres) applies every file twice to a throwaway database and checks the security rules.

## Edge Function "staff"

`functions/staff/index.ts` lets an owner add logins and set passwords from the app's Staff tab. It uses the secret key that Supabase gives every function automatically (`SUPABASE_SERVICE_ROLE_KEY`); nothing to configure.

Deploy (any one):
- Supabase dashboard → Edge Functions → Deploy a new function → name it `staff` → paste `index.ts` → Deploy. Keep "Verify JWT" **on**.
- Supabase CLI: `supabase functions deploy staff`.
- Claude with the Supabase connector: "deploy the staff function".

## Auth settings to keep

- Authentication → Sign In / Providers → Email: **Allow new users to sign up = OFF** (staff are added from the app).
- Authentication → URL Configuration: Site URL `https://www.graingraze.org`; Redirect URLs `https://www.graingraze.org/**`, `https://graingraze.org/**`, `https://grain-graze.vercel.app/**`.

## Never

- Put the secret / service_role key in `config.js` or anywhere in the app.
- Delete rows by hand to "fix" numbers: change them in the app so the change history keeps a record.
