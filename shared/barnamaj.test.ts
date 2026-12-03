import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountRows, accountsCsv } from './accounts.ts';
import { ampm, buildJobs, coverage, DEFAULT_SETTINGS, groupName, lineView, parseClock, shift } from './barnamaj.ts';
import { EMPTY_MASTERS, defaultPrice, suggestVehicle, waNumber } from './catalog.ts';
import { orderMessage, staffMessage, zairMessage } from './messages.ts';
import type { Allocation, Masters, TourRow } from './types.ts';

const M: Masters = {
  ...EMPTY_MASTERS,
  vehicles: [
    { id: 'bus', name: 'Bus', ar: 'باص', seats: 50, cost: 250_000, nida: 200_000 },
    { id: 'coaster', name: 'Coaster', ar: 'كوستر', seats: 21, cost: 150_000 },
    { id: 'gmc', name: 'GMC', seats: 7, cost: null },
  ],
  drivers: [{ id: 'd1', name: 'Abu Ali', ar: 'أبو علي', phone: '07801234567' }],
  routes: [{ id: 'r1', code: 'N-BA', name: 'Najaf to Baghdad airport', prices: { bus: 300_000 } }],
  hotels: [{ id: 'h1', name: 'Qasr Al Dur' }],
};

test('group names follow the Barnamaj rules', () => {
  assert.equal(groupName('Faiz E Husaini UAE Travels LLC'), 'FH UAE');
  assert.equal(groupName('Fayz E Husayni Trust Mumbai'), 'FH MUMBAI');
  assert.equal(groupName('Al Husain Tours And Travels'), 'Al Husain');
  assert.equal(groupName('Maimoon Tour And Travels'), 'Maimoon');
});

test('clocks', () => {
  assert.equal(ampm('16:05'), '04:05 PM');
  assert.equal(parseClock('4:05 pm'), '16:05');
  assert.equal(parseClock('0725'), '07:25');
  assert.equal(parseClock('25:00'), null);
  assert.deepEqual(shift('2026-12-01', '02:55', -8 * 60), { date: '2026-11-30', time: '18:55' });
});

const row = (p: Partial<TourRow>): TourRow => ({
  tourId: 1, code: '1', ref: '', office: '', group: 'FH MUMBAI', leader: '', pax: 1, date: '2026-12-05', time: '04:20',
  flight: 'MS 628', port: 'BA', transport: true, ...p,
});

test('departures leave Najaf by the lead hours; sub-venue runs are separate per direction', () => {
  const jobs = buildJobs({
    arrival: [row({ code: '3894', pax: 4, flight: 'IA 442', port: 'NA', time: '07:00' }), row({ code: '3835', pax: 2, flight: 'IA 442', port: 'NA', time: '17:55' })],
    departure: [row({ code: '3329', pax: 48 }), row({ code: '3567', pax: 26, flight: 'IA 441', port: 'NA', time: '07:00' })],
    transfer: [
      { ...row({ code: '2217', pax: 60, time: '08:00', flight: '' }), from: 'NAJAF', to: 'KARBALA' },
      { ...row({ code: '2218', pax: 40, time: '09:00', flight: '' }), from: 'NAJAF', to: 'KARBALA' },
      { ...row({ code: '4105', pax: 4, time: '08:00', flight: '', transport: false }), from: 'NAJAF', to: 'KARBALA' },
      { ...row({ code: '2937', pax: 70, time: '11:00', flight: '' }), from: 'KARBALA', to: 'NAJAF' },
    ],
  }, {}, {}, [], DEFAULT_SETTINGS, '2026-12-04', '2026-12-06');

  const ms = jobs.find((j) => j.flight === 'MS 628')!;
  assert.equal(ms.date, '2026-12-04');
  assert.equal(ms.time, '20:20', 'Baghdad: 8 hours before');
  assert.equal(ms.route, 'N-BA');
  const ia441 = jobs.find((j) => j.flight === 'IA 441')!;
  assert.equal(ia441.time, '03:00', 'Najaf airport: 4 hours before');
  assert.equal(jobs.find((j) => j.flight === 'IA 442')!.needsTime, true);

  assert.equal(jobs.find((j) => j.type === 'nk')!.pax, 100, 'Najaf → Karbala: Transport = No is left out');
  assert.equal(jobs.find((j) => j.type === 'kn')!.pax, 70, 'Karbala → Najaf counted on its own');
  assert.equal(jobs.find((j) => j.type === 'nk')!.time, '10:30', 'to Karbala leaves at 10:30 daily');
  assert.equal(jobs.find((j) => j.type === 'kn')!.time, '09:30', 'from Karbala arrives at 09:30 daily');

  const later = buildJobs({ arrival: [], departure: [row({ code: '3329', pax: 48 })], transfer: [] }, {}, {}, [], { ...DEFAULT_SETTINGS, leadBA: 6 }, '2026-12-04', '2026-12-06');
  assert.equal(later[0].time, '22:20', 'the lead hours come from the settings');
});

