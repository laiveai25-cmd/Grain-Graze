# Decision log

Why things are the way they are. Newest first. Add an entry whenever a choice could reasonably have gone another way.

| Date | Decision | Why | Alternatives turned down |
|---|---|---|---|
| 2026-12-25 | Sheep get **their own table** (`sheep_records`), a copy of goats | Same rules, no risk to goat records, simple sums; Aminu: "same as goats" | One `herd_records` table with an animal column (would mean moving live goat data) |
| 2026-12-25 | Goats and sheep share **one record definition** (`herdKind()`) and one set of sums | Only the words differ (kids/lambs, goats/ewes); no duplicated rules | Copy-paste the goat kind |
| 2026-12-25 | Owner menu: **one "Goats & Sheep" tab with a switch** | Keeps 6 tabs, which fit a phone; Aminu's choice | A 7th "Sheep" tab |
| 2026-12-25 | Record screen: **7th button "Sheep"**; Other spending takes a full row on phones | Goats and Sheep side by side; Aminu's choice | A Goats/Sheep choice inside one button |
| 2026-12-25 | **Separate "Sheep feed"** type | Money per animal stays exact | Count sheep feed as goat feed |
| 2026-12-25 | Sheep colour **slate blue-grey** `#4E6E8E` | Aminu's choice; tuned slightly bluer than first proposed so sheep and goat bars are easy to tell apart (colour check) | Light grey (too close to "no data") |
| 2026-12-25 | Header gives way **step by step by width** (brand text first, then name, Password, small line) | Phones from 320 to 440 px wide all fit; 420 px was not enough for big iPhones | One breakpoint; an account menu |
| 2026-12-25 | The database update **finds the old choice rules by what they check**, not by name | The live database was first set up by hand, so the rule names may differ | Drop by the default name only (could leave the old rule in place and block "Sheep feed") |
| 2026-12-16 | Goat gender recorded as **two counts (male, female)** per entry, both required | One entry often covers several goats (a litter, a sale); Aminu chose this | One gender per entry; gender only for single goats |
| 2026-12-16 | Older goat entries stay **"not recorded"** and count as either gender in checks | No guessing; owners can fix entries one by one | Force a recount; block until fixed |
| 2026-12-16 | Feed/spending **linked to a batch by choice** ("For which batch?", optional) | Batch profit with real costs, no guessing | Share feed across live batches by date (an estimate); keep batch profit = sales − chicks |
| 2026-12-16 | Excel file **built by hand** (ZIP + XML in `js/core/xlsx.js`) | The no-libraries rule; Excel needs nothing more than stored ZIP + inline strings | A spreadsheet library; CSV files (no formatting, several files) |
| 2026-12-16 | Export is built **on the phone** from the records already loaded | Works offline; no server code to maintain | A server-side export function |
| 2026-12-16 | Receipt links in the export last **7 days** | Long enough to use the file, short enough that a forwarded file stops exposing photos | Permanent public links (the bucket must stay private) |
| 2026-12-11 | Owners add staff with a **first password they hand over**, not an email invite | Supabase's built-in email sender has a low hourly limit and may not reach staff inboxes; workers may not use email. A password can be read out over the phone | Email invites (needs a custom email sender); self sign-up with approval (strangers could create logins) |
| 2026-12-11 | New logins made outside the app start with **no access** | Stops a login created by mistake (or by sign-up, if ever turned on) from seeing farm records | Default to worker (v1 behaviour) |
| 2026-12-11 | Role/access for staff-made logins comes from **app_metadata**, not user_metadata | Only the secret key can set app_metadata; a person signing up could set their own user_metadata to "owner" | Trust user_metadata |
| 2026-12-11 | **Offline: only new entries** are kept and sent later; edits/deletes of sent entries need signal | New entries are what happens in the field; offline edits of shared records can clash with an owner's edit | Full two-way offline sync (much more complex, needs conflict rules) |
| 2026-12-11 | Offline entries get their **id on the phone** (UUID) | Makes resending safe: the second send is refused as "already exists" and treated as done | Server-made ids (a lost reply would create duplicates) |
| 2026-12-11 | Server sets `created_by` / `created_at` on insert (trigger) | The 24-hour edit window is based on `created_at`; a phone could otherwise send a future date and keep editing forever | Trust the phone's values |
| 2026-12-11 | Code split into **ES modules, still no build step** | Easier to grow and to test; Vercel and phones load modules natively | Framework + build (React etc.): heavier, breaks the no-dependency rule |
| 2026-12-11 | Database changes as **numbered migrations** (`supabase/migrations/`) | Any project can be rebuilt from zero; history is readable; the connector records what was applied | One big `schema.sql` re-run each time (v1) |
| 2026-12-11 | Staff tab added as a 6th tab in the owner menu | Owners need it rarely but must find it; fits on a 390 px phone | Hidden settings menu |
| 2026-12-11 | On phones, **Change password** moved to the bottom of the screen | In live mode the header (logo + Record view + Password + Sign out) didn't fit a phone and hid the name | Account menu (changes the header the support guide shows) |
| 2026-12 (v1) | Feed must be **Chicken feed or Goat feed** | Money per animal needs to know which animals the feed was for | Optional / "general" feed |
| 2026-12 (v1) | Batch ID = `W{week of month}-{MM}-{YYYY}`, one batch per week | Matches how the farm already names batches | Free text |
| 2026-12 (v1) | Money counted on the day it moved (cash view) | Simple for the owner to check against cash | Spreading chick/feed cost over a batch's life |
| 2026-12 (v1) | Whole-farm costs (e.g. electricity) are never split between animals | Any split would be a guess | Split by headcount |
