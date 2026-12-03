/**
 * WhatsApp messages: the vehicle order for drivers, the day plan for KGS staff, and the car booking message for the
 * zaereen of one job. English and Arabic.
 */
import { driverOf, hotelOf, vehicleOf, wajbaOf } from './catalog.ts';
import { ampm, lineView } from './barnamaj.ts';
import { ORDER } from './accounts.ts';
import type { Allocation, Job, Masters, WajbaMove } from './types.ts';

export type Lang = 'en' | 'ar';
export type Audience = 'order' | 'staff' | 'zair';

const W = {
  en: {
    title: 'Najaf transport', staff: 'Najaf transport · KGS staff', arrival: 'Arrivals', departure: 'Departures (leave Najaf)',
    nk: 'Najaf → Karbala', kn: 'Karbala → Najaf', atrafH: 'Atraaf Hannana', atrafR: 'Atraaf Rushaid', private: 'Private',
    pax: 'pax', flight: 'flight', BA: 'Baghdad airport', NA: 'Najaf airport', SF: 'Safwan', OT: '', none: 'Nothing booked for this day yet.',
    bags: 'Bags', from: 'from', to: 'to', hotel: 'Hotel', notGoing: 'not going', wajba: 'Wajba given', open: 'Still needs vehicles',
    driver: 'Driver', vehicle: 'Vehicle', salaam: 'Salaam', yourCar: 'Your transport is booked', time: 'Time', ready: 'Please be ready 15 minutes before the time.',
    bagsPick: 'Bags pick-up', bagsDrop: 'Bags drop', seats: 'seats',
  },
  ar: {
    title: 'نقل النجف', staff: 'نقل النجف · كادر KGS', arrival: 'الوصول', departure: 'المغادرة (الخروج من النجف)',
    nk: 'النجف ← كربلاء', kn: 'كربلاء ← النجف', atrafH: 'اطراف الحنانة', atrafR: 'اطراف الرشيد', private: 'حجز خاص',
    pax: 'زائر', flight: 'الرحلة', BA: 'مطار بغداد', NA: 'مطار النجف', SF: 'سفوان', OT: '', none: 'لا يوجد حجز لهذا اليوم بعد.',
    bags: 'الحقائب', from: 'من', to: 'إلى', hotel: 'الفندق', notGoing: 'لا يذهبون', wajba: 'الوجبات الموزعة', open: 'بحاجة إلى مركبات',
    driver: 'السائق', vehicle: 'المركبة', salaam: 'السلام عليكم', yourCar: 'تم حجز النقل لكم', time: 'الوقت', ready: 'يرجى الاستعداد قبل الموعد بربع ساعة.',
    bagsPick: 'استلام الحقائب', bagsDrop: 'تسليم الحقائب', seats: 'مقعد',
  },
} as const;

