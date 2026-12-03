/** Accounts rows in the accounts workbook's columns (the Karbala format), built from jobs and booked lines. */
import { sheetName, vehicleOf } from './catalog.ts';
import { lineView } from './barnamaj.ts';
import type { AccountRow, Allocation, Job, Masters } from './types.ts';

export const ORDER: Record<string, number> = { arrival: 0, departure: 1, nk: 2, kn: 3, atrafH: 4, atrafR: 5, private: 7 };

export const iqd = (n: number) => n.toLocaleString('en-US');

export function accountRows(allocs: Allocation[], jobs: Job[], m: Masters, from: string, to: string): AccountRow[] {
  const byKey = new Map(jobs.map((j) => [j.key, j]));
  const lines = allocs.filter((a) => a.date >= from && a.date <= to).map((a) => {
    const job = byKey.get(a.job);
    const v = lineView(a, job, m);
    return { a, job, v, type: a.job.split('|')[0] };
  });
  lines.sort((x, y) => x.a.date.localeCompare(y.a.date) || (x.v.time ?? '99').localeCompare(y.v.time ?? '99')
    || (ORDER[x.type] ?? 9) - (ORDER[y.type] ?? 9) || x.a.createdAt - y.a.createdAt);
  const rows: AccountRow[] = [];
  for (const { a, v } of lines) {
    const veh = sheetName(vehicleOf(m, a.vehicle)) + (a.bags ? ' (BAGS)' : '');
    rows.push({
      id: a.id, alloc: a.id, nida: false, date: a.date, group: v.groups || '-', tourIds: v.codes, route: v.route, vehicle: veh,
      pax: a.bags ? null : v.pax || null, qty: a.qty, price: v.price, amount: v.amount, nidaText: '', voucher: a.voucher ?? '', iqd: v.amount,
      missingPrice: v.price == null,
    });
    if (a.nida && v.nidaAmount > 0) {
      rows.push({
        id: `${a.id}#nida`, alloc: a.id, nida: true, date: a.date, group: 'NIDA', tourIds: '-', route: '', vehicle: veh, pax: null,
        qty: a.qty, price: null, amount: 0, nidaText: `din${iqd(v.nidaAmount)}`, voucher: a.nidaVoucher ?? a.voucher ?? '',
        iqd: v.nidaAmount, missingPrice: false,
      });
    }
  }
  return rows;
}

/** "08-Nov-26", as in the accounts workbook. */
export function sheetDate(d: string) {
  const mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(d.slice(5, 7)) - 1];
  return `${d.slice(8, 10)}-${mo}-${d.slice(2, 4)}`;
}

/** The accounts rows as CSV (opens in Excel), with a UTF-8 mark so Arabic shows correctly. */
export function accountsCsv(rows: AccountRow[]): string {
  const head = ['DATE', 'GROUP', 'TOUR ID', 'ROUTE', 'VEHICLE', 'PAX', 'QTY', 'PRICE', 'AMOUNT', 'NIDA', 'VOUCHER NO.', 'IQD', 'USD'];
  const q = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const body = rows.map((r) => [sheetDate(r.date), r.group, r.tourIds, r.route, r.vehicle, r.pax ?? '', r.qty, r.price ?? '', r.amount, r.nidaText, r.voucher, r.iqd, ''].map(q).join(','));
  const total = rows.reduce((s, r) => s + r.iqd, 0);
  return '﻿' + [head.join(','), ...body, ['', '', '', '', '', '', '', '', '', '', 'TOTAL', total, ''].join(',')].join('\r\n');
}
