/// <reference types="@cloudflare/workers-types" />
/**
 * Najaf Transport Worker: serves the web app and its API behind an NKERP sign-in, and runs the once-a-minute sync:
 * NKERP (Najaf arrivals, departures, Najaf ⇄ Karbala sub-venue transfers) → jobs, with the desk's own lists, Atraaf,
 * wajba stock, maintenance and files; the NJF - 26 Google Sheet → the Atraaf 1 and 2 lists. Booked vehicles go to the
 * accounts Google Sheet when one is configured.
 * All state lives in one SQLite-backed Durable Object.
 */
import { DurableObject } from 'cloudflare:workers';
import { accountRows } from '../shared/accounts.ts';
import { addDays, buildJobs, DEFAULT_SETTINGS, lineView, type Lists } from '../shared/barnamaj.ts';
import { EMPTY_MASTERS, MASTER_NAMES, newId } from '../shared/catalog.ts';
import { mergePriceList, PRICE_LIST_VERSION } from '../shared/pricelist.ts';
import type {
  Allocation, AtrafDay, BoardState, FileMeta, Maintenance, Masters, MasterName, Settings, SyncEvent, SyncStatus, WajbaMove,
} from '../shared/types.ts';
import {
  allowed, appLogin, clearCookie, hashToken, newToken, readCookie, seal, SESSION_DAYS, setCookie, unseal, type Session, type StoredLogin,
} from './auth.ts';
import { Sheets, type SheetsAuth } from './google.ts';
import { mergeNjf, NJF_RANGE, parseNjf, readNjfByLink } from './njf.ts';
import { LIST_NAMES, Nkerp, NkerpError, rowsFromList, type ListName } from './nkerp.ts';
import { EMPTY_SHEET, ensureLayout, writeAll, type SheetMemory } from './sheet.ts';
// @ts-expect-error: a Text module (wrangler rule), the built web app
import APP from '../dist/app.html';

interface Env {
  TRANSPORT: DurableObjectNamespace<Transport>;
  GOOGLE_SERVICE_ACCOUNT_JSON?: string;
  GOOGLE_API_KEY?: string;
  SHEET_ID?: string;
  NJF_SHEET_ID?: string;
  NJF_TAB?: string;
  NJF_GID?: string;
  WAJBA_SHEET_ID?: string;
  APP_SECRET?: string;
  ALLOWED_LOGINS?: string;
  APP_LOGINS?: string;
}

interface ListCache { rows: Partial<Lists>; at: number }

