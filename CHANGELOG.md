# Changelog

Newest first. Dates are when the change was made; "Deployed" is filled in when it goes live.

## 2.0.0 — 2026-12-11 (QA and restructure)

**New**
- Offline saving: new entries made with no signal are kept on the phone (with their photo), shown as "Waiting to send", and sent by themselves when signal returns. Unsent entries can be changed or deleted. Entries the server refuses show "Not sent" with the reason.
- Opens with no signal: shows the records saved on the phone the last time it loaded, with a banner saying so.
- Staff tab for owners: add a worker or owner (with a first password), make someone an owner or worker, remove or give back access, set a new password. Needs the "staff" Edge Function.
- "Access removed" screen for people whose access was removed.

**Fixed**
- With no signal and an expired login token, the app signed the person out. It now keeps them signed in.
- Several requests at once could each try to refresh the login token; Supabase allows each refresh token once, so this could sign people out at random. Now one refresh at a time.
- A worker could send a future `created_at` and keep the right to edit an entry past 24 hours. The database now sets who/when itself.
- The change history could show a value that was then overwritten (two triggers ran in name order). Now one trigger.
- "You've recorded N things today" used the UTC date, so entries made between midnight and 1 am (Nigeria) counted for the wrong day.
- Goat birth check allowed more mothers than goats when changing a birth entry.
- On phones in live mode, the header (logo + Record view + Password + Sign out) didn't fit and hid the Grain-Graze name. "Change password" is now at the bottom of the screen on phones.
- Expired password-link errors were handled in two places; one copy never ran. Now one place.
- App users had TRUNCATE rights on tables (bypasses row rules) and could write to the change log; removed.

**Changed (no visible difference)**
- `app.js` / `db.js` / `calc.js` split into modules under `js/` (core, data, ui, views). Duplicated code removed: one period/sum helper for every total, one "who may change" rule shared by demo and live, one header/badge/KPI helper each, one action registry instead of a 50-line switch.
- Database: `supabase/schema.sql` replaced by numbered migrations (`0001_baseline`, `0002_v2_hardening_staff`). Policies rewritten in the faster form Supabase recommends; indexes added for batch look-ups, entry lists and the change history.
- Tests added: unit (sums and rules), database (migrations + security), end-to-end (browser + fake Supabase).
- Docs added: `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, this changelog.

Screens are pixel-identical to 1.x in demo mode, apart from the new Staff tab.

## 1.x — 2026-12-01 to 2026-12-10

First release: recording for chickens (batches, sales, deaths), feed (chicken/goat), other spending, goats; owner dashboard with Week/Month/All time, chickens vs goats, profit chart, batches, spending, entries and change history; receipt photos; Design System A; install as a phone app; live at www.graingraze.org.
