/** BA Baghdad airport, NA Najaf airport, SF Safwan border, OT anything else NKERP names. */
export type Port = 'BA' | 'NA' | 'SF' | 'OT';

/** One NKERP row for Najaf (arrival, departure or sub-venue transfer). Times are Iraq local "HH:MM". */
export interface TourRow {
  tourId: number;
  code: string;        // "3879" from NKERP/TOUR/2026/3879
  ref: string;
  office: string;
  group: string;       // Barnamaj group name: "FH MUMBAI", "Hakimi", "Al Husain"
  leader: string;
  pax: number;
  date: string;        // YYYY-MM-DD of the movement
  time: string;        // HH:MM
  flight: string;      // "G9 371", "NA" for no flight
  port: Port;
  transport: boolean;
  notGoing?: number;   // Atraf: pax of this tour who are not going (their seats are freed)
}

/**
 * arrival / departure: NKERP flights into and out of Najaf.
 * atrafH / atrafR: Atraaf Hannana and Atraaf Rushaid, typed in the app.
 * nk: Najaf → Karbala, kn: Karbala → Najaf (NKERP sub-venue transfers, counted separately).
 * private: typed bookings.
 */
export type JobType = 'arrival' | 'departure' | 'atrafH' | 'atrafR' | 'nk' | 'kn' | 'private';
export type Section = 'airport' | 'atraf' | 'subvenue' | 'private';

/** Something that needs vehicles on a day: a consolidated flight, an Atraf, a sub-venue run, a private booking. */
export interface Job {
  key: string;
  type: JobType;
  section: Section;
  date: string;          // the day the vehicles work (departures: the day they leave Najaf)
  time?: string;         // HH:MM the vehicles work at (arrivals: landing, departures: leaving Najaf)
  groups: string;        // "FH MUMBAI/Hakimi/Maimoon"
  codes: string;         // "2914/3126/3554"
  pax: number;           // pax who need seats (Atraf: minus those not going)
  paxAll?: number;       // Atraf: everyone on the list, before "not going"
  tours: TourRow[];
  route: string;         // default accounting route code: N-NA-N, N-BA, N-K, K-N, HANNANA …
  port?: Port;
  flight?: string;
  flightDate?: string;   // departures: the flight's own date
  flightTime?: string;   // effective flight time (NKERP, or typed when it needed resolving)
  nkerpTimes?: string[]; // distinct NKERP times when they disagree
  needsTime?: boolean;   // Barnamaj "Please check exact flight times online"
  timeTyped?: boolean;   // the flight time was typed in the app
  source?: string;       // where the pax came from ("NKERP", "typed")
  note?: string;
}

/** A line of vehicles booked for a job. Price null = the default from the lists (route / vehicle), or still to be typed. */
export interface Allocation {
  id: string;
  job: string;
  date: string;
  vehicle: string;       // vehicle type id (Lists → Vehicles)
  qty: number;
  driver: string;        // driver id (Lists → Drivers), '' for none yet
  route?: string;        // route code (Lists → Routes, or typed); empty = the job's own route
  price: number | null;
  nida: boolean;
  nidaRate?: number | null;
  bags?: boolean;        // this line carries bags (pick-up / drop at the hotel), not people
  hotel?: string;        // bags: hotel id
  tours?: string[];      // tour codes this line carries; absent = the whole job
  pax?: number | null;   // typed pax (private, or a split by hand)
  group?: string;        // private label
  tourText?: string;     // private: optional tour IDs typed
  time?: string;         // private / bags: pickup time
  voucher?: string;
  nidaVoucher?: string;
  note?: string;
  snap?: { groups: string; codes: string; pax: number; route: string; time?: string };
  createdAt: number;
  updatedAt: number;
}

/* ---------------- lists typed by the desk (all start empty) ---------------- */

export interface VehicleType { id: string; name: string; ar?: string; size?: string; seats: number; cost?: number | null; nida?: number | null }
export interface Driver { id: string; name: string; ar?: string; phone?: string; car?: string; note?: string }
export interface Route { id: string; code: string; name?: string; ar?: string; prices?: Record<string, number> }
export interface Hotel { id: string; name: string; ar?: string; area?: string; phone?: string; map?: string; note?: string }
export interface Contact { id: string; name: string; role?: string; phone?: string }
export interface WajbaItem { id: string; name: string; ar?: string; unit?: string }

export interface Masters {
  vehicles: VehicleType[];
  drivers: Driver[];
  routes: Route[];
  hotels: Hotel[];
  contacts: Contact[];
  wajba: WajbaItem[];
}
export type MasterName = keyof Masters;

export interface Settings {
  leadBA: number;        // hours before a Baghdad flight that a departure leaves Najaf
  leadNA: number;        // hours before a Najaf flight
  daysAhead: number;
  timeNK: string;        // HH:MM the daily Najaf → Karbala run leaves
  timeKN: string;        // HH:MM the daily Karbala → Najaf run arrives
}

/** Atraaf Hannana (Atraaf 1) / Rushaid (Atraaf 2) for one day: from the NJF - 26 Sheet, or typed in the app. */
export interface AtrafDay {
  key: string;           // "atrafH|2026-12-05"
  type: 'atrafH' | 'atrafR';
  date: string;
  time?: string;
  tours: { code: string; group: string; leader?: string; pax: number; notGoing: number; hotel?: string }[];
  note?: string;
  source?: 'sheet';      // tours and pax come from NJF - 26 every minute; the desk types only "not going" and hotels
  updatedAt: number;
}

/** Wajba stock received (in) or given out (out). */
export interface WajbaMove {
  id: string;
  date: string;
  item: string;          // WajbaItem id
  kind: 'in' | 'out';
  qty: number;
  tour?: string;
  group?: string;
  note?: string;
  createdAt: number;
  by?: string;
}

export interface FileMeta { id: string; name: string; type: string; size: number; category: 'maintenance' | 'list' | 'other'; car?: string; note?: string; at: number; by?: string }
export interface Maintenance { id: string; date: string; car: string; work: string; cost?: number | null; km?: number | null; next?: string; note?: string; createdAt: number; by?: string }

export interface SyncEvent { at: number; level: 'info' | 'warn' | 'error'; text: string }

export interface SyncStatus {
  lastRun?: number; lastOk?: number; nkerpOk?: number; sheetOk?: number; error?: string; ms?: number;
  running?: boolean; sheetUrl?: string; syncUser?: string;
  njfOk?: number;        // last good read of the NJF - 26 Sheet (Atraaf lists)
  njfUrl?: string;       // set when the NJF - 26 Sheet is connected
  wajbaUrl?: string;     // the wajba Google Sheet (opened from the Wajba tab)
}

/** One line of the accounting sheet (same columns as the accounts workbook). */
export interface AccountRow {
  id: string;            // allocation id, or allocation id + "#nida"
  alloc: string;
  nida: boolean;
  date: string;
  group: string;
  tourIds: string;
  route: string;
  vehicle: string;
  pax: number | null;
  qty: number;
  price: number | null;
  amount: number;
  nidaText: string;
  voucher: string;
  iqd: number;
  missingPrice: boolean;
}

export interface BoardState {
  now: number;
  today: string;
  from: string;
  to: string;
  user: string;
  jobs: Job[];
  allocations: Allocation[];
  times: Record<string, string>;
  atraf: Record<string, AtrafDay>;
  tourHotels: Record<string, string>;
  masters: Masters;
  wajba: WajbaMove[];
  files: FileMeta[];
  maintenance: Maintenance[];
  settings: Settings;
  sync: SyncStatus;
  log: SyncEvent[];
}