test('Atraf: those not going free their seats', () => {
  const jobs = buildJobs({ arrival: [], departure: [], transfer: [] }, {
    'atrafH|2026-12-05': { key: 'atrafH|2026-12-05', type: 'atrafH', date: '2026-12-05', time: '08:00', updatedAt: 1,
      tours: [{ code: '100', group: 'Pearl', pax: 30, notGoing: 5 }, { code: '101', group: 'Shahi', pax: 20, notGoing: 0 }] },
  }, {}, [], DEFAULT_SETTINGS, '2026-12-05', '2026-12-05');
  const h = jobs[0];
  assert.equal(h.type, 'atrafH');
  assert.equal(h.paxAll, 50);
  assert.equal(h.pax, 45);
  const a: Allocation = { id: 'L1', job: h.key, date: h.date, vehicle: 'coaster', qty: 2, driver: 'd1', price: null, nida: false, createdAt: 1, updatedAt: 1 };
  assert.equal(coverage(h, [a], M).seats, 42);
  assert.equal(lineView({ ...a, tours: ['100'] }, h, M).pax, 25);
});

test('prices come from the route, then the vehicle; nida and messages', () => {
  assert.equal(defaultPrice(M, 'n-ba', 'bus'), 300_000);
  assert.equal(defaultPrice(M, 'N-BA', 'coaster'), 150_000);
  assert.equal(defaultPrice(M, 'N-BA', 'gmc'), null);
  assert.equal(suggestVehicle(M, 18), 'coaster');
  assert.equal(suggestVehicle(M, 80), 'bus');
  assert.equal(waNumber('0780 123 4567'), '9647801234567');

  const jobs = buildJobs({ arrival: [], departure: [row({ code: '3329', pax: 48 })], transfer: [] }, {}, {}, [], DEFAULT_SETTINGS, '2026-12-04', '2026-12-05');
  const a: Allocation = { id: 'L1', job: jobs[0].key, date: jobs[0].date, vehicle: 'bus', qty: 2, driver: 'd1', price: null, nida: true, createdAt: 1, updatedAt: 1, voucher: '1008' };
  const bags: Allocation = { id: 'L2', job: jobs[0].key, date: jobs[0].date, vehicle: 'gmc', qty: 1, driver: '', price: 50_000, nida: false, bags: true, hotel: 'h1', time: '15:00', createdAt: 2, updatedAt: 2 };
  const v = lineView(a, jobs[0], M);
  assert.equal(v.price, 300_000);
  assert.equal(v.amount, 600_000);
  assert.equal(v.nidaAmount, 400_000);
  const rows = accountRows([a, bags], jobs, M, '2026-12-04', '2026-12-04');
  assert.equal(rows.length, 3);
  assert.equal(rows.find((r) => r.group === 'NIDA')!.iqd, 400_000);
  assert.equal(rows.find((r) => r.vehicle === 'GMC (BAGS)')!.pax, null);
  assert.match(accountsCsv(rows), /TOTAL,1050000/);

  assert.match(orderMessage('2026-12-04', jobs, [a, bags], M, 'en'), /2 × Bus — Abu Ali \(07801234567\)/);
  const hotels = { '3329': 'h1' };
  assert.match(staffMessage('2026-12-04', jobs, [a], M, hotels, [], 'en'), /Hotel: Qasr Al Dur \(48 pax\)/);
  const z = zairMessage(jobs[0], [a, bags], M, hotels, 'en');
  assert.match(z, /Bags pick-up/);
  assert.match(z, /Bags · Qasr Al Dur · 03:00 PM: 1 × GMC/);
});
