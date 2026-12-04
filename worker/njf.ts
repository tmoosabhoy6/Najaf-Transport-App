/**
 * The Najaf Ziyarat schedule, "NJF - 26" in the MEMS - DB workbook, read every minute for the Atraaf lists.
 *
 * The tab is a stack of date blocks. Each block starts at a date heading in column A ("4/12/2026" or
 * "Sat, 5 Dec 2026") and holds five programs side by side, each four columns wide (Tour ID, Group, Group Leader,
 * Pax). Atraaf 1 (Hannaanah) is L:O and Atraaf 2 (Moulana Rushaid) is Q:T. Under each program's "Tour ID"
 * header come its tours, down to the next date heading. The row just above "Tour ID" holds the start time in
 * the Pax column; "12:00 AM", blank or "#N/A" there means no time was set.
 *
 * Only the Sheet's own text is read; nothing is ever written to it.
 */
import { parseClock } from '../shared/barnamaj.ts';
import type { AtrafDay } from '../shared/types.ts';

export type AtrafType = AtrafDay['type'];

/** Column of each Atraaf's "Tour ID" (0-based: L = 11, Q = 16). */
export const NJF_COLUMNS: Record<AtrafType, number> = { atrafH: 11, atrafR: 16 };
/** What the app reads: column A (date headings) to T (the end of Moulana Rushaid). */
export const NJF_RANGE = (tab: string) => `'${tab.replace(/'/g, "''")}'!A1:T`;

export interface NjfTour { code: string; group: string; leader?: string; pax: number }
export interface NjfAtraf { type: AtrafType; date: string; time?: string; tours: NjfTour[] }

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const cell = (row: unknown[] | undefined, c: number) => {
  const v = row?.[c];
  return v == null ? '' : String(v).replace(/\s+/g, ' ').trim();
};
const iso = (y: number, m: number, d: number) => {
  if (y < 2020 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  // 31/2 and friends are not dates
  return new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s ? s : null;
};

/** A date heading as the Sheet shows it: "4/12/2026" (day first), "Sat, 5 Dec 2026", "2026-12-05". */
export function headingDate(text: string): string | null {
  const s = text.trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1]));
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(?:[A-Za-z]+,?\s+)?(\d{1,2})\s+([A-Za-z]{3,})\.?,?\s+(\d{4})$/);
  if (m) { const mo = MONTHS[m[2].slice(0, 3).toLowerCase()]; return mo ? iso(Number(m[3]), mo, Number(m[1])) : null; }
  return null;
}

