import { addDays } from '../shared/barnamaj.ts';
import type { Lang } from './i18n.ts';

export const fmt = (n: number) => n.toLocaleString('en-US');

export function weekday(d: string, lang: Lang, style: 'short' | 'long' = 'short') {
  return new Date(d + 'T12:00:00Z').toLocaleDateString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', { weekday: style, timeZone: 'UTC' });
}
export function dayMonth(d: string, lang: Lang, month: 'short' | 'long' = 'short') {
  return new Date(d + 'T12:00:00Z').toLocaleDateString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', { day: 'numeric', month, timeZone: 'UTC' });
}
export function relDay(d: string, today: string, t: { today: string; tomorrow: string; yesterday: string }) {
  if (d === today) return t.today;
  if (d === addDays(today, 1)) return t.tomorrow;
  if (d === addDays(today, -1)) return t.yesterday;
  return null;
}

/** "09:20" + "PM" for the big clock. */
export function clock(time?: string) {
  if (!time) return null;
  let h = Number(time.slice(0, 2));
  const p = h >= 12 ? 'PM' : 'AM';
  h %= 12; if (h === 0) h = 12;
  return { hm: `${h}:${time.slice(3, 5)}`, p };
}

export function googleFlightUrl(flight: string, date: string) {
  const d = new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return `https://www.google.com/search?q=${encodeURIComponent(`${flight} flight ${d}`)}`;
}

/** Minutes from a Najaf local date and time (UTC+3) to now: positive when it has passed. */
export function minutesSince(date: string, time: string, now = Date.now()) {
  const at = Date.parse(`${date}T${time}:00+03:00`);
  return Number.isFinite(at) ? Math.round((now - at) / 60_000) : null;
}

export const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');