const localNow = (t = Date.now()) => new Date(t + 3 * 3600_000).toISOString().slice(0, 16);
const today = (t = Date.now()) => localNow(t).slice(0, 10);
const range = (from: string, to: string) => { const out: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const isTime = (s: unknown): s is string => typeof s === 'string' && /^\d\d:\d\d$/.test(s);
const txt = (v: unknown, max = 120) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : typeof v === 'number' ? String(v) : '');
const num = (v: unknown) => { const n = Number(String(v ?? '').replace(/[^\d.-]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n) : null; };
const PAST_DAYS = 7;
const MAX_FILE = 25 * 1024 * 1024;
const CHUNK = 1024 * 1024;

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

/** Clean one row of a list typed in the app; null drops it. */
function cleanRow(list: MasterName, r: Record<string, unknown>, vehicleIds: Set<string>): Record<string, unknown> | null {
  const id = txt(r.id, 40) || newId(list.slice(0, 1).toUpperCase());
  switch (list) {
    case 'vehicles': { const name = txt(r.name); if (!name) return null; return { id, name, ar: txt(r.ar) || undefined, size: txt(r.size) || undefined, seats: num(r.seats) ?? 0, cost: num(r.cost), nida: num(r.nida) }; }
    case 'drivers': { const name = txt(r.name); if (!name) return null; return { id, name, ar: txt(r.ar) || undefined, phone: txt(r.phone, 40) || undefined, car: txt(r.car) || undefined, note: txt(r.note, 200) || undefined }; }
    case 'routes': {
      const code = txt(r.code, 40).toUpperCase(); if (!code) return null;
      const prices: Record<string, number> = {};
      for (const [k, v] of Object.entries((r.prices ?? {}) as Record<string, unknown>)) { const n = num(v); if (n && vehicleIds.has(k)) prices[k] = n; }
      return { id, code, name: txt(r.name) || undefined, ar: txt(r.ar) || undefined, prices };
    }
    case 'hotels': { const name = txt(r.name); if (!name) return null; return { id, name, ar: txt(r.ar) || undefined, area: txt(r.area) || undefined, phone: txt(r.phone, 40) || undefined, map: txt(r.map, 400) || undefined, note: txt(r.note, 200) || undefined }; }
    case 'contacts': { const name = txt(r.name); if (!name) return null; return { id, name, role: txt(r.role) || undefined, phone: txt(r.phone, 40) || undefined }; }
    case 'wajba': { const name = txt(r.name); if (!name) return null; return { id, name, ar: txt(r.ar) || undefined, unit: txt(r.unit, 40) || undefined }; }
  }
  return null;
}

export class Transport extends DurableObject<Env> {
  private sql: SqlStorage;
  private cache = new Map<string, unknown>();
  private nkerp: Nkerp;
  private cred: { id: string; password: string } | null = null;
  private sheets: Sheets | null = null;
  private njfSheets: Sheets | null = null;
  private running: Promise<unknown> | null = null;
  private sheetLock: Promise<unknown> = Promise.resolve();
  private fails = new Map<string, { n: number; until: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT NOT NULL, part INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY (key, part))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS blobs (id TEXT NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (id, part))');
    this.nkerp = new Nkerp(() => this.cred);
    this.addPriceList();
  }

  /** Once (per PRICE_LIST_VERSION): add the vehicles, routes and prices of the price list to the desk's lists. */
  private addPriceList() {
    if (this.get<number>('priceList', 0) >= PRICE_LIST_VERSION) return;
    try {
      const r = mergePriceList(this.masters());
      this.put('masters', r.masters);
      this.put('priceList', PRICE_LIST_VERSION);
      this.log('info', `Price list added to Lists: ${r.vehicles} vehicles, ${r.routes} routes, ${r.prices} prices (nothing typed was changed)`);
    } catch (e) { console.error('price list', e); }
  }

  /* ---------- storage (JSON values, chunked under SQLite's row limit) ---------- */

  private get<T>(key: string, fallback: T): T {
    if (this.cache.has(key)) return this.cache.get(key) as T;
    const parts = this.sql.exec<{ value: string }>('SELECT value FROM kv WHERE key = ? ORDER BY part', key).toArray();
    const v = parts.length ? JSON.parse(parts.map((p) => p.value).join('')) : fallback;
    this.cache.set(key, v);
    return v as T;
  }

  private put(key: string, value: unknown) {
    this.cache.set(key, value);
    const s = JSON.stringify(value);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM kv WHERE key = ?', key);
      for (let i = 0; i * 500_000 < s.length; i++) this.sql.exec('INSERT INTO kv (key, part, value) VALUES (?, ?, ?)', key, i, s.slice(i * 500_000, (i + 1) * 500_000));
    });
  }

  private log(level: SyncEvent['level'], text: string) {
    const log = this.get<SyncEvent[]>('log', []);
    log.unshift({ at: Date.now(), level, text });
    this.put('log', log.slice(0, 200));
  }

  private settings(): Settings { return { ...DEFAULT_SETTINGS, ...this.get<Partial<Settings>>('settings', {}) }; }
  private masters(): Masters { return { ...EMPTY_MASTERS, ...this.get<Partial<Masters>>('masters', {}) }; }
  private allocs() { return this.get<Allocation[]>('allocs', []); }
  private atraf() { return this.get<Record<string, AtrafDay>>('atraf', {}); }

  /* ---------- sign-in ---------- */

  private async session(req: Request): Promise<Session | null> {
    const token = readCookie(req);
    if (!token) return null;
    const s = this.get<Record<string, Session>>('sessions', {})[await hashToken(token)];
    return s && s.exp > Date.now() ? s : null;
  }

  /** The NKERP login the sync uses: the most recent one that still works. */
  private async loadCred() {
    if (this.cred) return;
    const logins = Object.values(this.get<Record<string, StoredLogin>>('logins', {})).filter((l) => !l.failedAt).sort((a, b) => b.at - a.at);
    for (const l of logins) {
      const password = await unseal(l.secret, this.env.APP_SECRET);
      if (password) { this.cred = { id: l.id, password }; this.nkerp.reset(); return; }
    }
  }

  private async login(req: Request, body: { id?: unknown; password?: unknown }) {
    const ip = req.headers.get('cf-connecting-ip') ?? 'local';
    const f = this.fails.get(ip);
    if (f && f.n >= 8 && f.until > Date.now()) return json({ error: 'Too many wrong tries. Wait 15 minutes and try again.' }, 429);
    const id = txt(body.id, 80), password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
    if (!id || !password) return json({ error: 'Type your NKERP user name and password' }, 400);
    // an app-only login (no NKERP account): open the app, but keep it out of the NKERP sync
    const appName = appLogin(id, password, this.env.APP_LOGINS);
    if (appName) {
      this.fails.delete(ip);
      const token = newToken();
      const sessions = this.get<Record<string, Session>>('sessions', {});
      for (const [k, s] of Object.entries(sessions)) if (s.exp < Date.now()) delete sessions[k];
      sessions[await hashToken(token)] = { user: id, name: appName, at: Date.now(), exp: Date.now() + SESSION_DAYS * 86400_000 };
      this.put('sessions', sessions);
      this.log('info', `${appName} signed in`);
      return json({ user: id, name: appName }, 200, { 'Set-Cookie': setCookie(token) });
    }
    if (!allowed(id, this.env.ALLOWED_LOGINS)) return json({ error: 'This NKERP user is not allowed in Najaf Transport' }, 403);
    let who: { user: string; name: string };
    try { who = await new Nkerp(() => ({ id, password })).verify(); }
    catch (e) {
      if (e instanceof NkerpError && e.badLogin) {
        const x = f && f.until > Date.now() ? f : { n: 0, until: Date.now() + 15 * 60_000 };
        x.n++; this.fails.set(ip, x);
        return json({ error: 'NKERP did not accept this user name and password' }, 401);
      }
      return json({ error: `NKERP could not be reached: ${(e as Error).message}` }, 502);
    }
    this.fails.delete(ip);
    const token = newToken();
    const sessions = this.get<Record<string, Session>>('sessions', {});
    for (const [k, s] of Object.entries(sessions)) if (s.exp < Date.now()) delete sessions[k];
    sessions[await hashToken(token)] = { user: id, name: who.name || id, at: Date.now(), exp: Date.now() + SESSION_DAYS * 86400_000 };
    this.put('sessions', sessions);
    // keep this login for the sync, and use it from now on
    const logins = this.get<Record<string, StoredLogin>>('logins', {});
    logins[id.toLowerCase()] = { id, secret: await seal(password, this.env.APP_SECRET), at: Date.now() };
    this.put('logins', logins);
    this.cred = { id, password };
    this.nkerp.reset();
    this.log('info', `${who.name || id} signed in`);
    if (!this.get<SyncStatus>('sync', {}).nkerpOk) this.ctx.waitUntil(this.tick(true));
    return json({ user: id, name: who.name || id }, 200, { 'Set-Cookie': setCookie(token) });
  }

  /* ---------- jobs ---------- */

  private lists(from: string, to: string): Lists {
    const lists = this.get<Record<string, ListCache>>('lists', {});
    const out: Lists = { arrival: [], departure: [], transfer: [] };
    // departures a day later can leave Najaf on the last day of the window
    for (const [k, v] of Object.entries(lists)) {
      const date = k.split('/')[0];
      if (date < from || date > addDays(to, 1)) continue;
      out.arrival.push(...(v.rows.arrival ?? []));
      out.departure.push(...(v.rows.departure ?? []));
      out.transfer.push(...(v.rows.transfer ?? []));
    }
    return out;
  }

  jobs(from: string, to: string) {
    const atraf: Record<string, AtrafDay> = {};
    for (const [k, v] of Object.entries(this.atraf())) if (v.date >= from && v.date <= to) atraf[k] = v;
    return buildJobs(this.lists(addDays(from, -1), to), atraf, this.get('times', {}), this.allocs(), this.settings(), from, to);
  }

  /** Keep each booked line's labels (groups, tour IDs, pax, route) so the accounts stay right after NKERP forgets a day. */
  private snapshot() {
    const allocs = this.allocs();
    if (!allocs.length) return;
    const dates = allocs.map((a) => a.date).sort();
    const jobs = this.jobs(dates[0] < addDays(today(), -40) ? addDays(today(), -40) : dates[0], dates[dates.length - 1]);
    const byKey = new Map(jobs.map((j) => [j.key, j]));
    const m = this.masters();
    let changed = false;
    for (const a of allocs) {
      const job = byKey.get(a.job);
      if (!job) continue;
      const v = lineView(a, job, m);
      const snap = { groups: v.groups, codes: v.codes, pax: v.pax, route: v.route, time: v.time };
      if (JSON.stringify(snap) !== JSON.stringify(a.snap)) { a.snap = snap; changed = true; }
    }
    if (changed) this.put('allocs', allocs);
  }

  board(user = '', from?: string, to?: string): BoardState {
    const s = this.settings();
    const t = today();
    const f = from ?? addDays(t, -PAST_DAYS), e = to ?? addDays(t, s.daysAhead);
    const atraf: Record<string, AtrafDay> = {};
    for (const [k, v] of Object.entries(this.atraf())) if (v.date >= f && v.date <= e) atraf[k] = v;
    return {
      now: Date.now(), today: t, from: f, to: e, user, jobs: this.jobs(f, e),
      allocations: this.allocs().filter((a) => a.date >= f && a.date <= e),
      times: this.get('times', {}), atraf, tourHotels: this.get('tourHotels', {}), masters: this.masters(),
      wajba: this.get<WajbaMove[]>('wajba', []), files: this.get<FileMeta[]>('files', []), maintenance: this.get<Maintenance[]>('maint', []),
      settings: s,
      sync: {
        ...this.get<SyncStatus>('sync', {}), running: Boolean(this.running), syncUser: this.cred?.id,
        sheetUrl: this.env.SHEET_ID ? `https://docs.google.com/spreadsheets/d/${this.env.SHEET_ID}/edit` : undefined,
        wajbaUrl: this.env.WAJBA_SHEET_ID ? `https://docs.google.com/spreadsheets/d/${this.env.WAJBA_SHEET_ID}/edit` : undefined,
        njfUrl: this.env.NJF_SHEET_ID ? `https://docs.google.com/spreadsheets/d/${this.env.NJF_SHEET_ID}/edit${this.env.NJF_GID ? `#gid=${this.env.NJF_GID}` : ''}` : undefined,
      },
      log: this.get<SyncEvent[]>('log', []).slice(0, 60),
    };
  }

  /* ---------- sync ---------- */

  tick(force = false) {
    if (this.running) return this.running;
    // the alarm and the cron both call this; one run a minute is enough
    if (!force && Date.now() - (this.get<SyncStatus>('sync', {}).lastRun ?? 0) < 45_000) return Promise.resolve();
    this.running = this.sync(force).finally(() => { this.running = null; });
    return this.running;
  }

  private async sync(force: boolean) {
    const started = Date.now();
    const status = this.get<SyncStatus>('sync', {});
    status.lastRun = started;
    const problems: string[] = [];
    await this.pullNkerp(force).then(() => { status.nkerpOk = Date.now(); }, (e) => problems.push(`NKERP: ${(e as Error).message}`));
    if (this.env.NJF_SHEET_ID) {
      try { await this.pullNjf(); status.njfOk = Date.now(); } catch (e) { problems.push(`NJF - 26: ${(e as Error).message}`); }
    }
    try { this.snapshot(); } catch (e) { problems.push(`Labels: ${(e as Error).message}`); }
    if (this.sheetClient()) {
      try { await this.syncSheet(force); status.sheetOk = Date.now(); } catch (e) { problems.push(`Sheet: ${(e as Error).message}`); }
    }
    status.error = problems.join(' · ') || undefined;
    if (!problems.length) status.lastOk = Date.now();
    status.ms = Date.now() - started;
    this.put('sync', status);
    const lastErr = this.get<string>('lastError', '');
    if (problems.length && problems.join() !== lastErr) this.log('error', problems.join(' · '));
    if (!problems.length && lastErr) this.log('info', 'Sync recovered');
    this.put('lastError', problems.join());
  }

  private async pullNkerp(force: boolean) {
    await this.loadCred();
    const s = this.settings();
    const t = today();
    const lists = this.get<Record<string, ListCache>>('lists', {});
    const now = Date.now();
    type Item = { date: string; list: ListName; due: number; hot: boolean };
    const items: Item[] = [];
    for (const date of range(addDays(t, -1), addDays(t, s.daysAhead + 1))) for (const list of LIST_NAMES) {
      const age = now - (lists[`${date}/${list}`]?.at ?? 0);
      const hot = date >= t && date <= addDays(t, 2);
      const every = hot ? 0 : date <= addDays(t, 4) ? 4 * 60_000 : 15 * 60_000;
      if (force || age >= every) items.push({ date, list, due: age - every, hot });
    }
    for (const date of range(addDays(t, -PAST_DAYS), addDays(t, -2))) for (const list of LIST_NAMES) {
      const age = now - (lists[`${date}/${list}`]?.at ?? 0);
      if (age >= 6 * 3600_000) items.push({ date, list, due: age - 1e12, hot: false });
    }
    items.sort((a, b) => Number(b.hot) - Number(a.hot) || b.due - a.due);
    const picked = items.slice(0, force ? 70 : 24);
    const before = new Set<string>();
    for (const [k, v] of Object.entries(lists)) if (k.split('/')[0] >= t && k.split('/')[0] <= addDays(t, 1)) for (const r of [...(v.rows.arrival ?? []), ...(v.rows.departure ?? [])]) before.add(`${r.code}|${k}`);
    let failed: Error | null = null;
    await pool(picked, 6, async (j) => {
      if (failed instanceof NkerpError && failed.badLogin) return;
      try {
        const rows = await this.nkerp.list(j.list, j.date);
        lists[`${j.date}/${j.list}`] = { rows: rowsFromList(j.list, j.date, rows), at: Date.now() };
      } catch (e) { failed ??= e as Error; }
    });
    for (const k of Object.keys(lists)) if (k.split('/')[0] < addDays(t, -120)) delete lists[k];
    this.put('lists', lists);
    if (failed && (failed as NkerpError).badLogin && this.cred) {
      // that password no longer works: stop using it until its owner signs in again
      const logins = this.get<Record<string, StoredLogin>>('logins', {});
      const l = logins[this.cred.id.toLowerCase()];
      if (l) { l.failedAt = Date.now(); this.put('logins', logins); }
      this.log('warn', `NKERP no longer accepts the login of ${this.cred.id}; the sync waits for the next sign-in`);
      this.cred = null;
    }
    // new tours on today's and tomorrow's arrivals and departures
    if (before.size) {
      const fresh: string[] = [];
      for (const [k, v] of Object.entries(lists)) {
        const d = k.split('/')[0];
        if (d < t || d > addDays(t, 1)) continue;
        for (const r of [...(v.rows.arrival ?? []), ...(v.rows.departure ?? [])]) if (!before.has(`${r.code}|${k}`)) fresh.push(`${r.code} ${r.group} (${k.split('/')[1]} ${r.flight}, ${r.pax} pax)`);
      }
      if (fresh.length) this.log('info', `New in NKERP: ${fresh.slice(0, 8).join(', ')}${fresh.length > 8 ? ` and ${fresh.length - 8} more` : ''}`);
    }
    if (failed && picked.length) throw failed;
  }

  private sheetClient() {
    if (!this.sheets && this.env.GOOGLE_SERVICE_ACCOUNT_JSON && this.env.SHEET_ID) this.sheets = new Sheets(JSON.parse(this.env.GOOGLE_SERVICE_ACCOUNT_JSON), this.env.SHEET_ID);
    return this.sheets;
  }

  /** NJF - 26 is read with the service account when there is one, else with an API key (the workbook is link-readable). */
  private njfClient() {
    if (this.njfSheets || !this.env.NJF_SHEET_ID) return this.njfSheets;
    const auth: SheetsAuth | null = this.env.GOOGLE_SERVICE_ACCOUNT_JSON ? JSON.parse(this.env.GOOGLE_SERVICE_ACCOUNT_JSON)
      : this.env.GOOGLE_API_KEY ? { apiKey: this.env.GOOGLE_API_KEY } : null;
    if (auth) this.njfSheets = new Sheets(auth, this.env.NJF_SHEET_ID);
    return this.njfSheets;
  }

  /**
   * Every minute: the Atraaf 1 (Hannaanah) and Atraaf 2 (Moulana Rushaid) lists of NJF - 26 become the app's Atraaf
   * days, from a week back on. With a Google key it uses the Sheets API; without one it reads the tab through its share
   * link. Read only: nothing is written to that Sheet.
   */
  private async pullNjf() {
    const sheets = this.njfClient();
    let values: unknown[][];
    if (sheets) [values] = await sheets.read([NJF_RANGE(this.env.NJF_TAB || 'NJF - 26')], true);
    else if (this.env.NJF_GID) values = await readNjfByLink(this.env.NJF_SHEET_ID!, this.env.NJF_GID);
    else return;
    const lists = parseNjf(values ?? []);
    if (!lists.length) throw new Error('no Atraaf lists found on the tab (has its layout changed?)');
    const booked = new Set(this.allocs().map((a) => a.job));
    const first = !this.get<SyncStatus>('sync', {}).njfOk;
    const r = mergeNjf(this.atraf(), lists, addDays(today(), -PAST_DAYS), booked);
    if (!r.changed) return;
    this.put('atraf', r.atraf);
    if (first) this.log('info', `NJF - 26 connected: ${r.changes.length} Atraaf days updated`);
    else this.log('info', `NJF - 26: ${r.changes.slice(0, 6).join(', ')}${r.changes.length > 6 ? ` and ${r.changes.length - 6} more` : ''}`);
    this.ctx.waitUntil(this.syncSheet(false).catch(() => undefined));
  }

  /** The accounts Google Sheet is optional: without SHEET_ID and a service account the app keeps its accounts itself. */
  private syncSheet(force: boolean) {
    const sheets = this.sheetClient();
    if (!sheets) return Promise.resolve();
    const job = this.sheetLock.then(async () => {
      const mem = this.get<SheetMemory>('sheet', EMPTY_SHEET);
      if (!mem.ready) { await ensureLayout(sheets, mem); force = true; this.log('info', 'Accounts sheet tabs created'); }
      const allocs = this.allocs();
      const dates = allocs.map((a) => a.date).sort();
      const jobs = dates.length ? this.jobs(dates[0], dates[dates.length - 1]) : [];
      await writeAll(sheets, mem, allocs, jobs, this.masters(), force);
      this.put('sheet', mem);
      const st = this.get<SyncStatus>('sync', {});
      st.sheetOk = Date.now();
      this.put('sync', st);
    });
    this.sheetLock = job.catch(() => undefined);
    return job;
  }

  /** A once-a-minute alarm keeps the sync going on its own, whether or not the cron fires. */
  private async ensureAlarm(reset = false) {
    if (reset || !(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 60_000);
  }

  async alarm() {
    try { await this.tick(); } finally { await this.ensureAlarm(true); }
  }

  /** Called by the cron. */
  async heartbeat() {
    await this.ensureAlarm();
    await this.tick();
  }

  /**
   * One-off handover to the najaf-transport Worker, which binds this Durable Object by name and calls this over RPC.
   * It is not reachable from the web (no route calls it). The logins are passed so the same people can sign in there.
   */
  async exportForTransport() {
    const logins: { id: string; password: string; at: number; failed: boolean }[] = [];
    for (const l of Object.values(this.get<Record<string, StoredLogin>>('logins', {}))) {
      const password = await unseal(l.secret, this.env.APP_SECRET);
      if (password) logins.push({ id: l.id, password, at: l.at, failed: Boolean(l.failedAt) });
    }
    const appLogins = (this.env.APP_LOGINS ?? '').split(',').map((entry) => {
      const [id, password, ...name] = entry.split(':').map((x) => x.trim());
      return id && password ? { id, password, name: name.join(':') || id } : null;
    }).filter(Boolean);
    return {
      at: Date.now(), masters: this.masters(), allocs: this.allocs(), atraf: this.atraf(), tourHotels: this.get('tourHotels', {}),
      times: this.get('times', {}), wajba: this.get('wajba', []), maint: this.get('maint', []), settings: this.settings(),
      lists: this.get<Record<string, ListCache>>('lists', {}), logins, appLogins,
    };
  }

  /* ---------- files (maintenance papers, Excel lists) ---------- */

  private async upload(req: Request, url: URL, who: string) {
    const name = txt(url.searchParams.get('name'), 160) || 'file';
    const category = (['maintenance', 'list', 'other'] as const).find((c) => c === url.searchParams.get('category')) ?? 'other';
    const data = new Uint8Array(await req.arrayBuffer());
    if (!data.length) return json({ error: 'The file is empty' }, 400);
    if (data.length > MAX_FILE) return json({ error: 'Files can be up to 25 MB' }, 413);
    const id = newId('F');
    this.ctx.storage.transactionSync(() => {
      for (let i = 0; i * CHUNK < data.length; i++) this.sql.exec('INSERT INTO blobs (id, part, data) VALUES (?, ?, ?)', id, i, data.slice(i * CHUNK, (i + 1) * CHUNK).buffer);
    });
    const files = this.get<FileMeta[]>('files', []);
    files.unshift({
      id, name, type: txt(req.headers.get('content-type'), 120) || 'application/octet-stream', size: data.length, category,
      car: txt(url.searchParams.get('car')) || undefined, note: txt(url.searchParams.get('note'), 200) || undefined, at: Date.now(), by: who,
    });
    this.put('files', files);
    this.log('info', `${who} added ${name}`);
    return null;
  }

  private download(id: string) {
    const meta = this.get<FileMeta[]>('files', []).find((f) => f.id === id);
    if (!meta) return json({ error: 'File not found' }, 404);
    const parts = this.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM blobs WHERE id = ? ORDER BY part', id).toArray();
    const out = new Uint8Array(parts.reduce((s, p) => s + p.data.byteLength, 0));
    let at = 0;
    for (const p of parts) { out.set(new Uint8Array(p.data), at); at += p.data.byteLength; }
    return new Response(out, {
      headers: {
        'Content-Type': meta.type || 'application/octet-stream', 'Cache-Control': 'private, no-store',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(meta.name)}`,
      },
    });
  }

  /* ---------- API ---------- */

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/api\//, '');
    this.ctx.waitUntil(this.ensureAlarm());

    if (path === 'login' && req.method === 'POST') return this.login(req, await req.json().catch(() => ({})) as Record<string, unknown>);
    if (path === 'logout' && req.method === 'POST') {
      const token = readCookie(req);
      if (token) { const s = this.get<Record<string, Session>>('sessions', {}); delete s[await hashToken(token)]; this.put('sessions', s); }
      return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
    }
    const me = await this.session(req);
    if (path === 'session') return me ? json({ user: me.user, name: me.name }) : json({ error: 'Sign in with your NKERP login', auth: true }, 401);
    if (!me) return json({ error: 'Sign in with your NKERP login', auth: true }, 401);
    const who = me.name || me.user;

    if (path.startsWith('files/') && req.method === 'GET') return this.download(path.slice(6));
    if (path === 'files' && req.method === 'POST') return (await this.upload(req, url, who)) ?? json(this.board(who));

    const body = req.method === 'POST' ? await req.json().catch(() => ({})) as any : {};
    const reply = () => json(this.board(who));
    const after = () => this.ctx.waitUntil(this.syncSheet(false).catch((e) => this.log('error', `Sheet: ${(e as Error).message}`)));

    if (path === 'board' && req.method === 'GET') {
      if (!this.get<SyncStatus>('sync', {}).lastRun) this.ctx.waitUntil(this.tick(true));
      return reply();
    }
    if (path === 'range' && req.method === 'GET') {
      const from = url.searchParams.get('from'), to = url.searchParams.get('to');
      if (!isDate(from) || !isDate(to) || from > to) return json({ error: 'Pick a start and end date' }, 400);
      return json(this.range(from, to));
    }
    if (path === 'sync' && req.method === 'POST') { await this.tick(true); return reply(); }
    if (req.method !== 'POST') return json({ error: 'Not found' }, 404);

    switch (path) {
      case 'alloc': {
        const allocs = this.allocs();
        const a = body as Partial<Allocation>;
        if (!a.job || !isDate(a.date)) return json({ error: 'The booking needs a job and a date' }, 400);
        if (!a.vehicle || !this.masters().vehicles.some((v) => v.id === a.vehicle)) return json({ error: 'Pick a vehicle (add vehicles in Lists first)' }, 400);
        if (a.time && !isTime(a.time)) return json({ error: 'The time is not valid' }, 400);
        const i = a.id ? allocs.findIndex((x) => x.id === a.id) : -1;
        const now = Date.now();
        const clean: Partial<Allocation> = { ...a, qty: Math.max(1, Math.min(99, Number(a.qty) || 1)), driver: txt(a.driver, 40), route: txt(a.route, 40).toUpperCase() || undefined, note: txt(a.note, 140) || undefined };
        if (i >= 0) allocs[i] = { ...allocs[i], ...clean, id: allocs[i].id, createdAt: allocs[i].createdAt, updatedAt: now } as Allocation;
        else {
          const id = newId('L');
          allocs.push({ qty: 1, driver: '', price: null, nida: false, ...clean, id, job: a.job === 'private|new' ? `private|${id}` : a.job, createdAt: now, updatedAt: now } as Allocation);
        }
        this.put('allocs', allocs);
        this.snapshot();
        after();
        return reply();
      }
      case 'alloc/delete':
        this.put('allocs', this.allocs().filter((a) => a.id !== body.id));
        after();
        return reply();
      case 'voucher': {
        const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
        const voucher = txt(body.voucher, 40);
        const allocs = this.allocs();
        for (const id of ids) {
          const [aid, nida] = String(id).split('#');
          const a = allocs.find((x) => x.id === aid);
          if (!a) continue;
          if (nida) a.nidaVoucher = voucher; else a.voucher = voucher;
          a.updatedAt = Date.now();
        }
        this.put('allocs', allocs);
        after();
        return isDate(body.from) && isDate(body.to) ? json(this.range(body.from, body.to)) : reply();
      }
      case 'time': {
        const times = this.get<Record<string, string>>('times', {});
        if (isTime(body.time)) times[body.key] = body.time; else delete times[body.key];
        this.put('times', times);
        this.snapshot();
        after();
        return reply();
      }
      case 'settings': {
        const cur = this.get<Partial<Settings>>('settings', {});
        for (const k of ['leadBA', 'leadNA'] as const) if (body[k] != null) { const n = Number(body[k]); if (Number.isFinite(n) && n >= 0 && n <= 24) cur[k] = n; }
        for (const k of ['timeNK', 'timeKN'] as const) if (typeof body[k] === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(body[k])) cur[k] = body[k];
        this.put('settings', cur);
        this.snapshot();
        after();
        return reply();
      }
      case 'masters': {
        const list = MASTER_NAMES.find((n) => n === body.list);
        if (!list || !Array.isArray(body.rows)) return json({ error: 'Unknown list' }, 400);
        const m = this.get<Partial<Masters>>('masters', {});
        const vehicleIds = new Set<string>((list === 'vehicles' ? body.rows : m.vehicles ?? []).map((v: { id?: string }) => String(v.id ?? '')).filter(Boolean));
        const rows = (body.rows as Record<string, unknown>[]).slice(0, 2000).map((r) => cleanRow(list, r, vehicleIds)).filter(Boolean);
        (m as Record<string, unknown>)[list] = rows;
        this.put('masters', m);
        this.snapshot();
        after();
        return reply();
      }
      case 'atraf': {
        const type = body.type === 'atrafH' || body.type === 'atrafR' ? body.type : null;
        if (!type || !isDate(body.date)) return json({ error: 'Pick the Atraf and the date' }, 400);
        const key = `${type}|${body.date}`;
        const tours = (Array.isArray(body.tours) ? body.tours : []).slice(0, 400).map((t: Record<string, unknown>) => {
          const pax = num(t.pax) ?? 0;
          return { code: txt(t.code, 40), group: txt(t.group), leader: txt(t.leader) || undefined, pax, notGoing: Math.min(pax, num(t.notGoing) ?? 0), hotel: txt(t.hotel, 40) || undefined };
        }).filter((t: { code: string; group: string; pax: number }) => (t.code || t.group) && t.pax > 0);
        const all = this.atraf();
        const old = all[key];
        if (old?.source === 'sheet') {
          // tours and pax stay as NJF - 26 has them; the desk's "not going" is kept per tour ID
          const typed = new Map<string, number>();
          for (const t of tours) if (t.code) typed.set(t.code, (typed.get(t.code) ?? 0) + t.notGoing);
          const left = new Map(typed);
          const kept = old.tours.map((t) => {
            const n = Math.min(t.pax, left.get(t.code) ?? 0);
            if (left.has(t.code)) left.set(t.code, (left.get(t.code) ?? 0) - n);
            return { ...t, notGoing: typed.has(t.code) ? n : t.notGoing };
          });
          all[key] = { ...old, time: isTime(body.time) ? body.time : old.time, tours: kept, note: txt(body.note, 200) || undefined, updatedAt: Date.now() };
        } else all[key] = { key, type, date: body.date, time: isTime(body.time) ? body.time : undefined, tours, note: txt(body.note, 200) || undefined, updatedAt: Date.now() };
        this.put('atraf', all);
        this.snapshot();
        after();
        return reply();
      }
      case 'atraf/delete': {
        if (this.allocs().some((a) => a.job === body.key)) return json({ error: 'Remove its vehicles first' }, 400);
        if (this.atraf()[body.key]?.source === 'sheet') return json({ error: 'This Atraf comes from the NJF - 26 Sheet: remove it there' }, 400);
        const all = this.atraf(); delete all[body.key]; this.put('atraf', all);
        return reply();
      }
      case 'hotel': {
        const map = this.get<Record<string, string>>('tourHotels', {});
        const codes: string[] = Array.isArray(body.codes) ? body.codes.map((c: unknown) => txt(c, 40)).filter(Boolean) : [];
        for (const c of codes) { if (body.hotel) map[c] = txt(body.hotel, 40); else delete map[c]; }
        this.put('tourHotels', map);
        return reply();
      }
      case 'wajba': {
        const kind = body.kind === 'in' ? 'in' : 'out';
        const qty = num(body.qty);
        if (!isDate(body.date) || !txt(body.item, 40) || !qty) return json({ error: 'Pick the item and type how many' }, 400);
        const moves = this.get<WajbaMove[]>('wajba', []);
        const move: WajbaMove = {
          id: txt(body.id, 40) || newId('W'), date: body.date, item: txt(body.item, 40), kind, qty, tour: txt(body.tour, 40) || undefined,
          group: txt(body.group) || undefined, note: txt(body.note, 200) || undefined, createdAt: Date.now(), by: who,
        };
        const i = moves.findIndex((x) => x.id === move.id);
        if (i >= 0) moves[i] = { ...move, createdAt: moves[i].createdAt }; else moves.push(move);
        this.put('wajba', moves);
        return reply();
      }
      case 'wajba/delete':
        this.put('wajba', this.get<WajbaMove[]>('wajba', []).filter((x) => x.id !== body.id));
        return reply();
      case 'maint': {
        if (!isDate(body.date) || !txt(body.car) || !txt(body.work, 300)) return json({ error: 'Type the date, the car and the work done' }, 400);
        const list = this.get<Maintenance[]>('maint', []);
        const rec: Maintenance = {
          id: txt(body.id, 40) || newId('M'), date: body.date, car: txt(body.car), work: txt(body.work, 300), cost: num(body.cost), km: num(body.km),
          next: isDate(body.next) ? body.next : undefined, note: txt(body.note, 300) || undefined, createdAt: Date.now(), by: who,
        };
        const i = list.findIndex((x) => x.id === rec.id);
        if (i >= 0) list[i] = { ...rec, createdAt: list[i].createdAt }; else list.push(rec);
        this.put('maint', list);
        return reply();
      }
      case 'maint/delete':
        this.put('maint', this.get<Maintenance[]>('maint', []).filter((x) => x.id !== body.id));
        return reply();
      case 'files/delete': {
        const files = this.get<FileMeta[]>('files', []);
        const f = files.find((x) => x.id === body.id);
        if (!f) return reply();
        this.sql.exec('DELETE FROM blobs WHERE id = ?', f.id);
        this.put('files', files.filter((x) => x.id !== f.id));
        this.log('info', `${who} removed ${f.name}`);
        return reply();
      }
    }
    return json({ error: 'Not found' }, 404);
  }

  private range(from: string, to: string) {
    const m = this.masters();
    const jobs = this.jobs(from, to);
    const allocations = this.allocs().filter((a) => a.date >= from && a.date <= to);
    return { from, to, jobs, allocations, masters: m, rows: accountRows(allocations, jobs, m, from, to) };
  }
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
});

const SECURITY = {
  'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff',
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      const origin = req.headers.get('origin');
      if (req.method !== 'GET' && origin && origin !== url.origin) return json({ error: 'Invalid origin' }, 403);
      return env.TRANSPORT.getByName('najaf').fetch(req);
    }
    if (url.pathname === '/favicon.ico') return new Response(null, { status: 204 });
    return new Response(APP as string, { headers: SECURITY });
  },
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(env.TRANSPORT.getByName('najaf').heartbeat());
  },
};
