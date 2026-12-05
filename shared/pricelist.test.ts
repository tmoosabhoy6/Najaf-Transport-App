import assert from 'node:assert/strict';
import test from 'node:test';
import { ROUTE } from './barnamaj.ts';
import { defaultPrice, EMPTY_MASTERS } from './catalog.ts';
import { LIST_ROUTES, mergePriceList } from './pricelist.ts';
import type { Masters } from './types.ts';

test('an empty desk gets every vehicle, route and price', () => {
  const r = mergePriceList(EMPTY_MASTERS);
  assert.equal(r.vehicles, 10);
  assert.equal(r.routes, 9);
  const m = r.masters;
  // the list as sent: coaster / taxi / carnival / starex / bus
  assert.equal(defaultPrice(m, 'HANNANA', 'coaster'), 60_000);
  assert.equal(defaultPrice(m, 'HANNANA', 'taxi'), 25_000);
  assert.equal(defaultPrice(m, 'HANNANA', 'carnival'), 40_000);
  assert.equal(defaultPrice(m, 'HANNANA', 'starex'), 40_000);
  assert.equal(defaultPrice(m, 'RUSHAID', 'coaster'), 75_000);
  assert.equal(defaultPrice(m, 'RUSHAID', 'taxi'), 35_000);
  assert.equal(defaultPrice(m, 'RUSHAID', 'carnival'), 50_000);
  assert.equal(defaultPrice(m, 'RUSHAID', 'starex'), 55_000);
  assert.equal(defaultPrice(m, 'KUFA', 'coaster'), 45_000);
  assert.equal(defaultPrice(m, 'N-K', 'coaster'), 100_000);
  assert.equal(defaultPrice(m, 'N-K', 'taxi'), 40_000);
  assert.equal(defaultPrice(m, 'N-K', 'carnival'), 60_000);
  assert.equal(defaultPrice(m, 'N-K', 'starex'), 60_000);
  assert.equal(defaultPrice(m, 'N-K', 'bus'), 190_000);
  assert.equal(defaultPrice(m, 'K-N', 'coaster'), null); // left out for now
  assert.equal(defaultPrice(m, 'N-K-N', 'coaster'), 120_000);
  assert.equal(defaultPrice(m, 'N-K-N', 'taxi'), 60_000);
  assert.equal(defaultPrice(m, 'N-K-N', 'carnival'), 75_000);
  assert.equal(defaultPrice(m, 'N-K-N', 'starex'), 90_000);
  for (const code of ['N-NA-N', 'N-NA']) {
    assert.equal(defaultPrice(m, code, 'coaster'), 60_000);
    assert.equal(defaultPrice(m, code, 'taxi'), 20_000);
    assert.equal(defaultPrice(m, code, 'carnival'), 30_000);
    assert.equal(defaultPrice(m, code, 'starex'), 35_000);
    assert.equal(defaultPrice(m, code, 'bus'), 100_000);
  }
  for (const code of ['N-BA-N', 'N-BA']) {
    assert.equal(defaultPrice(m, code, 'coaster'), 190_000);
    assert.equal(defaultPrice(m, code, 'taxi'), 75_000);
    assert.equal(defaultPrice(m, code, 'carnival'), 100_000);
    assert.equal(defaultPrice(m, code, 'starex'), 110_000);
    assert.equal(defaultPrice(m, code, 'bus'), 325_000);
  }
  // not on the list: no price, typed on the line
  assert.equal(defaultPrice(m, 'KUFA', 'taxi'), null);
  assert.equal(defaultPrice(m, 'N-K', 'faiz-blazer'), null);
  // the Faiz cars
  const seats = Object.fromEntries(m.vehicles.map((v) => [v.name, v.seats]));
  assert.equal(seats['Faiz Carnival'], 7);
  assert.equal(seats['Faiz Blazer'], 5);
  assert.equal(seats['Faiz Land Cruiser'], 4);
  assert.ok('Faiz Pickup (white)' in seats && 'Faiz Pickup (red)' in seats);
});

test('every route the app gives a job (except Safwan, other ports and Karbala → Najaf) is priced', () => {
  const codes = new Set(LIST_ROUTES.map((r) => r.code));
  for (const [k, code] of Object.entries(ROUTE)) {
    if (!code || code === 'N' || k.endsWith(':SF') || code === 'K-N') continue;
    assert.ok(codes.has(code), `${k} → ${code}`);
  }
});

test('what the desk typed is kept; only missing prices are filled', () => {
  const typed: Masters = {
    ...EMPTY_MASTERS,
    vehicles: [{ id: 'V1', name: 'COASTER', seats: 24 }, { id: 'V2', name: 'Car', ar: 'تاكسي', seats: 4 }],
    routes: [{ id: 'R1', code: 'n-ba', name: 'My Baghdad', prices: { V1: 200_000 } }],
  };
  const { masters: m, vehicles } = mergePriceList(typed);
  assert.equal(vehicles, 8); // coaster and taxi matched by name and Arabic
  assert.equal(m.vehicles.find((v) => v.id === 'V1')!.seats, 24);
  const ba = m.routes.find((r) => r.id === 'R1')!;
  assert.equal(ba.name, 'My Baghdad');
  assert.equal(ba.prices!.V1, 200_000);   // kept
  assert.equal(ba.prices!.V2, 75_000);    // taxi filled on the desk's own vehicle id
  assert.equal(m.routes.filter((r) => r.code.toUpperCase() === 'N-BA').length, 1);
  // running it again changes nothing
  const again = mergePriceList(m);
  assert.deepEqual([again.vehicles, again.routes, again.prices], [0, 0, 0]);
});
