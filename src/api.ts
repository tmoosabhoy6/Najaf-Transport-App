import type { AccountRow, Allocation, AtrafDay, BoardState, Job, Maintenance, Masters, MasterName, Settings, WajbaMove } from '../shared/types.ts';

export interface RangeData { from: string; to: string; jobs: Job[]; allocations: Allocation[]; masters: Masters; rows: AccountRow[] }

/** The session ended or was never there: the app shows the lock screen. */
export class AuthError extends Error {}
let onAuth: () => void = () => undefined;
export const whenSignedOut = (fn: () => void) => { onAuth = fn; };

async function call<T>(path: string, body?: unknown, init?: RequestInit): Promise<T> {
  const res = await fetch('/api/' + path, init ?? (body === undefined ? { cache: 'no-store' } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }));
  const j = await res.json().catch(() => ({ error: `The server answered ${res.status}` }));
  if (res.status === 401 && j.auth) { onAuth(); throw new AuthError(j.error); }
  if (!res.ok || j.error) throw new Error(j.error || `The server answered ${res.status}`);
  return j as T;
}

export const api = {
  session: () => call<{ user: string; name: string }>('session'),
  login: (id: string, password: string) => call<{ user: string; name: string }>('login', { id, password }),
  logout: () => call<{ ok: boolean }>('logout', {}),
  board: () => call<BoardState>('board'),
  sync: () => call<BoardState>('sync', {}),
  save: (a: Partial<Allocation>) => call<BoardState>('alloc', a),
  remove: (id: string) => call<BoardState>('alloc/delete', { id }),
  time: (key: string, time: string | null) => call<BoardState>('time', { key, time }),
  settings: (s: Partial<Settings>) => call<BoardState>('settings', s),
  masters: (list: MasterName, rows: unknown[]) => call<BoardState>('masters', { list, rows }),
  atraf: (a: Omit<AtrafDay, 'key' | 'updatedAt'>) => call<BoardState>('atraf', a),
  atrafDelete: (key: string) => call<BoardState>('atraf/delete', { key }),
  hotel: (codes: string[], hotel: string | null) => call<BoardState>('hotel', { codes, hotel }),
  wajba: (m: Partial<WajbaMove>) => call<BoardState>('wajba', m),
  wajbaDelete: (id: string) => call<BoardState>('wajba/delete', { id }),
  maint: (m: Partial<Maintenance>) => call<BoardState>('maint', m),
  maintDelete: (id: string) => call<BoardState>('maint/delete', { id }),
  upload: (file: File, category: string, car?: string) => call<BoardState>(
    `files?${new URLSearchParams({ name: file.name, category, ...(car ? { car } : {}) })}`, undefined,
    { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file },
  ),
  fileDelete: (id: string) => call<BoardState>('files/delete', { id }),
  range: (from: string, to: string) => call<RangeData>(`range?from=${from}&to=${to}`),
  voucher: (ids: string[], voucher: string, from: string, to: string) => call<RangeData>('voucher', { ids, voucher, from, to }),
};
