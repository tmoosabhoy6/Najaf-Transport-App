import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_MASTERS } from './catalog.ts';
import { fold, search, typedCodes } from './search.ts';
import type { Allocation, Job, Masters, TourRow } from './types.ts';

const M: Masters = {
  ...EMPTY_MASTERS,
  vehicles: [{ id: 'bus', name: 'Bus', ar: 'باص', seats: 50 }],
  drivers: [{ id: 'd1', name: 'Abu Haider', ar: 'أبو حيدر', phone: '07801234567' }],
  hotels: [{ id: 'h1', name: 'Qasr Al Dur', ar: 'قصر الدر' }],
};

const tour = (code: string, group: string, leader: string, pax = 20): TourRow => ({
  tourId: Number(code) + 100000, code, ref: `REF-${code}`, office: 'Mumbai office', group, leader, pax,
  date: '', time: '', flight: '', port: 'NA', transport: true,
});
const job = (key: string, type: Job['type'], date: string, tours: TourRow[], extra: Partial<Job> = {}): Job => ({
  key, type, section: type === 'arrival' || type === 'departure' ? 'airport' : type === 'private' ? 'private' : type.startsWith('atraf') ? 'atraf' : 'subvenue',
  date, groups: tours.map((t) => t.group).join('/'), codes: tours.map((t) => t.code).join('/'), pax: tours.reduce((s, t) => s + t.pax, 0),
  tours, route: '', ...extra,
});

const a3879 = tour('3879', 'FH MUMBAI', 'Mulla Taher');
const a2914 = tour('2914', 'Hakimi', 'Shabbir Bhai', 32);
const jobs: Job[] = [
  job('dep|2026-12-09|G9 372', 'departure', '2026-12-09', [a3879], { flight: 'G9 372', time: '02:00' }),
  job('arr|2026-12-04|G9 371', 'arrival', '2026-12-04', [a3879, a2914], { flight: 'G9 371', time: '09:20' }),
  job('nk|2026-12-06', 'nk', '2026-12-06', [a3879], { time: '10:30' }),
  job('arr|2026-12-05|IA 100', 'arrival', '2026-12-05', [tour('4001', 'Al Husain', 'Ali Asgar')], { flight: 'IA 100', time: '14:00' }),
  job('private|p1', 'private', '2026-12-07', [], { groups: 'Family of Mulla Taher', codes: '3879' }),
];
const allocs: Allocation[] = [
  { id: 'x1', job: 'arr|2026-12-05|IA 100', date: '2026-12-05', vehicle: 'bus', qty: 1, driver: 'd1', price: null, nida: false, voucher: 'V-5512', createdAt: 0, updatedAt: 0 },
  { id: 'x2', job: 'private|p1', date: '2026-12-07', vehicle: 'bus', qty: 1, driver: '', price: null, nida: false, group: 'Family of Mulla Taher', tourText: '3879', createdAt: 0, updatedAt: 0 },
];
const run = (q: string) => search(q, jobs, allocs, M, { 3879: 'h1' });

test('a tour ID finds the tour with every movement of its stay, in order', () => {
  const r = run('3879');
  assert.equal(r.tours.length, 1);
  const [h] = r.tours;
  assert.equal(h.exact, true);
  assert.equal(h.group, 'FH MUMBAI');
  assert.equal(h.hotel, 'h1');
  assert.deepEqual(h.moves.map((j) => j.type), ['arrival', 'nk', 'private', 'departure']);
  assert.equal(r.jobs.length, 0, 'the bookings are shown under the tour, not again');
});

test('NKERP tour number, reference, group, leader, office and hotel all find a tour', () => {
  assert.equal(run('103879').tours[0]?.code, '3879');
  assert.equal(run('ref-2914').tours[0]?.code, '2914');
  assert.deepEqual(run('hakimi').tours.map((h) => h.code), ['2914']);
  assert.deepEqual(run('taher mulla').tours.map((h) => h.code), ['3879']);
  assert.equal(run('mumbai office').tours.length, 3);
  assert.deepEqual(run('قصر الدر').tours.map((h) => h.code), ['3879']);
});

test('the exact tour ID comes first, then IDs that start with it', () => {
  const r = search('39', [job('k', 'nk', '2026-12-06', [tour('1390', 'A', ''), tour('3901', 'B', ''), tour('39', 'C', '')])], [], M, {});
  assert.deepEqual(r.tours.map((h) => h.code), ['39', '3901', '1390']);
});

test('flight, driver, phone, vehicle and voucher find bookings', () => {
  assert.deepEqual(run('g9 371').jobs.map((j) => j.key), ['arr|2026-12-04|G9 371']);
  assert.deepEqual(run('haider').jobs.map((j) => j.key), ['arr|2026-12-05|IA 100']);
  assert.deepEqual(run('أبو حيدر').jobs.map((j) => j.key), ['arr|2026-12-05|IA 100']);
  assert.deepEqual(run('0780123').jobs.map((j) => j.key), ['arr|2026-12-05|IA 100']);
  assert.deepEqual(run('v-5512').jobs.map((j) => j.key), ['arr|2026-12-05|IA 100']);
  assert.equal(run('family').jobs[0]?.key, 'private|p1');
});

test('every word must match; nothing typed finds nothing', () => {
  assert.equal(run('hakimi taher').tours.length, 0);
  assert.equal(run('   ').tours.length + run('').jobs.length, 0);
});

test('folding Arabic and case', () => {
  assert.equal(fold('  أبو   حيدر '), 'ابو حيدر');
  assert.equal(fold('Mulla TAHER'), 'mulla taher');
  assert.deepEqual(typedCodes('NKERP/TOUR/2026/3879, 3880'), ['2026', '3879', '3880']);
});
