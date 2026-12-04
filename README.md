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

## What each screen does

- **Day plan / Arrivals & departures**: NKERP arrivals and departures for the Najaf sub-venue, consolidated per
  flight. Each job has a hotel per tour (for bags pick-up and drop) and vehicle lines; a line can be marked as a
  **bags** vehicle with its hotel and time (bags lines don't count as passenger seats).
- **Atraaf**: Atraaf Hannana and Atraaf Rushaid are set up by hand per day: tour, group, pax and **not going**.
  Seats needed = pax − not going, so changing "not going" resets the seats.
- **Najaf ⇄ Karbala**: NKERP sub-venue transfers, counted separately: Najaf → Karbala and Karbala → Najaf
  (e.g. 100 going to Karbala and 70 coming back on the same day). One run each way per day: **to Karbala leaves at 10:30 AM**, **from Karbala arrives
  at 9:30 AM** (sliders icon → change them).
- **Private**: bookings typed by the desk.
- **Wajba**: stock received, wajba given per group (by hand: not every group gets wajba, nor the same one), and the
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

The Google Sheet copy of the accounts is optional: set `SHEET_ID` (in `wrangler.jsonc`) and the
`GOOGLE_SERVICE_ACCOUNT_JSON` secret and the `Accounts` and `Bookings` tabs are rewritten on every change.

## Code

- `shared/`: lists and prices (`catalog.ts`), the Barnamaj logic (`barnamaj.ts`), accounts rows and CSV, WhatsApp
  messages.
- `worker/`: Cloudflare Worker + Durable Object (SQLite state and files, the cron, the API, sign-in), NKERP client,
  Google Sheets client.
- `src/`: the React web app (English / Arabic), built into one HTML file the Worker serves.

## Deploy

```bash
npm install
npm test
npm run deploy
node scripts/deploy.mjs secret put APP_SECRET       # any long random string; seals the stored NKERP login
node scripts/deploy.mjs secret put ALLOWED_LOGINS   # optional
```