/** The start time over a program's list; "12:00 AM" is the Sheet's "not set". */
function clockOf(text: string): string | undefined {
  if (!/\d/.test(text) || /#/.test(text)) return undefined;
  const t = parseClock(text);
  return t && t !== '00:00' ? t : undefined;
}

const paxOf = (text: string) => {
  const n = Number(text.replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

/** Every Atraaf list on the tab, one per date and Atraaf (lists split over two headers on one date are joined). */
export function parseNjf(values: unknown[][]): NjfAtraf[] {
  const heads: { row: number; date: string }[] = [];
  for (let r = 0; r < values.length; r++) {
    const d = headingDate(cell(values[r], 0));
    if (d) heads.push({ row: r, date: d });
  }
  const out = new Map<string, NjfAtraf>();
  for (const [type, c0] of Object.entries(NJF_COLUMNS) as [AtrafType, number][]) {
    for (let r = 0; r < values.length; r++) {
      if (cell(values[r], c0).toLowerCase() !== 'tour id') continue;
      // the block's date: the last date heading at or above the header
      let date: string | null = null;
      let next = values.length;
      for (const h of heads) {
        if (h.row <= r) date = h.date;
        else { next = h.row; break; }
      }
      if (!date) continue;
      const key = `${type}|${date}`;
      const day = out.get(key) ?? { type, date, tours: [] };
      day.time ??= clockOf(cell(values[r - 1], c0 + 3));
      // tours run down to the next date heading (or the next "Tour ID" of this program, whichever comes first)
      for (let i = r + 1; i < next; i++) {
        const row = values[i];
        if (cell(row, c0).toLowerCase() === 'tour id') break;
        const code = cell(row, c0), group = cell(row, c0 + 1), leader = cell(row, c0 + 2), pax = paxOf(cell(row, c0 + 3));
        if (code.startsWith('#') || group.startsWith('#')) continue;
        if (!code && !group) continue;
        if (!/^\d/.test(code) && !pax) continue;
        day.tours.push({ code, group, leader: leader || undefined, pax });
      }
      out.set(key, day);
    }
  }
  return [...out.values()].filter((d) => d.tours.length).sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
}

/** A CSV file (the Sheet's "download as CSV" link) as rows of cells: quoted cells, commas and line breaks inside them. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cellText = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cellText += '"'; i++; } else quoted = false; }
      else cellText += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cellText); cellText = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cellText); rows.push(row); row = []; cellText = '';
    } else cellText += ch;
  }
  if (cellText || row.length) { row.push(cellText); rows.push(row); }
  return rows;
}

/** The tab as shown, read through its share link (the workbook can be viewed by anyone with the link): no key needed. */
export async function readNjfByLink(sheetId: string, gid: string): Promise<string[][]> {
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/export?format=csv&gid=${encodeURIComponent(gid)}`, {
    redirect: 'follow', signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  if (!res.ok || /^\s*<(!doctype|html)/i.test(text)) throw new Error(`could not read the Sheet by its link (${res.status}): is it still shared "anyone with the link"?`);
  return parseCsv(text);
}

/** The app's default start times when the Sheet shows none (from 26 Nov 2026: Hannaanah 1:30 PM, Moulana Rushaid 8:00 AM). */
export const DEFAULT_ATRAF_TIME: Record<AtrafType, string> = { atrafH: '13:30', atrafR: '08:00' };

export interface MergeResult { atraf: Record<string, AtrafDay>; changes: string[]; changed: boolean }

/**
 * Put the Sheet's lists into the app's Atraaf days, for dates from `from` on.
 *  - Tours, groups, leaders and pax come from the Sheet; the desk's "not going" and hotel stay with their tour ID.
 *  - The time is the Sheet's when it shows one; otherwise the day keeps the time it had, or the default.
 *  - A day that came from the Sheet and is no longer on it goes, unless vehicles are booked on it (then it stays, empty).
 *  - Days the desk typed by hand on dates the Sheet has nothing for are left alone.
 */
export function mergeNjf(current: Record<string, AtrafDay>, sheet: NjfAtraf[], from: string, booked: Set<string>, now = Date.now()): MergeResult {
  const atraf: Record<string, AtrafDay> = { ...current };
  const changes: string[] = [];
  const seen = new Set<string>();
  const label = (d: { type: AtrafType; date: string }) => `${d.type === 'atrafH' ? 'Hannaanah' : 'Rushaid'} ${d.date.slice(8)}/${d.date.slice(5, 7)}`;
  for (const s of sheet) {
    if (s.date < from) continue;
    const key = `${s.type}|${s.date}`;
    seen.add(key);
    const old = current[key];
    // the desk's "not going" and hotel, matched by tour ID (a tour listed twice is matched in order)
    const kept = new Map<string, AtrafDay['tours']>();
    for (const t of old?.tours ?? []) if (t.code) kept.set(t.code, [...(kept.get(t.code) ?? []), t]);
    const tours = s.tours.map((t) => {
      const was = t.code ? kept.get(t.code)?.shift() : undefined;
      return {
        code: t.code, group: t.group, leader: t.leader, pax: t.pax,
        notGoing: Math.min(t.pax, was?.notGoing ?? 0), hotel: was?.hotel,
      };
    });
    const time = s.time ?? old?.time ?? DEFAULT_ATRAF_TIME[s.type];
    const next: AtrafDay = { key, type: s.type, date: s.date, time, tours, note: old?.note, source: 'sheet', updatedAt: old?.updatedAt ?? now };
    const same = old && old.source === 'sheet' && old.time === next.time && JSON.stringify(old.tours) === JSON.stringify(next.tours);
    if (same) continue;
    next.updatedAt = now;
    atraf[key] = next;
    const before = old?.tours.reduce((n, t) => n + t.pax, 0) ?? 0;
    const after = tours.reduce((n, t) => n + t.pax, 0);
    if (!old) changes.push(`${label(s)}: ${after} pax`);
    else if (before !== after) changes.push(`${label(s)}: ${before} → ${after} pax`);
    else if (old.time !== next.time) changes.push(`${label(s)}: time ${next.time}`);
    else if (old.source !== 'sheet') changes.push(`${label(s)}: now from NJF - 26`);
    else changes.push(`${label(s)}: tours changed`);
  }
  for (const [key, d] of Object.entries(current)) {
    if (d.source !== 'sheet' || d.date < from || seen.has(key)) continue;
    if (booked.has(key)) {
      if (!d.tours.length) continue;
      atraf[key] = { ...d, tours: [], updatedAt: now };
      changes.push(`${label(d)}: no longer on NJF - 26 (kept for its vehicles)`);
    } else {
      delete atraf[key];
      changes.push(`${label(d)}: no longer on NJF - 26`);
    }
  }
  return { atraf, changes, changed: changes.length > 0 };
}
