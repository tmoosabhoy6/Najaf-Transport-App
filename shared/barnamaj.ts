/**
 * The Daily Barnamaj logic (from the Karbala Transport app), applied to live NKERP rows for Najaf:
 * group names, flight consolidation, conflicting times, departure out timing, and the sub-venue runs
 * Najaf → Karbala and Karbala → Najaf, each counted on its own. Atraaf Hannana and Atraaf Rushaid and private
 * bookings are typed in the app.
 */
import { defaultPrice, routeOf, suggestVehicle, vehicleOf } from './catalog.ts';
import type { Allocation, AtrafDay, Job, JobType, Masters, Port, Settings, TourRow } from './types.ts';

/** Hours a departure leaves Najaf before the flight. The desk can change both in the app. */
export const DEFAULT_SETTINGS: Settings = { leadBA: 8, leadNA: 4, daysAhead: 10, timeNK: '10:30', timeKN: '09:30' };

/* ---------------- group names (Barnamaj rule 1, deterministic version) ---------------- */

export function groupName(rawName: string): string {
  const cleaned = (rawName || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Unknown';
  const fh = /^(?:faiz\s*e\s*husain[iy]|fayz\s*e\s*husayn[iy]|faize\s*husain[iy])\b/i;
  if (fh.test(cleaned)) {
    const location = cleaned.replace(fh, '')
      .replace(/\b(international|trust|travels|travel|tours|tour|llc|ltd|inc|pvt|co|and|&)\b/gi, '')
      .replace(/\s+/g, ' ').trim().toUpperCase();
    return location ? `FH ${location}` : 'FH';
  }
  const words = cleaned.split(' ');
  if (words[0].toLowerCase() === 'al' && words.length >= 2) {
    return `Al ${words[1].charAt(0).toUpperCase()}${words[1].slice(1).toLowerCase()}`;
  }
  const first = words[0];
  if (first.length <= 3 && first === first.toUpperCase()) return first;
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

export const tourCode = (ref: string) => (ref.match(/(\d+)\s*$/)?.[1] ?? ref).trim();

export function portOf(place: string): Port {
  if (/baghdad/i.test(place)) return 'BA';
  if (/najaf/i.test(place)) return 'NA';
  if (/saff?w?an|saffron/i.test(place)) return 'SF';
  return 'OT';
}

export const normFlight = (f: string) => (f || 'NA').replace(/\s+/g, ' ').trim().toUpperCase() || 'NA';
export const isNoFlight = (f: string) => normFlight(f) === 'NA' || /^NA\b/.test(normFlight(f));

/* ---------------- time helpers ---------------- */

const DAY = 86_400_000;
export const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

/** Move a local date + "HH:MM" by minutes; returns the new date and time. */
export function shift(date: string, time: string, minutes: number) {
  const t = Date.parse(`${date}T${time}:00Z`) + minutes * 60_000;
  const iso = new Date(t).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** "16:05" → "04:05 PM" (the Barnamaj clock format). */
export function ampm(time?: string) {
  if (!time || !/^\d\d:\d\d/.test(time)) return '';
  let h = Number(time.slice(0, 2));
  const p = h >= 12 ? 'PM' : 'AM';
  h %= 12; if (h === 0) h = 12;
  return `${String(h).padStart(2, '0')}:${time.slice(3, 5)} ${p}`;
}

/** Accepts "4:05 pm", "16:05", "0405", "4.05pm" → "16:05", or null. */
export function parseClock(input: string): string | null {
  const s = (input || '').trim().toLowerCase().replace(/\./g, ':');
  let m = s.match(/^(\d{1,2})(?::?(\d{2}))?\s*(a|p)\.?m?\.?$/);
  if (m) {
    let h = Number(m[1]); const min = Number(m[2] ?? 0);
    if (h < 1 || h > 12 || min > 59) return null;
    if (h === 12) h = 0;
    if (m[3] === 'p') h += 12;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  m = s.match(/^(\d{1,2}):?(\d{2})$/);
  if (m) {
    const h = Number(m[1]), min = Number(m[2]);
    if (h > 23 || min > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  return null;
}

/** Hours before the flight that a departure leaves Najaf (from the settings). */
export const leadHours = (port: Port, s: Settings) => (port === 'BA' ? s.leadBA : port === 'NA' ? s.leadNA : 0);

/* ---------------- default route codes ---------------- */

export const ROUTE: Record<string, string> = {
  'arrival:BA': 'N-BA-N', 'arrival:NA': 'N-NA-N', 'arrival:SF': 'N-SF-N', 'arrival:OT': 'N',
  'departure:BA': 'N-BA', 'departure:NA': 'N-NA', 'departure:SF': 'N-SF', 'departure:OT': 'N',
  nk: 'N-K', kn: 'K-N', atrafH: 'HANNANA', atrafR: 'RUSHAID', private: '',
};

/** Nida is on by default on Baghdad airport runs for vehicles that have a nida rate in the list. */
export const defaultNida = (job: Pick<Job, 'port' | 'type'> | undefined, vehicleId: string, m: Masters) =>
  Boolean(job && (job.type === 'arrival' || job.type === 'departure') && job.port === 'BA' && (vehicleOf(m, vehicleId).nida ?? 0) > 0);

/* ---------------- consolidation into jobs ---------------- */

export interface Lists {
  arrival: TourRow[];
  departure: TourRow[];
  transfer: (TourRow & { from: string; to: string })[];
}

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

function consolidate(kind: 'arrival' | 'departure', rows: TourRow[], times: Record<string, string>, s: Settings): Job[] {
  const map = new Map<string, TourRow[]>();
  for (const r of rows) { // Barnamaj keeps every airport row, whatever NKERP's Transport flag says
    const k = `${kind}|${r.date}|${r.port}|${normFlight(r.flight)}`;
    (map.get(k) ?? map.set(k, []).get(k)!).push(r);
  }
  const jobs: Job[] = [];
  for (const [key, tours] of map) {
    tours.sort((a, b) => a.time.localeCompare(b.time));
    const { date, port } = tours[0];
    const flight = normFlight(tours[0].flight);
    const distinct = uniq(tours.map((t) => t.time));
    const typed = times[key];
    const noFlight = isNoFlight(flight);
    const flightTime = typed || (distinct.length === 1 ? distinct[0] : undefined);
    const needsTime = !flightTime && !noFlight;
    const pax = tours.reduce((x, t) => x + t.pax, 0);
    const job: Job = {
      key, type: kind, section: 'airport', date, groups: uniq(tours.map((t) => t.group)).join('/'),
      codes: uniq(tours.map((t) => t.code)).join('/'), pax, tours, route: ROUTE[`${kind}:${port}`], port, flight,
      flightDate: date, flightTime: flightTime ?? (noFlight ? distinct[0] : undefined),
      nkerpTimes: distinct.length > 1 ? distinct : undefined, needsTime, timeTyped: Boolean(typed), source: 'NKERP',
    };
    if (kind === 'arrival') job.time = job.flightTime;
    else if (job.flightTime) {
      const out = shift(date, job.flightTime, -leadHours(port, s) * 60);
      job.date = out.date; job.time = out.time;
    }
    jobs.push(job);
  }
  return jobs;
}

/** Sub-venue transfers with transport, one job per direction and day: Najaf → Karbala and Karbala → Najaf. */
export function subvenue(rows: Lists['transfer'], s: Settings = DEFAULT_SETTINGS): Job[] {
  const map = new Map<string, Lists['transfer']>();
  for (const r of rows) {
    if (!r.transport || r.pax <= 0) continue;
    const dir = /NAJAF/i.test(r.from) && /KARBALA/i.test(r.to) ? 'nk' : /KARBALA/i.test(r.from) && /NAJAF/i.test(r.to) ? 'kn' : null;
    if (!dir) continue;
    const k = `${dir}|${r.date}`;
    (map.get(k) ?? map.set(k, []).get(k)!).push(r);
  }
  return [...map].map(([key, tours]) => {
    const type = key.split('|')[0] as JobType;
    // the same tour can come back on both list pages; count it once
    const seen = new Set<string>();
    const list = tours.filter((t) => { const id = `${t.code}|${t.pax}|${t.time}`; if (seen.has(id)) return false; seen.add(id); return true; });
    const pax = list.reduce((x, t) => x + t.pax, 0);
    // one run each way every day, at the desk's set time (NKERP's own times are ignored)
    const time = (type === 'nk' ? s.timeNK : s.timeKN) || uniq(list.map((t) => t.time)).sort()[0];
    return {
      key, type, section: 'subvenue', date: list[0].date, time, groups: uniq(list.map((t) => t.group)).join('/'),
      codes: uniq(list.map((t) => t.code)).join('/'), pax, tours: list, route: ROUTE[type], source: 'NKERP',
    } satisfies Job;
  });
}

/** Atraaf Hannana / Rushaid (from NJF - 26 or typed): seats are needed only for those going. */
export function atrafJobs(days: Record<string, AtrafDay>): Job[] {
  return Object.values(days).map((d) => {
    const tours: TourRow[] = d.tours.map((t) => ({
      tourId: 0, code: t.code, ref: t.code, office: t.group, group: t.group, leader: t.leader ?? '', pax: t.pax,
      date: d.date, time: d.time ?? '', flight: '', port: 'OT', transport: true, notGoing: t.notGoing || 0,
    }));
    const paxAll = tours.reduce((s, t) => s + t.pax, 0);
    const pax = tours.reduce((s, t) => s + Math.max(0, t.pax - (t.notGoing ?? 0)), 0);
    return {
      key: d.key, type: d.type, section: 'atraf', date: d.date, time: d.time, groups: d.type === 'atrafH' ? 'ATRAAF HANNANA' : 'ATRAAF RUSHAID',
      codes: uniq(tours.map((t) => t.code)).join('/'), pax, paxAll, tours, route: ROUTE[d.type], source: d.source === 'sheet' ? 'NJF - 26' : 'typed', note: d.note,
    } satisfies Job;
  });
}

/** Private bookings exist only because the desk typed them. */
function manual(allocs: Allocation[]): Job[] {
  const out = new Map<string, Job>();
  for (const a of allocs) {
    if (!a.job.startsWith('private|')) continue;
    const j = out.get(a.job) ?? {
      key: a.job, type: 'private', section: 'private', date: a.date, time: a.time,
      groups: a.group || 'Private', codes: a.tourText || '', pax: 0, tours: [], route: a.route || '', source: 'typed',
    } satisfies Job;
    if (!a.bags) j.pax += a.pax ?? 0;
    out.set(a.job, j);
  }
  return [...out.values()];
}

export function buildJobs(lists: Lists, atraf: Record<string, AtrafDay>, times: Record<string, string>, allocs: Allocation[], s: Settings, from: string, to: string): Job[] {
  const all = [
    ...consolidate('arrival', lists.arrival, times, s),
    ...consolidate('departure', lists.departure, times, s),
    ...subvenue(lists.transfer, s),
    ...atrafJobs(atraf),
    ...manual(allocs),
  ];
  const keep = all.filter((j) => j.date >= from && j.date <= to);
  return keep.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99') || a.key.localeCompare(b.key));
}

/* ---------------- a booked line, worked out ---------------- */

export interface LineView {
  groups: string;
  codes: string;
  pax: number;
  route: string;
  time?: string;
  price: number | null;
  listed: boolean;       // the price came from the lists (route or vehicle cost)
  amount: number;
  nidaRate: number;
  nidaAmount: number;
  seats: number;         // seats this line brings (0 for bags)
}

export function lineView(a: Allocation, job: Job | undefined, m: Masters): LineView {
  let groups = a.snap?.groups ?? a.group ?? '', codes = a.snap?.codes ?? a.tourText ?? '', pax = a.snap?.pax ?? 0;
  let route = a.route || a.snap?.route || '', time = a.time ?? a.snap?.time;
  if (job) {
    const picked = a.tours?.length ? job.tours.filter((t) => a.tours!.includes(t.code)) : job.tours;
    const going = (t: TourRow) => Math.max(0, t.pax - (t.notGoing ?? 0));
    if (job.type === 'private') { groups = a.group || job.groups; codes = a.tourText ?? ''; }
    else if (job.section === 'atraf') { groups = job.groups; codes = a.tours?.length ? uniq(picked.map((t) => t.code)).join('/') : ''; }
    else { groups = uniq(picked.map((t) => t.group)).join('/'); codes = uniq(picked.map((t) => t.code)).join('/'); }
    pax = a.tours?.length ? picked.reduce((x, t) => x + going(t), 0) : job.pax;
    route = a.route || job.route;
    time = a.time ?? job.time;
  }
  if (a.pax != null && a.pax > 0) pax = a.pax;
  const listed = a.price == null ? defaultPrice(m, route, a.vehicle) : null;
  const price = a.price ?? listed;
  const v = vehicleOf(m, a.vehicle);
  const nidaRate = a.nidaRate ?? v.nida ?? 0;
  return {
    groups, codes, pax, route, time, price, listed: listed != null, amount: (price ?? 0) * a.qty,
    nidaRate, nidaAmount: a.nida ? nidaRate * a.qty : 0, seats: a.bags ? 0 : v.seats * a.qty,
  };
}

/** Vehicles and seats booked against a job (to show what is still open, and the seats left after "not going"). */
export function coverage(job: Job, allocs: Allocation[], m: Masters) {
  const mine = allocs.filter((a) => a.job === job.key);
  const people = mine.filter((a) => !a.bags);
  const vehicles = mine.reduce((s, a) => s + a.qty, 0);
  const seats = people.reduce((s, a) => s + vehicleOf(m, a.vehicle).seats * a.qty, 0);
  return { mine, vehicles, seats, booked: people.length > 0 || (mine.length > 0 && job.pax === 0), bags: mine.filter((a) => a.bags) };
}

export const firstVehicle = (m: Masters, job: Job) => suggestVehicle(m, job.pax);
export const routeName = (m: Masters, code: string) => routeOf(m, code)?.name || code;
