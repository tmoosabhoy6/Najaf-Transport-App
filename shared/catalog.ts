/**
 * The desk's own lists: vehicle types (size, seats, cost), drivers, routes and their prices, hotels, KGS staff and
 * wajba items. Nothing is built in: every list starts empty and is typed (or pasted from Excel) in the app.
 */
import type { Driver, Hotel, Masters, MasterName, Route, VehicleType, WajbaItem } from './types.ts';

export const EMPTY_MASTERS: Masters = { vehicles: [], drivers: [], routes: [], hotels: [], contacts: [], wajba: [] };
export const MASTER_NAMES = Object.keys(EMPTY_MASTERS) as MasterName[];

const UNKNOWN_VEHICLE: VehicleType = { id: '', name: 'Vehicle', seats: 0 };

export const vehicleOf = (m: Masters, id: string): VehicleType => m.vehicles.find((v) => v.id === id) ?? { ...UNKNOWN_VEHICLE, id, name: id || 'Vehicle' };
export const driverOf = (m: Masters, id: string): Driver | undefined => (id ? m.drivers.find((d) => d.id === id) : undefined);
export const hotelOf = (m: Masters, id?: string): Hotel | undefined => (id ? m.hotels.find((h) => h.id === id) : undefined);
export const wajbaOf = (m: Masters, id: string): WajbaItem => m.wajba.find((w) => w.id === id) ?? { id, name: id };
export const routeOf = (m: Masters, code?: string): Route | undefined => {
  const c = (code ?? '').trim().toUpperCase();
  return c ? m.routes.find((r) => r.code.trim().toUpperCase() === c) : undefined;
};

/** The vehicle's name in the sheet's VEHICLE column ("COASTER"). */
export const sheetName = (v: VehicleType) => v.name.toUpperCase();

/**
 * The default price per vehicle: the route's price for this vehicle (Lists → Routes), else the vehicle's own cost
 * (Lists → Vehicles), else nothing and the line needs a typed price.
 */
export function defaultPrice(m: Masters, routeCode: string | undefined, vehicleId: string): number | null {
  const r = routeOf(m, routeCode)?.prices?.[vehicleId];
  if (typeof r === 'number' && r > 0) return r;
  const c = m.vehicles.find((v) => v.id === vehicleId)?.cost;
  return typeof c === 'number' && c > 0 ? c : null;
}

/** The smallest vehicle that seats everyone, else the biggest one; '' when no vehicles are typed yet. */
export function suggestVehicle(m: Masters, pax: number): string {
  const vs = [...m.vehicles].filter((v) => v.seats > 0).sort((a, b) => a.seats - b.seats);
  if (!vs.length) return m.vehicles[0]?.id ?? '';
  return (vs.find((v) => v.seats >= pax) ?? vs[vs.length - 1]).id;
}

/** "+964 780 123 4567" → "9647801234567" for wa.me; Iraqi numbers typed as 07… get the 964 prefix. */
export function waNumber(phone?: string): string {
  let d = (phone ?? '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('07') && d.length === 11) d = `964${d.slice(1)}`;
  return d.replace(/\D/g, '');
}

export const newId = (prefix: string) => `${prefix}${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
