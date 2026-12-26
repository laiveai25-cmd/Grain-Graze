# Grain-Graze Agricultural & Consultancy LTD — farm records app

A phone app (PWA) for Bashir to record chickens, goats, sheep, feed and spending, and a dashboard for Aminu to see everything. Built by Laive AI.

No build step and no outside libraries: plain HTML, CSS and JavaScript modules. Hosted on Vercel, data in Supabase. Version 2.4 (see `CHANGELOG.md`).

## Look and feel

The app uses **Design System A: Fresh & Trusted Farm** (green-led, soft rounded shapes, filled illustrations). Colours, corner sizes and spacing in `styles.css` are copied from that system's tokens. Chickens, goats, sheep, profit and loss always use the shared meaning colours, and profit/loss always shows ▲/▼ and the word.

Fonts are Fraunces (headings) and Nunito Sans (text), loaded from Google Fonts without blocking the page. With no internet the app falls back to Georgia and the phone's own sans font, and keeps working.

What Bashir gets: brand illustrations on every button and entry, +/− buttons on counts, Today/Yesterday date buttons, the last price used filled in for him (per entry type, and per goat or sheep event), and "Save & record another" for several sales in a row.

What Aminu gets: Week (Monday to Sunday), Month and All time views; chickens, goats and sheep money in, money out and profit, with whole-farm costs on their own line; a profit chart with a bar for each; bottom tabs on a phone and a side menu on a laptop.

## Files

| Path | What it does |
|---|---|
| `index.html`, `styles.css` | Page shell and look and feel |
| `config.js` | Supabase address + publishable key. Blank = demo mode |
| `js/` | The app, in small modules: `core/` (sums, rules, what can be recorded), `data/` (Supabase, demo, offline storage), `ui/` (form, sheets, chart), `views/` (screens) |
| `sw.js`, `manifest.webmanifest`, `icon*` | Makes it installable and lets it open with no signal |
| `illus/`, `brand/` | Brand illustrations and logo files |
| `supabase/` | Database migrations and the "staff" Edge Function — see `supabase/README.md` |
| `tests/` | Automated checks — `bash tests/run_all.sh` |
| `CLAUDE.md`, `docs/`, `CHANGELOG.md` | How it's built, why, and what changed (read `CLAUDE.md` first) |

## Going live (dashboard only, no terminal)

1. **Supabase project** in a region near Nigeria (e.g. Frankfurt).
2. **Database:** SQL Editor → run each file in `supabase/migrations/` in number order.
3. **Staff function:** Edge Functions → deploy `supabase/functions/staff/index.ts` as `staff` (see `supabase/README.md`).
4. **Auth settings:** turn off "Allow new users to sign up"; Site URL = `https://www.graingraze.org` and the redirect URLs in `supabase/README.md`.
5. **First owner:** Authentication → Users → Add user (Auto confirm). Then in SQL Editor: `update public.profiles set role = 'owner', active = true, full_name = 'Aminu' where email = '…';`
6. **Everyone else:** the owner adds them in the app → Staff → Add a worker.
7. **Uploading to GitHub in a browser:** drag whole **folders** (e.g. `js`) onto the upload page, or use github.dev (press `.` on the repo page). Choosing files with the file picker puts every file in the top folder and the app won't start.
8. **Connect the app:** Project Settings → API → copy the Project URL and the publishable (anon) key into `config.js`, push to GitHub; Vercel redeploys.
9. **Phones:** see the Support Guide (Android: Chrome → ⋮ → Add to Home screen; iPhone: Safari → Share → Add to Home Screen).

## Rules built in

- Workers can record everything and change or delete **their own** entries for 24 hours. After that only an owner can.
- With no signal, new entries are kept on the phone and sent by themselves later ("Waiting to send").
- Owners manage who can use the app in the Staff tab. Removed people keep their past entries but see nothing.
- Aminu can record, change and delete anything. Every change and delete is kept in the Change history (All entries tab).
- Batch ID is made automatically from the date bought: `W{week of month}-{MM}-{YYYY}` (days 1–7 = W1, 8–14 = W2 … 29–31 = W5). Only one batch per week.
- Can't sell or record deaths of more chickens than are alive in that batch, or more goats (or sheep) than are on the farm, by gender.
- Receipt photos are shrunk on the phone before upload (saves data) and stored privately; only signed-in users can view them.

## How the numbers are worked out

- **Batch profit/loss** = chicken sales from that batch − (chicks bought × price each).
- **Chickens alive** = bought − sold − died, across all batches.
- **Goats alive now** (and **Sheep alive now**) = starting count + born + bought − died − sold.
- **Monthly money in** = chicken sales + goat sales + sheep sales in that month.
- **Monthly money out** = chicks bought + chicken, goat and sheep feed + medicine + light bulbs + electricity + transport + other + goats and sheep bought in that month.
- **Monthly profit/loss** = money in − money out. Counted on the day money moved.

## Demo mode

With `config.js` blank, the login screen offers "Open as Bashir" / "Open as Aminu" with sample data saved only on that phone. Use it to show Aminu the app before going live.
