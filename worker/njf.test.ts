import assert from 'node:assert/strict';
import test from 'node:test';
import type { AtrafDay } from '../shared/types.ts';
import { headingDate, mergeNjf, parseNjf } from './njf.ts';

/** A row with cells at the given columns (0-based), like the Sheets API gives it (trailing blanks cut). */
const row = (cells: Record<number, string>) => {
  const n = Math.max(-1, ...Object.keys(cells).map(Number)) + 1;
  return Array.from({ length: n }, (_, i) => cells[i] ?? '');
};
const H = 11, R = 16; // Hannaanah L, Rushaid Q

/** Two date blocks in the NJF - 26 layout from 30 Nov 2026. */
const GRID = [
  row({ 0: '4/12/2026', 2: 'النجف الاشرف' }),
  row({ 2: 'Pehli Ziyarat - Afternoon', [R + 1]: 'Atraaf-Moulana Rushaid (RA)' }),
  row({ [H]: 'Friday', [H + 1]: 'Safar Mubarak Video' }),
  row({ 1: 'Fri, 4 Dec 2026', [H]: '4-12-26', [H + 1]: 'Atraaf Hannaanah', [H + 3]: '1:30 PM', [R]: 'Friday, 4 Dec 2026', [R + 3]: '12:00 AM' }),
  row({ 1: 'Tour ID', [H]: 'Tour ID', [H + 1]: 'Group', [H + 2]: 'Group Leader', [H + 3]: 'Pax 52', [R]: 'Tour ID', [R + 3]: 'Pax 15' }),
  row({ [H]: '3692', [H + 1]: 'Al Husain', [H + 2]: 'Mustafa b Bandukwala', [H + 3]: '2', [R]: '2694', [R + 1]: 'Fatemi', [R + 2]: 'Fizza b Jamali', [R + 3]: '15' }),
  row({ [H]: '3045', [H + 1]: 'Amatullah Aai', [H + 2]: 'Shabbir b Champawala', [H + 3]: '50' }),
  [],
  row({ 0: 'Sat, 5 Dec 2026', 2: 'النجف الاشرف' }),
  row({ 1: 'Sat, 5 Dec 2026', [H + 3]: '#N/A', [R + 3]: '8:00 AM' }),
  row({ 1: 'Tour ID', [H]: 'Tour ID', [H + 3]: 'Pax 0', [R]: 'Tour ID', [R + 3]: '#N/A' }),
  row({ [R]: '3443', [R + 1]: 'Fatemi', [R + 2]: 'Mustafa b Columbowala', [R + 3]: '3' }),
  row({ [R]: '#N/A', [R + 1]: '#N/A' }),
  row({ 0: '31/12/1899' }), // a broken formula, not a heading
  row({ [R]: '3599', [R + 1]: 'Fatemi Tours', [R + 2]: 'Munira b Burhani', [R + 3]: '1' }),
];

test('date headings as the Sheet shows them', () => {
  assert.equal(headingDate('4/12/2026'), '2026-12-04');
  assert.equal(headingDate('Sat, 5 Dec 2026'), '2026-12-05');
  assert.equal(headingDate('Tuesday, 3 Nov 2026'), '2026-11-03');
  assert.equal(headingDate('31/12/1899'), null);
  assert.equal(headingDate('#REF!'), null);
  assert.equal(headingDate('31/2/2026'), null);
});

test('parse the Atraaf 1 and 2 lists of each date', () => {
  const lists = parseNjf(GRID);
  assert.deepEqual(lists.map((l) => `${l.type}|${l.date}|${l.time ?? ''}|${l.tours.map((t) => `${t.code}:${t.pax}`).join(',')}`), [
    'atrafH|2026-12-04|13:30|3692:2,3045:50',
    'atrafR|2026-12-04||2694:15', // "12:00 AM" = no time set
    'atrafR|2026-12-05|08:00|3443:3,3599:1', // #N/A rows skipped; the 1899 "date" does not end the list
  ]);
  assert.equal(lists[0].tours[0].leader, 'Mustafa b Bandukwala');
});

test('merge into the app: Sheet tours and pax, the desk keeps "not going" and hotels', () => {
  const lists = parseNjf(GRID);
  const current: Record<string, AtrafDay> = {
    'atrafH|2026-12-04': {
      key: 'atrafH|2026-12-04', type: 'atrafH', date: '2026-12-04', time: '14:00', note: 'gate 2', updatedAt: 1,
      tours: [{ code: '3045', group: 'Amatullah', pax: 40, notGoing: 5, hotel: 'H1' }, { code: '9999', group: 'Gone', pax: 3, notGoing: 0 }],
    },
    // typed by hand on a date NJF - 26 has nothing for: left alone
    'atrafH|2026-12-05': { key: 'atrafH|2026-12-05', type: 'atrafH', date: '2026-12-05', tours: [{ code: '1', group: 'X', pax: 4, notGoing: 0 }], updatedAt: 1 },
    // from the Sheet before, no longer on it: removed (no vehicles) or kept empty (vehicles booked)
    'atrafR|2026-12-03': { key: 'atrafR|2026-12-03', type: 'atrafR', date: '2026-12-03', source: 'sheet', tours: [{ code: '2', group: 'Y', pax: 4, notGoing: 0 }], updatedAt: 1 },
    'atrafH|2026-12-03': { key: 'atrafH|2026-12-03', type: 'atrafH', date: '2026-12-03', source: 'sheet', tours: [{ code: '3', group: 'Z', pax: 4, notGoing: 0 }], updatedAt: 1 },
    // older than the window: untouched
    'atrafR|2026-11-01': { key: 'atrafR|2026-11-01', type: 'atrafR', date: '2026-11-01', source: 'sheet', tours: [], updatedAt: 1 },
  };
  const r = mergeNjf(current, lists, '2026-11-27', new Set(['atrafH|2026-12-03']), 99);
  const h = r.atraf['atrafH|2026-12-04'];
  assert.equal(h.source, 'sheet');
  assert.equal(h.time, '13:30'); // the Sheet's time wins
  assert.equal(h.note, 'gate 2');
  assert.deepEqual(h.tours.map((t) => [t.code, t.pax, t.notGoing, t.hotel ?? '']), [['3692', 2, 0, ''], ['3045', 50, 5, 'H1']]);
  assert.equal(r.atraf['atrafR|2026-12-04'].time, '08:00'); // no time on the Sheet: the default
  assert.equal(r.atraf['atrafH|2026-12-05'].tours.length, 1);
  assert.equal(r.atraf['atrafR|2026-12-03'], undefined);
  assert.deepEqual(r.atraf['atrafH|2026-12-03'].tours, []);
  assert.ok(r.atraf['atrafR|2026-11-01']);
  assert.ok(r.changes.some((c) => c.startsWith('Hannaanah 04/12: 43 → 52 pax')), r.changes.join('; '));

  // a second run with nothing new changes nothing
  const again = mergeNjf(r.atraf, lists, '2026-11-27', new Set(['atrafH|2026-12-03']), 100);
  assert.equal(again.changed, false);
});

test('read the CSV the share link gives', async () => {
  const { parseCsv } = await import('./njf.ts');
  assert.deepEqual(parseCsv('a,"b, c",\r\n"say ""hi""","two\nlines",3\n'), [['a', 'b, c', ''], ['say "hi"', 'two\nlines', '3']]);
  const csv = GRID.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
  assert.deepEqual(parseNjf(parseCsv(csv)), parseNjf(GRID));
});
