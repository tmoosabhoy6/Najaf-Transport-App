/**
 * Search across tours and bookings: a tour by its ID, NKERP number or reference, group, leader, office or hotel; a
 * booking by flight, route, driver, vehicle, voucher or note. Every word typed must match (in any order).
 *
 * Tours come back with every movement they are on (arrival, Atraaf, Najaf ⇄ Karbala, departure, and private
 * bookings that name the tour), so one search shows a tour's whole stay. Bookings come back when what matched is
 * the booking itself (a flight, a driver, a voucher), not one of its tours.
 */
import { driverOf, hotelOf, vehicleOf } from './catalog.ts';
import type { Allocation, Job, Masters, TourRow } from './types.ts';

export interface TourHit {
  code: string;
  tourId?: number;
  ref: string;
  group: string;
  leader: string;
  office: string;
  pax: number;
  hotel?: string;      // hotel id
  moves: Job[];        // every job this tour is on, by date and time
  exact: boolean;      // the query is this tour's ID
}

export interface SearchResult {
  tours: TourHit[];
  jobs: Job[];
  more: { tours: number; jobs: number };
}

/** Lower case, no Arabic diacritics or tatweel, alef / yaa / taa marbuta forms folded, one space. */
export function fold(s: string) {
  return s.normalize('NFKD').toLowerCase()
    .replace(/[̀-ًͯ-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ').trim();
}

export const words = (q: string) => fold(q).split(' ').filter(Boolean);
const all = (hay: string, ws: string[]) => ws.every((w) => hay.includes(w));
const byWhen = (a: Job, b: Job) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99') || a.key.localeCompare(b.key);

/** Tour codes a private booking names ("3879, 3880" or "TOUR/2026/3879"). */
export const typedCodes = (s?: string) => (s ?? '').match(/\d{2,}/g) ?? [];

function tourHay(r: TourRow, m: Masters, hotel?: string) {
  const h = hotelOf(m, hotel);
  return fold([r.code, r.tourId, r.ref, r.group, r.leader, r.office, h?.name, h?.ar].filter(Boolean).join(' | '));
}

function jobHay(job: Job, lines: Allocation[], m: Masters, labels: Record<string, string>) {
  const parts: (string | undefined)[] = [job.flight, job.route, job.note, labels[job.type], job.port && labels[job.port]];
  if (job.type === 'private') parts.push(job.groups, job.codes);
  for (const a of lines) {
    const v = vehicleOf(m, a.vehicle), d = driverOf(m, a.driver), h = hotelOf(m, a.hotel);
    parts.push(v.name, v.ar, d?.name, d?.ar, d?.phone, h?.name, h?.ar, a.route, a.voucher, a.nidaVoucher, a.note, a.group, a.tourText);
  }
  return fold(parts.filter(Boolean).join(' | '));
}

export function search(q: string, jobs: Job[], allocations: Allocation[], m: Masters, tourHotels: Record<string, string>,
  labels: Record<string, string> = {}, limit = 50): SearchResult {
  const ws = words(q);
  if (!ws.length) return { tours: [], jobs: [], more: { tours: 0, jobs: 0 } };
  const exactCode = ws.length === 1 && /^\d+$/.test(ws[0]) ? ws[0].replace(/^0+/, '') : null;

  const lines = new Map<string, Allocation[]>();
  for (const a of allocations) (lines.get(a.job) ?? lines.set(a.job, []).get(a.job)!).push(a);

  // every job a tour code is on: its NKERP rows, and private bookings that name it
  const movesOf = new Map<string, Job[]>();
  const addMove = (code: string, j: Job) => { const l = movesOf.get(code) ?? movesOf.set(code, []).get(code)!; if (!l.includes(j)) l.push(j); };
  for (const j of jobs) {
    for (const r of j.tours) if (r.code) addMove(r.code, j);
    if (j.type === 'private') for (const c of typedCodes(j.codes)) addMove(c, j);
  }

  const tours = new Map<string, TourHit>();
  for (const j of jobs) for (const r of j.tours) {
    if (!r.code || !all(tourHay(r, m, tourHotels[r.code]), ws)) continue;
    const hit = tours.get(r.code);
    if (hit) {
      // NKERP rows of one tour can differ a little: keep the fullest
      hit.pax = Math.max(hit.pax, r.pax);
      hit.leader ||= r.leader; hit.office ||= r.office; hit.ref ||= r.ref; hit.tourId ??= r.tourId || undefined;
      continue;
    }
    tours.set(r.code, {
      code: r.code, tourId: r.tourId || undefined, ref: r.ref ?? '', group: r.group ?? '', leader: r.leader ?? '', office: r.office ?? '',
      pax: r.pax, hotel: tourHotels[r.code], moves: [], exact: exactCode !== null && (r.code.replace(/^0+/, '') === exactCode || String(r.tourId) === exactCode),
    });
  }
  for (const hit of tours.values()) hit.moves = (movesOf.get(hit.code) ?? []).sort(byWhen);

  const first = (h: TourHit) => h.moves[0];
  const tourList = [...tours.values()].sort((a, b) =>
    Number(b.exact) - Number(a.exact)
    || Number(b.code.startsWith(ws[0])) - Number(a.code.startsWith(ws[0]))
    || (first(a) && first(b) ? byWhen(first(a), first(b)) : 0)
    || a.code.localeCompare(b.code, 'en', { numeric: true }));

  // bookings where the booking itself matched (flight, driver, voucher …), unless already shown under a tour
  const shown = new Set(tourList.slice(0, limit).flatMap((h) => h.moves.map((j) => j.key)));
  const jobList = jobs.filter((j) => !shown.has(j.key) && all(jobHay(j, lines.get(j.key) ?? [], m, labels), ws)).sort(byWhen);

  return {
    tours: tourList.slice(0, limit), jobs: jobList.slice(0, limit),
    more: { tours: Math.max(0, tourList.length - limit), jobs: Math.max(0, jobList.length - limit) },
  };
}
