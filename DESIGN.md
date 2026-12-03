# Design

Najaf Transport is an operations tool for one desk, used through the working day on a laptop and a phone. It has
the same look and motion as Karbala Transport, recoloured from maroon to a dark green: the Faiz-e-Husaini seal and
the arabesque scroll band, both drawn in dark green on white.

## Colour

| Token | Hex | Use |
| --- | --- | --- |
| brand | `#1e5a3c` | brand, primary actions, selection, the booked seal, the band, the day header |
| brand-deep | `#143f29` | primary hover |
| brand-soft / tint | `#e4f1e9` / `#f3f9f5` | selected tab, open rows, "Add vehicle" |
| rail | `#0e3020` | the side rail |
| ground / surface | `#f7f9f8` / `#ffffff` | page / lists and panels |
| money | `#7a5710` | IQD amounts only |
| arr / dep / atr / sub / pri | `#1b6b68` / `#2f5194` / `#5f6f17` / `#8a5413` / `#5b4a8f` | section marks |
| warn / ok / danger | `#9a5800` / `#1d6f47` / `#b3261e` | needs a flight time, synced, errors |
| wa | `#1c7c54` | WhatsApp actions |

The accounts ledger keeps the red header row of the Karbala format.

## Type

Readex Pro for everything, Arabic and Latin, 300–700. Numerals are tabular. Times are set large with a small AM/PM.

## Layout

- **Sign-in**: the seal and band on dark green, NKERP user name and password, language switch.
- **Rail** (252px): the seal, the sections (Day plan, Arrivals & departures, Atraaf, Najaf ⇄ Karbala, Private,
  Wajba, Maintenance & files, Lists, Accounts) with a gliding white marker, the NKERP sync card, activity, language,
  settings and sign-out, and who is signed in.
- **Day header**: the day, live counts, WhatsApp, the date ribbon and the job strip, with the band drifting below.
- **Board**: full-height lanes that scroll on their own. Lists, Maintenance & files and Accounts use a framed
  header with tabs instead of the date ribbon.
- **Inspector**: the selected job (facts, seats bar, tours with hotels or the Atraf list, vehicles, editor), or the
  day summary with the KGS staff WhatsApp preview. Under 1360px a drawer, under 640px a bottom sheet; under 1080px
  the rail becomes a top bar and a scrollable bottom tab bar.

## Shape and motion

Unchanged from Karbala Transport: radii 10 / 12 / 15 / 18, cards lift with a tone wash, the date slides in with
blur, counters roll, lanes and cards arrive in a stagger, the inspector blurs in, tab changes use a view
transition, and a booked job gets the seal stamped on. Reduced motion removes movement and keeps state changes.
