# Najaf Transport

One place for the Najaf transport desk: every arrival, departure, Atraaf (Hannana and Rushaid), Najaf → Karbala and
Karbala → Najaf run and private booking, the vehicles, drivers and bags pick-up/drop booked for each, wajba stock,
car maintenance and files, WhatsApp messages for drivers, KGS staff and zaereen, and the accounts sheet with
voucher numbers (the Karbala format), printed as a PDF or downloaded for Excel.

**App:** https://najaf-desk.tmoosabhoy6.workers.dev (the Worker `najaf-desk`; `najaf-transport` is the earlier, separate Najaf app)

## Locked: sign in with NKERP

The whole site is behind a sign-in. The desk signs in with their own **NKERP user name and password**: the Worker
checks them against NKERP and, if NKERP accepts them, opens a 14-day session (an HttpOnly cookie). The last NKERP
login that worked is kept (sealed with `APP_SECRET`) and used for the every-minute sync, so there is no separate
NKERP secret to set. If NKERP stops accepting it (a changed password), the sync waits for the next sign-in.

- `ALLOWED_LOGINS` (optional): a comma-separated list of NKERP user names allowed in. Empty = any NKERP user.
- `APP_LOGINS` (optional): app-only logins for people who have no NKERP account, as
  `id:password:Name,id2:password2:Name 2`. They open the app but are never used for the NKERP sync.
- Eight wrong passwords from one address in 15 minutes locks that address out for the rest of the window.

## Everything is typed by the desk

All lists start empty and are filled under **Lists** (one row at a time, or pasted straight from Excel):

