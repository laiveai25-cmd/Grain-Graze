# Architecture

Plain HTML/CSS/JavaScript modules, served as static files by Vercel. Data in Supabase (Postgres + Auth + Storage + one Edge Function). No build step.

```
Phone / laptop browser
 ├─ index.html ── config.js (Supabase URL + publishable key; blank = demo mode)
 │              └─ js/main.js  (start-up)
 │                   ├─ views/   screens: login, worker (record), owner (dashboard tabs), staff
 │                   ├─ ui/      shared pieces: form engine, sheets, chart, batch report, Excel export, header, actions, dom helpers
 │                   ├─ core/    pure logic, no DOM: calc (sums), kinds (what can be recorded), rules (who may do what), farm, format,
 │                   │           report (Excel content) + xlsx (writes the .xlsx file by hand)
 │                   └─ data/    repo (the one data door) → supabase.js (live) or demo.js (demo); idb.js (offline storage)
 ├─ sw.js  service worker: keeps the app files on the phone so it opens with no signal
 └─ IndexedDB "grain-graze": kv (last records loaded) + outbox (entries waiting to send, with photos)

Supabase
 ├─ Auth: email + password logins
 ├─ Postgres: profiles, chicken_batches, chicken_sales, chicken_deaths, feed_purchases, misc_expenses, goat_records, sheep_records, change_log
 │   row-level security decides who sees and changes what; triggers stamp who/when and keep the change log
 ├─ Storage: private "receipts" bucket (photos)
 └─ Edge Function "staff": add a login / set a password (needs the secret key, so it can't be in the app)
```

## Layers and the rule for each

| Folder | May use | Must not |
|---|---|---|
| `js/core/` | other `core` files only | touch the DOM, `localStorage`, the network |
| `js/data/` | `core` | build HTML |
| `js/ui/` | `core`, `data/repo.js`, `state.js` | call `supabase.js` or `demo.js` directly |
| `js/views/` | everything above | — |

`core/` is pure so the unit tests can run it in Node.

## How a screen is drawn

- `state.js` holds `S` (signed-in profile, people, `farm`, current tab and period). `render()` redraws the current screen; `reload()` fetches records again then redraws.
- Screens build HTML strings and set `innerHTML`. Every value from a person or the database goes through `esc()`.
- Buttons carry `data-act="name"`. Each module registers what its actions do with `on('name', fn)` (`ui/actions.js`). One document-level listener calls them. Add a new button = add an `on(...)` next to the screen that draws it.

## The data door (`js/data/repo.js`)

- `repo.load()` → `{ profile, people, data, fromCache }`. With no signal, it returns the copy saved on the phone the last time records loaded (IndexedDB `kv`, per person).
- `repo.save(table, row, { old, photo })` → `{ queued }`.
  - New entry: the app gives it an id (UUID), tries to send it; with no signal it goes to the **outbox** with its photo and shows as "Waiting to send".
  - Change to an unsent entry: updates the outbox item.
  - Change to a sent entry: sent straight away (needs signal).
