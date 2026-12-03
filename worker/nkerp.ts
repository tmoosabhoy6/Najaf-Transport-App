/**
 * Read-only NKERP client (https://to.najafkarbala.com/NKERPApi/) for the Najaf sub-venue's Transport lists:
 * Arrivals, Departures and Sub-venue transfers. Only the read endpoints below can be called; this app never
 * writes to NKERP. It signs in with the NKERP login the desk used to open the app; the session lives in the
 * Durable Object's memory and logs in again once on HTTP 401.
 */
import { groupName, portOf, tourCode } from '../shared/barnamaj.ts';
import type { Lists } from '../shared/barnamaj.ts';
import type { TourRow } from '../shared/types.ts';

const BASE = 'https://to.najafkarbala.com/NKERPApi/';
const ORIGIN = 'https://to.najafkarbala.com';
/** Roles that can read the Transport lists, best first (74 Tour and Accomodation Admin, 73 Transport). */
const ROLES = ['74', '73', '67', '12'];
const VENUE = 2;    // IRAQ
const NAJAF = 3;    // NAJAF sub-venue (KARBALA is 4)

const LISTS = {
  arrival: { path: 'api/vehicle/getArrivals', field: 'arrivalRequest', sort: 'ArrivalTime' },
  departure: { path: 'api/vehicle/getDepartures', field: 'departureRequest', sort: 'DepartureTime' },
  transfer: { path: 'api/vehicle/getSubVenueTransfers', field: 'subVenueTransferRequest', sort: 'DepartureTime' },
} as const;
export type ListName = keyof typeof LISTS;
export const LIST_NAMES = Object.keys(LISTS) as ListName[];

const READS = new Set<string>(['api/accounts/Login', ...Object.values(LISTS).map((l) => l.path)]);
const allowed = (p: string) => READS.has(p) || /^api\/user\/GetSectionIdByGroupId\/\d+$/.test(p);

type Rec = Record<string, any>;

export class NkerpError extends Error {
  constructor(message: string, readonly status?: number, readonly badLogin = false) { super(message); }
}

export class Nkerp {
  private cookies = new Map<string, string>();
  private ready = false;
  private loggingIn: Promise<void> | null = null;

  user = '';
  name = '';

  constructor(private readonly login: () => { id: string; password: string } | null) {}

  /** Forget the session (the login changed). */
  reset() { this.ready = false; this.cookies.clear(); }

