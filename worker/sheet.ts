/**
 * The accounts Google Sheet. The app writes; nobody needs to type in it.
 *  - "Accounts": the accounting lines in the accounts workbook's columns (DATE … IQD, USD), every day the app knows.
 *  - "Bookings": one row per booked line with driver, route, bags hotel and the worked-out amounts.
 * Each tab is rewritten only when its content changed.
 */
import { accountRows, sheetDate } from '../shared/accounts.ts';
import { lineView } from '../shared/barnamaj.ts';
import { driverOf, hotelOf, vehicleOf } from '../shared/catalog.ts';
import type { Allocation, Job, Masters } from '../shared/types.ts';
import type { Sheets } from './google.ts';

export interface SheetMemory { ready: boolean; ids: Record<string, number>; hash: Record<string, string> }
export const EMPTY_SHEET: SheetMemory = { ready: false, ids: {}, hash: {} };

const ACCOUNTS = 'Accounts';
const BOOKINGS = 'Bookings';
const ACC_HEAD = ['DATE', 'GROUP', 'TOUR ID', 'ROUTE', 'VEHICLE', 'PAX', 'QTY', 'PRICE', 'AMOUNT', 'NIDA', 'VOUCHER NO.', 'IQD', 'USD', 'LINE'];
const BOOK_HEAD = ['Line', 'Date', 'Time', 'Job', 'Group', 'Tour IDs', 'Pax', 'Route', 'Vehicle', 'Qty', 'Driver', 'Driver phone', 'Bags hotel',
  'Price / vehicle', 'Price from list', 'Amount', 'Nida', 'Nida amount', 'Voucher', 'Note', 'Updated'];

const RED = { red: 0.78, green: 0.11, blue: 0.11 };

export async function ensureLayout(sheets: Sheets, mem: SheetMemory) {
  const meta = await sheets.meta() as { sheets: { properties: { title: string; sheetId: number } }[] };
  const have = new Map(meta.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
  const add = [ACCOUNTS, BOOKINGS].filter((t) => !have.has(t));
  if (add.length) {
    const r = await sheets.batch(add.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } }))) as any;
    for (const rep of r?.replies ?? []) if (rep.addSheet) have.set(rep.addSheet.properties.title, rep.addSheet.properties.sheetId);
  }
  mem.ids = { [ACCOUNTS]: have.get(ACCOUNTS)!, [BOOKINGS]: have.get(BOOKINGS)! };
  // the default empty "Sheet1" goes once the app's tabs exist
  const stray = meta.sheets.find((s) => /^(Sheet1|Feuille 1|Hoja 1)$/.test(s.properties.title));
  const fmt: unknown[] = [];
  if (stray && meta.sheets.length > 0) fmt.push({ deleteSheet: { sheetId: stray.properties.sheetId } });
  const head = (sheetId: number, cols: number, color: unknown) => ({
    repeatCell: {
      range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: cols },
      cell: { userEnteredFormat: { textFormat: { bold: true, foregroundColor: color, fontFamily: 'Arial', fontSize: 10 }, horizontalAlignment: 'CENTER', verticalAlignment: 'MIDDLE', borders: { bottom: { style: 'SOLID_MEDIUM' } } } },
      fields: 'userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment,borders)',
    },
  });
  const width = (sheetId: number, widths: number[]) => widths.map((px, i) => ({
    updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: i, endIndex: i + 1 }, properties: { pixelSize: px }, fields: 'pixelSize' },
  }));
  const a = mem.ids[ACCOUNTS], b = mem.ids[BOOKINGS];
  fmt.push(head(a, ACC_HEAD.length, RED), head(b, BOOK_HEAD.length, { red: 0.08, green: 0.13, blue: 0.24 }));
  fmt.push(...width(a, [90, 300, 260, 90, 100, 60, 50, 90, 110, 110, 100, 120, 70, 90]));
  fmt.push(...width(b, [90, 90, 70, 150, 260, 220, 60, 90, 100, 50, 120, 120, 150, 110, 100, 110, 60, 110, 100, 200, 140]));
  fmt.push({ updateSheetProperties: { properties: { sheetId: a, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } });
  fmt.push({ updateSheetProperties: { properties: { sheetId: b, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } });
  fmt.push({
    repeatCell: {
      range: { sheetId: a, startRowIndex: 1, startColumnIndex: 5, endColumnIndex: 13 },
      cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '#,##0' }, horizontalAlignment: 'CENTER' } },
      fields: 'userEnteredFormat(numberFormat,horizontalAlignment)',
    },
  });
  fmt.push({
    repeatCell: {
      range: { sheetId: a, startColumnIndex: 13, endColumnIndex: 14 },
      cell: { userEnteredFormat: { textFormat: { foregroundColor: { red: 0.6, green: 0.6, blue: 0.6 }, fontSize: 8 } } },
      fields: 'userEnteredFormat.textFormat',
    },
  });
  await sheets.batch(fmt);
  mem.ready = true;
}

async function hashOf(values: unknown[][]) {
  const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(JSON.stringify(values)));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function writeAll(sheets: Sheets, mem: SheetMemory, allocs: Allocation[], jobs: Job[], s: Masters, force: boolean) {
  const byKey = new Map(jobs.map((j) => [j.key, j]));
  const rows = accountRows(allocs, jobs, s, '0000-00-00', '9999-12-31');
  const acc: unknown[][] = [ACC_HEAD, ...rows.map((r) => [
    sheetDate(r.date), r.group, r.tourIds, r.route, r.vehicle, r.pax ?? '', r.qty, r.price ?? '', r.amount, r.nidaText, r.voucher, r.iqd, '', r.id,
  ])];
  const sorted = [...allocs].sort((x, y) => x.date.localeCompare(y.date) || x.createdAt - y.createdAt);
  const book: unknown[][] = [BOOK_HEAD, ...sorted.map((a) => {
    const job = byKey.get(a.job);
    const v = lineView(a, job, s);
    const d = driverOf(s, a.driver);
    return [a.id, a.date, v.time ?? '', a.job.split('|')[0], v.groups, v.codes, a.bags ? '' : v.pax || '', v.route, vehicleOf(s, a.vehicle).name + (a.bags ? ' (bags)' : ''), a.qty,
      d?.name ?? '', d?.phone ?? '', a.bags ? hotelOf(s, a.hotel)?.name ?? '' : '', v.price ?? '', v.listed ? 'yes' : '', v.amount, a.nida ? 'yes' : '', v.nidaAmount || '',
      a.voucher ?? '', a.note ?? '', new Date(a.updatedAt + 3 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')];
  })];
  for (const [tab, values] of [[ACCOUNTS, acc], [BOOKINGS, book]] as const) {
    const h = await hashOf(values as unknown[][]);
    if (!force && mem.hash[tab] === h) continue;
    await sheets.clear([`'${tab}'!A2:Z`]);
    await sheets.write([{ range: `'${tab}'!A1`, values: values as unknown[][] }], 'RAW');
    mem.hash[tab] = h;
  }
}