- `repo.flush()` sends outbox items oldest first: photo first (saved back to the item so it's never uploaded twice), then the row. If the server says the id already exists, the item was sent before and the reply was lost: treated as sent. Any other refusal marks the item "Not sent" with the reason; the person can change or delete it. Runs on start, when signal returns, when the app comes back to the screen, every 60 s while items wait, and on "Send now".
- Outbox items belong to the person who made them (`by`), so a different person signing in on the same phone doesn't send someone else's entries.

## Backend contract (`supabase.js` and `demo.js` both provide)

`mode, session(), userId(), onAuth(cb), signIn, signOut, resetPassword, setPassword, profile(), profiles(), loadAll(), insert(t,row), update(t,id,patch), remove(t,id), changeLog(), prepareImage(file), uploadReceipt(blob), receiptUrl(path), updateProfile(id,patch), staffAction(body)` (+ `takeLinkError()` live, `demoUsers()`/`reset()` demo).

Live errors are `DbError` with `status`, `code` (Postgres code, e.g. `23505`) and `offline` (request never reached the server). Token refresh runs once at a time (Supabase refresh tokens are single-use). With no signal the session is kept, never signed out.

## Goats and sheep by gender (v2.1, sheep v2.4)

`goat_records.males` + `.females` = `qty` (database check). Both empty = entry from before v2.1 ("not recorded").
Sheep (`sheep_records`, v2.4) work the same way: both are made by `herdKind()` in `kinds.js` (only the words differ), and the dashboard's Goats & Sheep tab draws either with a switch (`S.herd`).
`calc.herdGenders()` works out goats (or sheep) alive now by gender: if more males (or females) left than were recorded arriving, the extra came out of the not-recorded goats. The form checks deaths/sales against that (`kinds.js` → `herdKind` → `validate`).

## Batch tracking and batch costs (v2.1)

Chicken feed and spending "for chickens" may carry `batch_id`. `calc.batchSummary(batch, sales, deaths, feed, misc)` subtracts linked feed/spending from batch profit; `calc.aliveSeries()` gives chickens alive after each event for the chart. The report is `ui/batch.js` → `batchReport(id)`, used on the Chickens tab and in the batch pop-up.

## Excel export (v2.1)

`ui/export.js` (the screen) → `core/report.js` (what goes in each sheet) → `core/xlsx.js` (writes the file: a stored ZIP of XML parts, inline strings, ₦ and date formats, hyperlinks). Record sheets are built from each kind's field list, so a new kind is exported automatically; a kind can add columns with `exportExtra` and rename a column with a field's `exportLabel`. Change history comes from `repo.changeLog({from, to})`, receipt links from `repo.receiptLinks(paths, seconds)` (one storage request per 100 photos).

## Adding a new kind of record

Example: eggs collected.

1. **Database:** new migration `supabase/migrations/0003_eggs.sql`: `create table public.egg_records (...)` with the standard columns (`id uuid default gen_random_uuid()`, `created_by uuid not null default auth.uid() references auth.users(id)`, `created_at timestamptz not null default now()`, `updated_at timestamptz`, `notes`, `receipt_path`). Then add the table to the loop that creates triggers (`trg_stamp`, `trg_log`), policies and grants — copy the block from `0002`.
2. **Tables list:** add the table name to `TABLES` in `js/core/farm.js`.
3. **Kind:** add an entry to `KINDS` in `js/core/kinds.js` (table, art, animal, label, button text, date field, fields, `validate`, `describe`). The form, entry list, entry details, change history, offline saving, "Save & record another" and the Excel export all work from this. Field types: `date`, `int` (1+), `count` (0+), `money`, `text`, `textarea`, `select`, `choice`, `batch`, `photo`, plus `info`/`total` display lines. Optional hooks: `derive` (fill computed columns before checks), `before` (tidy before saving), `exportExtra`.
4. **Sums:** if it involves money or counts on the dashboard, add them in `js/core/calc.js` with a unit test.
5. **Picture:** add `illus/<name>.svg` in the brand style (there is already `illus/egg.svg`) and list it in `sw.js`.
6. **Demo data:** add a few rows in `js/data/demo-seed.js` and the table in the mock (`tests/e2e/mock_supabase.py` → `TABLES`).
7. Run `bash tests/run_all.sh`, update `CHANGELOG.md`.

## Roles and access

| | Worker | Owner | No access (removed / not approved) |
|---|---|---|---|
| See records | ✓ | ✓ | — |
| Record | ✓ | ✓ | — |
| Change/delete own entries | 24 h | any time | — |
| Change/delete anyone's | — | ✓ | — |
| Dashboard, change history | — | ✓ | — |
| Staff tab | — | ✓ | — |

Database side: `is_member()` = active owner or worker; `is_owner()` = active owner. Logins created by the Staff tab get their role and access straight away (the Edge Function sets `app_metadata`). Logins made any other way (e.g. Supabase dashboard) start with **no access** until an owner gives it in the Staff tab. Nobody can change their own role/access, and the last owner can't be removed.

## Tests

| Command | What |
|---|---|
| `node --test tests/unit/*.test.js` | sums, form rules, access rules |
| `bash tests/db/run.sh` | applies every migration twice to a throwaway Postgres, then checks the security rules |
| `python3 tests/e2e/run_e2e.py` | real browser against a fake Supabase: sign-in, recording, offline saving, sending, staff, demo |
| `bash tests/run_all.sh` | all of the above |

## Adding a table later (v2.4 note)

A new table (like `sheep_records`) must be in `TABLES` (`js/core/farm.js`), the e2e mock (`tests/e2e/mock_supabase.py`) and a numbered migration. Also add it to `LATER_TABLES` in `js/data/supabase.js`, so that if the app is uploaded before the database update is run the table loads as empty instead of stopping the app.