  private async req(path: string, body?: unknown): Promise<Rec> {
    if (!allowed(path)) throw new NkerpError(`Blocked NKERP call ${path}`);
    const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json', Origin: ORIGIN, Referer: `${ORIGIN}/` };
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(BASE + path, {
      method: body === undefined ? 'GET' : 'POST', headers,
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000),
    });
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const pair = line.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
    if (res.status >= 400) throw new NkerpError(`NKERP HTTP ${res.status} on ${path}`, res.status);
    const obj = await res.json().catch(() => null) as Rec | null;
    if (!obj || typeof obj !== 'object' || obj.IsError) throw new NkerpError(`NKERP refused ${path}: ${obj?.ReturnMessage ?? 'no answer'}`);
    return obj;
  }

  private async signIn() {
    if (this.ready) return;
    this.loggingIn ??= (async () => {
      this.cookies.clear();
      const cred = this.login();
      if (!cred?.id || !cred.password) throw new NkerpError('Waiting for someone to sign in to the app with their NKERP login', undefined, true);
      const { id, password } = cred;
      let r: Rec;
      try { r = await this.req('api/accounts/Login', { LocalUTCTime: new Date().toISOString(), LoginId: id, Password: password }); }
      catch (e) { if (e instanceof NkerpError && (!e.status || e.status === 400 || e.status === 401)) throw new NkerpError('NKERP login failed: wrong user name or password', undefined, true); throw e; }
      const roles = String(r.Role ?? '').split(',').map((x) => x.trim());
      const role = ROLES.find((x) => roles.includes(x)) ?? roles[0];
      if (!(r.ReturnStatus && r.IsAuthenicated) || !role) throw new NkerpError('NKERP login failed: wrong user name or password', undefined, true);
      this.user = id;
      this.name = str(r.FullName ?? r.UserFullName ?? r.Name ?? r.UserName ?? '') || id;
      await this.req(`api/user/GetSectionIdByGroupId/${role}`);
      this.cookies.set('GroupId', role);
      this.cookies.set('UserId', String(r.UserId));
      this.ready = true;
    })().finally(() => { this.loggingIn = null; });
    return this.loggingIn;
  }

  private async read(path: string, body?: unknown): Promise<Rec> {
    for (let attempt = 0; ; attempt++) {
      await this.signIn();
      try { return await this.req(path, body); }
      catch (err) {
        if (err instanceof NkerpError && err.status === 401 && attempt === 0) { this.ready = false; continue; }
        if (attempt < 1 && !(err instanceof NkerpError)) { await new Promise((r) => setTimeout(r, 1500)); continue; }
        throw err;
      }
    }
  }

  /** Sign in now (the app's lock screen): throws when NKERP refuses the login. */
  async verify() { this.ready = false; await this.signIn(); return { user: this.user, name: this.name }; }

  /** One day of one Transport list for Najaf. */
  async list(list: ListName, date: string): Promise<Rec[]> {
    const l = LISTS[list];
    const r = await this.read(l.path, {
      Date: `${date}T00:00:00.000Z`, VenueId: VENUE, SubVenueId: NAJAF, TimeZone: null, Timezone: 3,
      itemsPerPage: 500, maxSize: 10, totalItems: 0, currentPage: 1, reverse: false,
      IsForRoomAccomDashboard: false, EntryPort: null, ExitPort: null, sortBy: l.sort,
      ...(list === 'transfer' ? {} : { TransportCode: null }),
    });
    const rows = r[l.field];
    if (r.ReturnStatus !== true || !Array.isArray(rows)) throw new NkerpError(`Unexpected NKERP ${list} list for ${date}`);
    return rows;
  }
}

/* ---------------- NKERP rows → tour rows ---------------- */

const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v == null ? '' : String(v));
const local = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v) ? v.slice(0, 16) : '');

function base(row: Rec, at: string, flight: string, place: string): TourRow {
  const ref = str(row.TourReferenceNo);
  const office = str(row.OfficeName);
  return {
    tourId: Number(row.TourId) || 0, code: tourCode(ref), ref, office, group: groupName(office),
    leader: str(row.GroupLeaderName ?? row.GroupLeadName), pax: Number(row.NoOfPax) || 0,
    date: at.slice(0, 10), time: at.slice(11, 16), flight: flight || 'NA', port: portOf(place), transport: row.Transport !== false,
  };
}

/** Rows of one list and date → the day's tour rows (only those whose own local date is that day). */
export function rowsFromList(list: ListName, date: string, rows: Rec[]): Partial<Lists> {
  if (list === 'transfer') {
    const out: Lists['transfer'] = [];
    for (const r of rows) {
      if (!r.TourId) continue;
      const at = local(r.ArrivalDepartureTime) || local(r.DepartureTime);
      if (!at || (at.slice(0, 10) !== date && local(r.DepartureTime).slice(0, 10) !== date)) continue;
      out.push({ ...base(r, `${date}T${at.slice(11, 16)}`, '', ''), from: str(r.SubVenueFrom), to: str(r.SubVenueTo) });
    }
    return { transfer: out };
  }
  const arriving = list === 'arrival';
  const out: TourRow[] = [];
  for (const r of rows) {
    if (!r.TourId || str(r.SubVenue).toUpperCase() !== 'NAJAF') continue;
    const at = local(arriving ? r.ArrivalTimeWithTimeZone : r.DepartureTimeWithTimeZone);
    if (at.slice(0, 10) !== date) continue;
    out.push(base(r, at, str(r.FlightCode).toUpperCase(), str(arriving ? r.ArrivalPort : r.DeparturePort)));
  }
  return arriving ? { arrival: out } : { departure: out };
}