| List | Columns |
| --- | --- |
| Vehicles | name, Arabic, size / type, seats, cost per trip, nida |
| Drivers | name, Arabic, phone, car, note |
| Routes & prices | code, name, Arabic, and a price per vehicle (blank = the vehicle's cost) |
| Hotels | name, Arabic, area, phone, map link, note |
| KGS staff | name, role, phone (for the staff WhatsApp) |
| Wajba items | name, Arabic, unit |

Routes change often, so the route on a booking is also free text (with the list as suggestions).

**Price list.** The vehicles (Coaster, Taxi, Carnival, Starex, Bus), the Faiz Husaini private cars (Carnival 7 seats,
Blazer 5, Land Cruiser 4, Pickup white, Pickup red) and the route prices from the price list (`shared/pricelist.ts`)
are added to these lists once, when the new version first runs. A vehicle or route the desk already typed is kept as
it is; only the prices it lacks are filled in. Route codes match the ones the app gives each job: `HANNANA` (Atraaf 1),
`RUSHAID` (Atraaf 2), `KUFA`, `N-K` (Najaf → Karbala, one way), `N-K-N` (Karbala return), `N-NA-N` / `N-NA` (Najaf airport
pick-up / drop), `N-BA-N` / `N-BA` (Baghdad airport pick-up / drop). Karbala → Najaf (`K-N`) has no list price for now and is typed on the line. Change anything
afterwards under Lists.

## What each screen does

- **Day plan / Arrivals & departures**: NKERP arrivals and departures for the Najaf sub-venue, consolidated per
  flight. Each job has a hotel per tour (for bags pick-up and drop) and vehicle lines; a line can be marked as a
  **bags** vehicle with its hotel and time (bags lines don't count as passenger seats).
- **Atraaf**: Atraaf 1 (Hannaanah) and Atraaf 2 (Moulana Rushaid) come **live from the NJF - 26 Google Sheet**
  (see below): tour, group, leader, pax and start time, every minute. The desk types only **not going** (and the
  hotels); seats needed = pax − not going. A day with nothing on the Sheet can still be set up by hand.
- **Najaf ⇄ Karbala**: NKERP sub-venue transfers, counted separately: Najaf → Karbala and Karbala → Najaf
  (e.g. 100 going to Karbala and 70 coming back on the same day). One run each way per day: **to Karbala leaves at 10:30 AM**, **from Karbala arrives
  at 9:30 AM** (sliders icon → change them).
- **Flight check**: every arrival and departure with a flight number has a **Check flight live** button that opens
  Google with the flight number and date already typed (one tap), and **Delayed? Type the new time** to move the job
  to the real time. Once an arrival's landing time has passed, the job turns amber ("Due 35 min ago: check it has
  really landed") so a stale "35 min late" in an airline app is not trusted. The day summary lists every flight of
  the day with the same button.
- **Private**: bookings typed by the desk.
- **Wajba**: **Open the wajba sheet** (the wajba Google Sheet, `WAJBA_SHEET_ID`), stock received, wajba given per group (by hand: not every group gets wajba, nor the same one), and the
  balance per item.
- **Maintenance & files**: a car maintenance log (date, car, work, km, cost, next due) and file storage (Excel,
  PDF, photos; up to 25 MB each), tagged by kind and car.
- **WhatsApp**: the vehicle order for drivers, the day plan for KGS staff (hotels, open jobs, wajba), and the car
  booking for the zaereen of a job, in Arabic or English, opened straight in WhatsApp for a chosen person.
- **Accounts**: DATE, GROUP, TOUR ID, ROUTE, VEHICLE, PAX, QTY, PRICE, AMOUNT, NIDA, VOUCHER NO., IQD, USD.
- **Search** (or press `/` anywhere): a tour by its ID, NKERP number, reference, group, leader, office or hotel,
  shown with every movement of its stay (arrival, Atraaf, Najaf ⇄ Karbala, private, departure) and whether each is
  booked; a booking by flight, route, driver, phone, vehicle, voucher or note. Every word typed must match. Click a
  movement to open it on its day. Searches the last 30 days and the days ahead by default (change the dates).

## What runs every minute

**NKERP** (read only): Transport → Arrivals, Departures and Sub-venue transfers for Najaf. Today to two days
ahead every minute, the rest of the next 10 days every 4–15 minutes, the past week every 6 hours. Nothing is ever
written to NKERP.

Departures leave Najaf a set number of hours before the flight: **8 hours** for Baghdad airport and **4 hours** for
Najaf airport by default (sliders icon → change them).

**NJF - 26** (read only, Google Sheets API): the Najaf Ziyarat schedule in the MEMS - DB workbook (`NJF_SHEET_ID`,
tab `NJF_TAB` in `wrangler.jsonc`). Every minute the app reads columns A:T, finds each date heading in column A and
the Atraaf 1 (L:O) and Atraaf 2 (Q:T) lists under their `Tour ID` headers, down to the next date heading, and the
start time in the Pax column of the row above (`12:00 AM`, blank or `#N/A` = not set: the day keeps its time, or
1:30 PM for Hannaanah and 8:00 AM for Moulana Rushaid). From a week back on, those lists replace the Atraaf days;
"not going" and hotels stay with their tour ID; a day gone from the Sheet goes too, unless vehicles are booked on it.
Changes show in Activity. **No setup is needed**: the workbook can be viewed by anyone with the link, so the app reads
the tab (`NJF_GID`) through that link. If the link sharing is ever turned off, set one of these secrets and the app
reads it with the Google Sheets API instead:

- `GOOGLE_SERVICE_ACCOUNT_JSON`: a service account the workbook is shared with (`ziyarat-sheets@ziyarat-scheduler…`
  already is), or
- `GOOGLE_API_KEY`: an API key with the Google Sheets API turned on.

The Google Sheet copy of the accounts is optional: set `SHEET_ID` (in `wrangler.jsonc`) and the
`GOOGLE_SERVICE_ACCOUNT_JSON` secret and the `Accounts` and `Bookings` tabs are rewritten on every change.

## Code

- `shared/`: lists and prices (`catalog.ts`), the Barnamaj logic (`barnamaj.ts`), accounts rows and CSV, WhatsApp
  messages.
- `worker/`: Cloudflare Worker + Durable Object (SQLite state and files, the cron, the API, sign-in), NKERP client,
  Google Sheets client, the NJF - 26 reader (`njf.ts`).
- `src/`: the React web app (English / Arabic), built into one HTML file the Worker serves.

## Deploy

```bash
npm install
npm test
npm run deploy
node scripts/deploy.mjs secret put APP_SECRET       # any long random string; seals the stored NKERP login
node scripts/deploy.mjs secret put ALLOWED_LOGINS   # optional
node scripts/deploy.mjs secret put APP_LOGINS       # optional
node scripts/deploy.mjs secret put GOOGLE_API_KEY   # optional (NJF - 26 is read by its share link without it)
```