export function dayLabel(d: string, lang: Lang) {
  return new Date(d + 'T12:00:00Z').toLocaleDateString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

const nm = (x: { name: string; ar?: string } | undefined, lang: Lang) => (x ? (lang === 'ar' && x.ar ? x.ar : x.name) : '');
const typeOf = (key: string) => key.split('|')[0] as keyof typeof W.en;

function vehLine(a: Allocation, m: Masters, lang: Lang, withDriver: boolean) {
  const w = W[lang];
  const d = driverOf(m, a.driver);
  const drv = withDriver && d ? ` — ${nm(d, lang)}${d.phone ? ` (${d.phone})` : ''}${d.car ? ` · ${d.car}` : ''}` : '';
  const bags = a.bags ? `${w.bags}${a.hotel ? ` · ${nm(hotelOf(m, a.hotel), lang)}` : ''}${a.time ? ` · ${ampm(a.time)}` : ''}: ` : '';
  return `${bags}${a.qty} × ${nm(vehicleOf(m, a.vehicle), lang)}${drv}${a.note ? ` · ${a.note}` : ''}`;
}

/** Hotels of a job's tours with their pax ("Hotel A (40 pax) · Hotel B (12 pax)"). */
export function jobHotels(job: Job, tourHotels: Record<string, string>, m: Masters, lang: Lang) {
  const by = new Map<string, number>();
  for (const t of job.tours) {
    const h = tourHotels[t.code];
    if (!h) continue;
    by.set(h, (by.get(h) ?? 0) + Math.max(0, t.pax - (t.notGoing ?? 0)));
  }
  return [...by].map(([h, pax]) => `${nm(hotelOf(m, h), lang) || h} (${pax} ${W[lang].pax})`).join(' · ');
}

function jobHead(job: Job | undefined, a: Allocation, m: Masters, lang: Lang) {
  const w = W[lang];
  const v = lineView(a, job, m);
  const time = v.time ? `*${ampm(v.time)}*` : '*—*';
  if (job?.section === 'airport') {
    const where = w[(job.port ?? 'OT') as 'BA'];
    const fl = job.type === 'departure' && job.flightTime ? `${job.flight} (${w.flight} ${ampm(job.flightTime)})` : job.flight;
    return [`• ${time} · ${[where, fl].filter(Boolean).join(' · ')} · ${v.pax} ${w.pax}`, `  ${v.groups}${v.codes ? ` (${v.codes})` : ''}`];
  }
  if (job?.type === 'private' || typeOf(a.job) === 'private') return [`• ${time} · ${v.groups}${v.route ? ` · ${v.route}` : ''} · ${v.pax} ${w.pax}`];
  return [`• ${v.time ? `${time} · ` : ''}${v.pax} ${w.pax}${job?.section === 'subvenue' ? ` · ${v.groups}` : ''}`];
}

/** The order the desk sends to drivers: one day, every booked line, optionally one driver only. */
export function orderMessage(date: string, jobs: Job[], allocs: Allocation[], m: Masters, lang: Lang, only?: string): string {
  const w = W[lang];
  const byKey = new Map(jobs.map((j) => [j.key, j]));
  const lines = allocs.filter((a) => a.date === date && (only === undefined || a.driver === only));
  if (!lines.length) return w.none;
  const sections = new Map<string, string[]>();
  const sorted = lines.map((a) => ({ a, job: byKey.get(a.job), v: lineView(a, byKey.get(a.job), m) }))
    .sort((x, y) => (ORDER[typeOf(x.a.job)] ?? 9) - (ORDER[typeOf(y.a.job)] ?? 9) || (x.v.time ?? '99').localeCompare(y.v.time ?? '99'));
  for (const { a, job } of sorted) {
    const head = String(w[typeOf(a.job)] ?? typeOf(a.job));
    const parts = jobHead(job, a, m, lang);
    parts.push(`  ${vehLine(a, m, lang, only === undefined)}`);
    (sections.get(head) ?? sections.set(head, []).get(head)!).push(parts.join('\n'));
  }
  const d = only ? driverOf(m, only) : undefined;
  const out = [`*${w.title} · ${dayLabel(date, lang)}*${d ? ` · ${nm(d, lang)}` : ''}`];
  for (const [head, items] of sections) out.push('', `*${head}*`, ...items);
  return out.join('\n');
}

/** The day plan for KGS staff: every job with pax, hotels, vehicles and drivers, what is still open, and wajba given. */
export function staffMessage(date: string, jobs: Job[], allocs: Allocation[], m: Masters, tourHotels: Record<string, string>, wajba: WajbaMove[], lang: Lang): string {
  const w = W[lang];
  const day = jobs.filter((j) => j.date === date)
    .sort((x, y) => (ORDER[x.type] ?? 9) - (ORDER[y.type] ?? 9) || (x.time ?? '99').localeCompare(y.time ?? '99'));
  const out = [`*${w.staff} · ${dayLabel(date, lang)}*`];
  if (!day.length) out.push('', w.none);
  let section = '';
  for (const job of day) {
    const head = String(w[job.type]);
    if (head !== section) { out.push('', `*${head}*`); section = head; }
    const time = job.time ? `*${ampm(job.time)}*` : '*—*';
    const where = job.section === 'airport' ? [w[(job.port ?? 'OT') as 'BA'], job.flight].filter(Boolean).join(' · ') : '';
    out.push(`• ${time}${where ? ` · ${where}` : ''} · ${job.pax} ${w.pax}${job.paxAll && job.paxAll > job.pax ? ` (${job.paxAll - job.pax} ${w.notGoing})` : ''}`);
    if (job.groups && job.section !== 'atraf') out.push(`  ${job.groups}${job.codes ? ` (${job.codes})` : ''}`);
    const hotels = jobHotels(job, tourHotels, m, lang);
    if (hotels) out.push(`  ${w.hotel}: ${hotels}`);
    const mine = allocs.filter((a) => a.job === job.key);
    if (!mine.length) out.push(`  ⚠ ${w.open}`);
    for (const a of mine) out.push(`  ${vehLine(a, m, lang, true)}`);
  }
  const given = wajba.filter((x) => x.date === date && x.kind === 'out');
  if (given.length) {
    const by = new Map<string, number>();
    for (const g of given) by.set(g.item, (by.get(g.item) ?? 0) + g.qty);
    out.push('', `*${w.wajba}*`, ...[...by].map(([id, n]) => `• ${nm(wajbaOf(m, id), lang)}: ${n}`));
  }
  return out.join('\n');
}

/** The car booking message for the zaereen of one job: time, flight, hotel, vehicles, drivers and phones. */
export function zairMessage(job: Job, allocs: Allocation[], m: Masters, tourHotels: Record<string, string>, lang: Lang): string {
  const w = W[lang];
  const mine = allocs.filter((a) => a.job === job.key);
  const people = mine.filter((a) => !a.bags), bags = mine.filter((a) => a.bags);
  const kind = String(w[job.type]);
  const out = [`${w.salaam}`, '', `*${w.yourCar} · ${kind}*`, `${dayLabel(job.date, lang)}${job.time ? ` · ${w.time} *${ampm(job.time)}*` : ''}`];
  if (job.section === 'airport') {
    const where = [w[(job.port ?? 'OT') as 'BA'], job.flight, job.type === 'departure' && job.flightTime ? `${w.flight} ${ampm(job.flightTime)}` : ''].filter(Boolean).join(' · ');
    if (where) out.push(where);
  }
  if (job.groups && job.section !== 'atraf') out.push(`${job.groups}${job.codes ? ` (${job.codes})` : ''} · ${job.pax} ${w.pax}`);
  else out.push(`${job.pax} ${w.pax}`);
  const hotels = jobHotels(job, tourHotels, m, lang);
  if (hotels) out.push(`${w.hotel}: ${hotels}`);
  if (people.length) { out.push(''); for (const a of people) out.push(`🚌 ${vehLine(a, m, lang, true)}`); }
  if (bags.length) {
    out.push('', `*${job.type === 'arrival' || job.type === 'kn' ? w.bagsDrop : w.bagsPick}*`);
    for (const a of bags) out.push(`🧳 ${vehLine(a, m, lang, true)}`);
  }
  out.push('', w.ready);
  return out.join('\n');
}
