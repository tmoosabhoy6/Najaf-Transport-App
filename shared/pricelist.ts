/**
 * The Najaf transport price list (per vehicle, IQD) and the Faiz Husaini private cars, as the desk sent them.
 * They are merged once into the lists the desk types (Lists → Vehicles and Lists → Routes & prices): a vehicle or
 * route the desk already has is kept as typed, and only prices it does not have yet are filled in.
 */
import type { Masters, Route, VehicleType } from './types.ts';

/** Bump to merge the list again (after adding to it). */
export const PRICE_LIST_VERSION = 1;

export const LIST_VEHICLES: VehicleType[] = [
  // hired, in the order of the price list
  { id: 'coaster', name: 'Coaster', ar: 'كوستر', size: 'Hired · minibus', seats: 21 },
  { id: 'taxi', name: 'Taxi', ar: 'تكسي', size: 'Hired · car', seats: 3 },
  { id: 'carnival', name: 'Carnival', ar: 'كرنفال', size: 'Hired · van', seats: 6 },
  { id: 'starex', name: 'Starex', ar: 'ستاركس', size: 'Hired · van', seats: 10 },
  { id: 'bus', name: 'Bus', ar: 'باص', size: 'Hired · bus', seats: 50 },
  // Faiz Husaini's own cars
  { id: 'faiz-carnival', name: 'Faiz Carnival', ar: 'كرنفال فيض', size: 'Faiz car', seats: 7 },
  { id: 'faiz-blazer', name: 'Faiz Blazer', ar: 'بليزر فيض', size: 'Faiz car', seats: 5 },
  { id: 'faiz-landcruiser', name: 'Faiz Land Cruiser', ar: 'لاندكروزر فيض', size: 'Faiz car', seats: 4 },
  { id: 'faiz-pickup-white', name: 'Faiz Pickup (white)', ar: 'بيكب أبيض فيض', size: 'Faiz pickup', seats: 0 },
  { id: 'faiz-pickup-red', name: 'Faiz Pickup (red)', ar: 'بيكب أحمر فيض', size: 'Faiz pickup', seats: 0 },
];

type P = Partial<Record<'taxi' | 'carnival' | 'starex' | 'coaster' | 'bus', number>>;
const NAJAF_AIRPORT: P = { coaster: 60_000, taxi: 20_000, carnival: 30_000, starex: 35_000, bus: 100_000 };
const BAGHDAD_AIRPORT: P = { coaster: 190_000, taxi: 75_000, carnival: 100_000, starex: 110_000, bus: 325_000 };
const KARBALA_ONE_WAY: P = { coaster: 100_000, taxi: 40_000, carnival: 60_000, starex: 60_000, bus: 190_000 };

/** Codes match the routes the app gives each job (barnamaj.ts ROUTE), so booked lines are priced on their own. */
export const LIST_ROUTES: { code: string; name: string; ar: string; prices: P }[] = [
  { code: 'HANNANA', name: 'Atraaf 1: Hannana + Kumayl + Kufa', ar: 'اطراف حنانة + كميل + كوفة', prices: { coaster: 60_000, taxi: 25_000, carnival: 40_000, starex: 40_000 } },
  { code: 'RUSHAID', name: 'Atraaf 2: Rushaid + Maytham + Kufa', ar: 'رشيد + ميثم + كوفة', prices: { coaster: 75_000, taxi: 35_000, carnival: 50_000, starex: 55_000 } },
  { code: 'KUFA', name: 'Masjid al-Kufa only', ar: 'مسجد الكوفة فقط', prices: { coaster: 45_000 } },
  { code: 'N-K', name: 'Najaf → Karbala (one way)', ar: 'ذهاب كربلاء فقط', prices: KARBALA_ONE_WAY },
  { code: 'K-N', name: 'Karbala → Najaf (one way)', ar: 'كربلاء إلى النجف فقط', prices: KARBALA_ONE_WAY },
  { code: 'N-K-N', name: 'Karbala return', ar: 'مرجع كربلاء', prices: { coaster: 120_000, taxi: 60_000, carnival: 75_000, starex: 90_000 } },
  { code: 'N-NA-N', name: 'Najaf airport pick-up', ar: 'استلام مطار النجف', prices: NAJAF_AIRPORT },
  { code: 'N-NA', name: 'Najaf airport drop', ar: 'مغادرة مطار النجف', prices: NAJAF_AIRPORT },
  { code: 'N-BA-N', name: 'Baghdad airport pick-up', ar: 'استلام مطار بغداد', prices: BAGHDAD_AIRPORT },
  { code: 'N-BA', name: 'Baghdad airport drop', ar: 'مغادرة مطار بغداد', prices: BAGHDAD_AIRPORT },
];

const norm = (s?: string) => (s ?? '').toLowerCase().replace(/[\s\-_.()]+/g, '').replace(/تاكسي/g, 'تكسي').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي');

/**
 * Merge the price list into the desk's lists. Vehicles match by id, English name or Arabic name; routes by code.
 * Nothing the desk typed is changed: missing vehicles and routes are added, and a route gets only the prices it lacks.
 */
export function mergePriceList(m: Masters): { masters: Masters; vehicles: number; routes: number; prices: number } {
  const vehicles = [...m.vehicles];
  const idFor = new Map<string, string>(); // price-list id → the desk's vehicle id
  let addedV = 0;
  for (const v of LIST_VEHICLES) {
    const have = vehicles.find((x) => x.id === v.id || norm(x.name) === norm(v.name) || (x.ar && norm(x.ar) === norm(v.ar)));
    if (have) { idFor.set(v.id, have.id); continue; }
    vehicles.push({ ...v, cost: null, nida: null });
    idFor.set(v.id, v.id);
    addedV++;
  }
  const routes: Route[] = m.routes.map((r) => ({ ...r, prices: { ...(r.prices ?? {}) } }));
  let addedR = 0, addedP = 0;
  for (const lr of LIST_ROUTES) {
    let r = routes.find((x) => x.code.trim().toUpperCase() === lr.code);
    if (!r) { r = { id: `R-${lr.code}`, code: lr.code, name: lr.name, ar: lr.ar, prices: {} }; routes.push(r); addedR++; }
    r.name ||= lr.name;
    r.ar ||= lr.ar;
    const prices = r.prices ??= {};
    for (const [vid, price] of Object.entries(lr.prices)) {
      const id = idFor.get(vid);
      if (!id || (prices[id] ?? 0) > 0) continue;
      prices[id] = price as number;
      addedP++;
    }
  }
  return { masters: { ...m, vehicles, routes }, vehicles: addedV, routes: addedR, prices: addedP };
}
