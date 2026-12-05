# Grain-Graze Agricultural & Consultancy LTD — farm records app

A phone app (PWA) for Bashir to record chickens, goats, feed and spending, and a dashboard for Aminu to see everything. Built by Laive AI.

No build step and no outside libraries: plain HTML, CSS and JavaScript. Hosted on Vercel, data in Supabase.

## Look and feel

The app uses **Design System A: Fresh & Trusted Farm** (green-led, soft rounded shapes, filled illustrations). Colours, corner sizes and spacing in `styles.css` are copied from that system's tokens. Chickens, goats, profit and loss always use the shared meaning colours, and profit/loss always shows ▲/▼ and the word.

Fonts are Fraunces (headings) and Nunito Sans (text), loaded from Google Fonts without blocking the page. With no internet the app falls back to Georgia and the phone's own sans font, and keeps working.

What Bashir gets: brand illustrations on every button and entry, +/− buttons on counts, Today/Yesterday date buttons, the last price used filled in for him (per entry type, and per goat event), and "Save & record another" for several sales in a row.

What Aminu gets: Week (Monday to Sunday), Month and All time views; chickens vs goats money in, money out and profit, with whole-farm costs on their own line; a chickens-vs-goats profit chart; bottom tabs on a phone and a side menu on a laptop.

## Files

| File | What it does |
|---|---|
| index.html | Page shell |
| styles.css | Look and feel |
| config.js | Supabase address + public key. Blank = demo mode |
| calc.js | All the sums (batch profit, money in/out, goat count) |
| db.js | Talks to Supabase (or demo data on the phone) |
| app.js | Screens: login, Bashir's recording screens, Aminu's dashboard |
| sw.js, manifest.webmanifest, icon* | Makes it installable as a phone app |
| illus/ | Brand illustrations (chicken, chick, goat, feed sack, sale tag, receipt, feather, egg) |
| brand/ | The redrawn Grain-Graze logo files |
| supabase/schema.sql | Database tables, permissions, receipt storage |

## Going live (dashboard only, no terminal)

1. **Create the Supabase project.** supabase.com → New project → name `grain-graze`, region closest to Nigeria (e.g. eu-west / Frankfurt). Save the database password somewhere safe.
2. **Create the tables.** Supabase → SQL Editor → New query → paste all of `supabase/schema.sql` → Run. It should say "Success".
3. **Turn off public sign-up.** Authentication → Sign In / Providers → Email: keep enabled, turn **off** "Allow new users to sign up". Only Laive AI adds people.
4. **Set the site address.** Authentication → URL Configuration → Site URL = the Vercel app address (e.g. `https://grain-graze.vercel.app`). Add the same under Redirect URLs. This makes "Forgot password" emails work.
5. **Add the two logins.** Authentication → Users → Add user → Create new user (tick "Auto confirm"). One for Aminu, one for Bashir.
6. **Give Aminu owner access.** SQL Editor, run (with the real emails):
   ```sql
   update public.profiles set role = 'owner',  full_name = 'Aminu'  where email = 'aminu@example.com';
   update public.profiles set role = 'worker', full_name = 'Bashir' where email = 'bashir@example.com';
   ```
7. **Connect the app.** Supabase → Project Settings → API: copy the Project URL and the `anon` public key into `config.js`, then redeploy on Vercel.
8. **Install on the phones.** Open the app link in Chrome on Bashir's Android phone → menu ⋮ → "Add to Home screen" (or tap "Install app" in the header). On iPhone: Safari → Share → "Add to Home Screen".

## Rules built in

- Bashir can record everything and change or delete **his own** entries for 24 hours. After that only Aminu can.
- Aminu can record, change and delete anything. Every change and delete is kept in the Change history (All entries tab).
- Batch ID is made automatically from the date bought: `W{week of month}-{MM}-{YYYY}` (days 1–7 = W1, 8–14 = W2 … 29–31 = W5). Only one batch per week.
- Can't sell or record deaths of more chickens than are alive in that batch, or more goats than are on the farm.
- Receipt photos are shrunk on the phone before upload (saves data) and stored privately; only signed-in users can view them.

## How the numbers are worked out

- **Batch profit/loss** = chicken sales from that batch − (chicks bought × price each).
- **Chickens alive** = bought − sold − died, across all batches.
- **Goats now** = starting count + kids born + bought − died − sold.
- **Monthly money in** = chicken sales + goat sales in that month.
- **Monthly money out** = chicks bought + feed + medicine + light bulbs + electricity + other + goats bought in that month.
- **Monthly profit/loss** = money in − money out. Counted on the day money moved.

## Demo mode

With `config.js` blank, the login screen offers "Open as Bashir" / "Open as Aminu" with sample data saved only on that phone. Use it to show Aminu the app before going live.
