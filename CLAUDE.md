# CLAUDE.md — read this first

Instructions for any Claude (or developer) working on this repo. Keep it short and current: update it in the same change as anything it describes.

## What this is

Grain-Graze farm records app for **Grain-Graze Agricultural & Consultancy LTD** (chickens and goats, Kaduna, Nigeria). Built and maintained by **Laive AI** (hassan@laiveai.com).

- Live at **https://www.graingraze.org** (Vercel, deploys from GitHub). Database: Supabase project **"Grain-Graze Pro"** (renamed from "Grain-Graze Free") in the **LaiveAI** org (PRO plan).
- Version 2.4 (25 Dec 2026): sheep, sheep feed, Transport spending, header fix for big iPhones. Before that 2.1 (Laive AI calls it v2.3): batch tracking, goat gender, Excel export. See `CHANGELOG.md`.
- People: **Aminu** (owner) sees the dashboard; **Bashir** (worker) records. Owners can switch to "Record view". More workers are added from the **Staff** tab.
- Users are farm staff, not technical. All words on screen are plain English: no jargon ("sync", "record type", "entity").

## Hard rules

1. **No build step and no outside libraries** in the app. Plain HTML, CSS, JavaScript modules. Vercel serves the folder as-is. (Test tools in `tests/` may use Node, Python, Playwright, Postgres.)
2. **Look and feel = Design System A "Fresh & Trusted Farm".** Colours and sizes are CSS variables at the top of `styles.css`. Chicken = yellow, goat = brown, sheep = slate blue-grey, profit = green ▲, loss = red ▼, always with the word. Don't restyle without being asked.
3. **Never put a secret key in the app.** `config.js` holds only the Supabase URL and the *publishable/anon* key. Anything needing the secret (service role) key goes in an Edge Function (`supabase/functions/`).
4. **Every rule exists twice:** in the app (to show the right buttons and messages: `js/core/rules.js`, `js/core/kinds.js`) and in the database (to enforce it: `supabase/migrations/`). Change both, and add a test.
5. **Database changes = a new numbered file** in `supabase/migrations/` (`0003_…sql`). Never edit an applied migration. Make it safe to re-run. Test with `bash tests/db/run.sh` before applying.
6. **Escape everything** put into HTML with `esc()` (`js/core/format.js`). Screens are built from template strings.
7. **Offline:** new entries must still work with no signal (outbox in `js/data/repo.js`). Screens never call the backend directly; they go through `repo`.
8. **Bump `CACHE` in `sw.js`** and list any new file in `SHELL` when files are added or renamed, or phones keep old copies.
9. Before saying a change is done: `bash tests/run_all.sh` passes (unit + database + end-to-end).
10. Record what you did in `CHANGELOG.md`, and any design choice in `docs/DECISIONS.md`.

## Where things are

| Need to… | Go to |
|---|---|
| Understand how the parts fit | `docs/ARCHITECTURE.md` |
| Add a new kind of record (e.g. eggs) | `docs/ARCHITECTURE.md` → "Adding a new kind of record" |
| Change a sum (profit, goats now…) | `js/core/calc.js` + `tests/unit/calc.test.js` |
| Change who may do what | `js/core/rules.js` + a new migration + `tests/db/policies_test.sql` |
| Change a form or a validation | `js/core/kinds.js` |
| Change the Excel export | `js/core/report.js` (content), `js/core/xlsx.js` (file format), `js/ui/export.js` (screen) |
| Change batch tracking | `js/ui/batch.js` + `calc.batchSummary` / `calc.aliveSeries` |
| Change goats or sheep (both) | `herdKind()` in `js/core/kinds.js`, `calc.herdSummary` / `calc.herdGenders`, `herds()` in `js/views/owner.js` |
| Change the database | `supabase/migrations/` (new file) — see `supabase/README.md` |
| Know why something is the way it is | `docs/DECISIONS.md` |
| See what changed when | `CHANGELOG.md` |

## Running it locally

```bash
python3 -m http.server 8000     # then open http://localhost:8000 (demo mode while config.js is blank)
bash tests/run_all.sh           # all checks
```

## Open items / known limits

- v2.4 needs `supabase/paste/2026-12-25_v2.4_database_update.sql` run on live **before** the app upload (until then the app still opens, with no sheep; saving sheep, sheep feed or transport fails).
- Live database: the Supabase connector in Claude is linked only to the organisation holding "Whatsapp Sales Automation Project", not the one holding Grain-Graze Pro. Until that's fixed, database updates go as a paste-in file (`supabase/paste/`).

- Edits and deletes of entries that were already sent need signal (only *new* entries are kept offline).
- Password-reset emails use Supabase's built-in email sender, which has a low hourly limit. Owners can instead set a new password for staff from the Staff tab.
- The "staff" Edge Function must be deployed for Add a worker / Set a new password to work in live mode (`supabase/README.md`).
