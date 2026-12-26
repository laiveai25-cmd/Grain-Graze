# Changelog

Newest first. Dates are when the change was made; "Deployed" is filled in when it goes live.
Laive AI's own release numbers are shown in brackets where they differ (the 2.1.0 release is "v2.3" for Laive AI).

## 2.4.0 — 2026-12-25 (requested by Aminu)

**New**
- **Sheep**, recorded exactly like goats: starting count, gave birth (how many ewes, male and female lambs), died, bought, sold; male/female required; the same checks (no more deaths or sales than sheep on the farm, by gender; mothers not more than the ewes). New table `sheep_records` with the same rules as goats.
- **Record screen:** a 7th button, **Sheep**. On phones "Other spending" takes a full row so Goats and Sheep sit side by side on the last row. Home shows "Sheep alive now" by gender next to goats.
- **Sheep feed** as a third feed type (money per animal). Spending can be "for Sheep".
- **Transport** under Other spending, with Medicine, Light bulbs, Electricity and Other (for which animals, date, amount, details optional, receipt).
- **Owner menu:** the Goats tab is now **Goats & Sheep**, with a Goats / Sheep switch at the top (the menu stays 6 tabs). Overview: "Sheep alive now" card, a Sheep money card, sheep bars in the profit chart, sheep feed/sheep bought/transport in "Where the money went". Spending tab: "On sheep" and "Transport" cards.
- **Excel export:** a Sheep sheet; the Summary adds sheep sales, sheep feed, sheep bought, transport, a sheep row in the animal split and a Sheep section by gender.
- Sheep colour: slate blue-grey (`--sheep #4E6E8E`, ink `#344C63`, tint `#E3EAF1`; contrast checked, AA). New drawing `illus/sheep.svg`.

**Fixed**
- **Header on big iPhones (iPhone 16 Pro Max, 440 px wide):** the name and the Password button stayed visible and pushed over the logo text. The header now gives way step by step (brand text shortens with "…", then the name, Password button and small line hide) at any width 320–760 px. Checked automatically at 9 widths.
- The profit chart's hidden screen-reader table made the Overview page wider than the phone (a sideways shift on iPhones). Fixed in `.sr-only`.
- If the app goes live before the database update, the missing sheep table loads as empty instead of stopping the app (`LATER_TABLES` in `js/data/supabase.js`).

**Code:** goats and sheep share one record definition (`herdKind()` in `js/core/kinds.js`) and one set of sums (`calc.herdSummary`, `calc.herdGenders`, renamed from goatSummary/goatGenders). Phone cache `grain-graze-v7`. Demo data includes sheep and transport (demo store v5).

**Database:** migration `0004_sheep_transport.sql`. For the live project, paste `supabase/paste/2026-12-25_v2.4_database_update.sql` (safe to re-run; it removes the old feed/spending choice rules whatever they are called and adds the new lists).

## 2.0.1 — 2026-12-11

- If the app's files can't load, the page now says "The app could not start" after 20 seconds instead of showing the loading logo for ever (`index.html`, flag set in `js/main.js`).
- Deploy note: the first v2.0 upload went through GitHub's file picker, which put every file in the top folder, so `js/main.js` returned 404. Upload folders by dragging them, or use github.dev (see README → Going live).

## 2.1.0 [v2.3] — 2026-12-16 (requested by Aminu)

**New**
- **Track a batch** (Chickens tab, top): pick any batch from a drop-down (active first, then finished) and see its whole life: bought, sold, died, alive, death rate, age; chicks, feed and spending, sales, profit or loss; a "chickens alive" chart; and a timeline of everything linked to it. Tapping a batch anywhere opens the same report.
- **Feed and spending linked to a batch:** Chicken feed and spending "for chickens" have an optional "For which batch?". Batch profit now = sales − chicks − linked feed − linked spending. Farm totals are unchanged.
- **Goat gender:** every goat entry asks how many male and how many female (kids born, died, bought, sold, starting count). Both are required; the total is worked out. Goats alive now, the Goats tab, entry lists and the Excel export show the split. Entries made before 2.1 show "gender not recorded" and still count; an owner can open one and add the gender.
- **Gender checks:** you can't record more males (or females) dying or sold than are on the farm; goats with no gender recorded can count as either. Mothers can't be more than the female goats.
- **Export to Excel** (owners; Overview and Entries pages): any date range or a quick pick (this week, this month, last month, this year, all time). One .xlsx file with a Summary (money, chickens vs goats, chickens, goats by gender, every batch), one sheet per kind of record, and the change history. Receipt photo links work for 7 days. Works with no signal too (without photo links).

**Changed**
- "Goats now" is now "Goats alive now" everywhere (Overview, Goats tab, worker home).
- A batch with feed or spending linked to it can't be deleted until those are changed or deleted (like sales and deaths).
- Batch table: new "Feed & other" column; footnote explains the new batch profit.

**Database:** migration `0003_goat_gender_batch_costs.sql`. For the live project, paste `supabase/paste/2026-12-16_v2.1_database_update.sql` (0002 + 0003, safe to re-run).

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
