import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ampm } from '../shared/barnamaj.ts';
import { waNumber } from '../shared/catalog.ts';
import { orderMessage, staffMessage, zairMessage, type Audience } from '../shared/messages.ts';
import type { BoardState, Settings } from '../shared/types.ts';
import { nameOf, useT, type Lang } from './i18n.ts';
import { Icon } from './icons.tsx';
import { jobTitle } from './Job.tsx';
import { cx, dayMonth, weekday } from './util.ts';

/* ---------------- the arabesque band (the desk's ornament, in dark green) ---------------- */

/** One 72×28 tile of the scroll, as an SVG string (ink on ground). */
function tile(ink: string, ground: string) {
  return `<svg xmlns='http://www.w3.org/2000/svg' width='72' height='28' viewBox='0 0 72 28'>`
    + `<rect width='72' height='28' fill='${ground}'/><rect width='72' height='3.4' fill='${ink}'/><rect y='24.6' width='72' height='3.4' fill='${ink}'/>`
    + `<g fill='none' stroke='${ink}' stroke-linecap='round'><path d='M0 14 C 9 3.5, 27 3.5, 36 14 S 63 24.5, 72 14' stroke-width='3'/>`
    + `<path d='M24 7.2 C 30 10, 29.5 18.5, 23 18.5 C 18.6 18.5, 17.6 14.2, 20.8 13.1' stroke-width='2.4'/><path d='M12.6 9.2 C 11 7, 12 5.6, 14.4 5.4' stroke-width='2'/>`
    + `<path d='M48 20.8 C 42 18, 42.5 9.5, 49 9.5 C 53.4 9.5, 54.4 13.8, 51.2 14.9' stroke-width='2.4'/><path d='M59.4 18.8 C 61 21, 60 22.4, 57.6 22.6' stroke-width='2'/></g>`
    + `<g fill='${ink}'><path d='M5 22.5 C 4.6 17.2, 10 14.6, 14.6 16.4 C 12.6 19.4, 10 21.8, 5 22.5 Z'/><path d='M67 5.5 C 67.4 10.8, 62 13.4, 57.4 11.6 C 59.4 8.6, 62 6.2, 67 5.5 Z'/></g></svg>`;
}
const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
export const BAND_LIGHT = uri(tile('#1e5a3c', '#ffffff'));
export const BAND_DARK = uri(tile('#d3eedd', '#143f29'));

/** The arabesque scroll band (the desk's ornament). `dark` is the light-on-green version; `drift` slowly moves it. */
export function Band({ className, height = 22, dark, drift }: { className?: string; height?: number; dark?: boolean; drift?: boolean }) {
  return <div className={cx('band', drift && 'drift', className)} aria-hidden="true"
    style={{ height, backgroundImage: dark ? BAND_DARK : BAND_LIGHT, ['--bw' as string]: `${(72 * height) / 28}px` }} />;
}

/* ---------------- a side sheet ---------------- */

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const { t } = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button, select, input, textarea')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="sheet-wrap" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={cx('sheet', wide && 'wide')} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="btn btn-ghost icon-btn" onClick={onClose} aria-label={t.close}><Icon name="x" /></button>
        </div>
        <Band className="band-thin" height={14} />
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

/* ---------------- WhatsApp: vehicle order, KGS staff, zaereen ---------------- */

export function WhatsAppPanel({ board, date, onClose, flash, start }: {
  board: BoardState; date: string; onClose: () => void; flash: (s: string) => void; start?: { audience: Audience; job?: string };
}) {
  const { t, lang } = useT();
  const m = board.masters;
  const [audience, setAudience] = useState<Audience>(start?.audience ?? 'order');
  const [msgLang, setMsgLang] = useState<Lang>(lang);
  const [only, setOnly] = useState<string | undefined>(undefined); // a driver ('' = lines without a driver)
  const [to, setTo] = useState<string>(''); // a staff contact id
  const bookedJobs = useMemo(() => board.jobs.filter((j) => j.date === date && board.allocations.some((a) => a.job === j.key)), [board, date]);
  const [jobKey, setJobKey] = useState<string>(start?.job ?? bookedJobs[0]?.key ?? '');
  const drivers = useMemo(() => {
    const ids = [...new Set(board.allocations.filter((a) => a.date === date).map((a) => a.driver))];
    return ids.map((id) => ({ id, d: m.drivers.find((x) => x.id === id) }));
  }, [board, date, m.drivers]);
  const job = board.jobs.find((j) => j.key === jobKey);
  const text = useMemo(() => {
    if (audience === 'order') return orderMessage(date, board.jobs, board.allocations, m, msgLang, only);
    if (audience === 'staff') return staffMessage(date, board.jobs, board.allocations, m, board.tourHotels, board.wajba, msgLang);
    return job ? zairMessage(job, board.allocations, m, board.tourHotels, msgLang) : t.noBooked;
  }, [audience, board, date, m, msgLang, only, job, t.noBooked]);
  const phone = audience === 'order' && only ? waNumber(m.drivers.find((d) => d.id === only)?.phone)
    : audience === 'staff' && to ? waNumber(m.contacts.find((c) => c.id === to)?.phone) : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); flash(t.copied); }
    catch { const ta = document.querySelector<HTMLTextAreaElement>('.wa-text'); ta?.select(); document.execCommand('copy'); flash(t.copied); }
  };
  return (
    <Sheet title={`${t.whatsapp} · ${weekday(date, lang)} ${dayMonth(date, lang)}`} onClose={onClose}>
      <div className="wa-controls">
        <div className="field">
          <span>{t.audience}</span>
          <div className="seg seg-wide">
            {(['order', 'staff', 'zair'] as const).map((a) => (
              <button key={a} type="button" className={cx(audience === a && 'on')} onClick={() => setAudience(a)}>
                {a === 'order' ? t.audOrder : a === 'staff' ? t.audStaff : t.audZair}
              </button>
            ))}
          </div>
        </div>
        {audience === 'order' && (
          <div className="field">
            <span>{t.orderFor}</span>
            <div className="chips">
              <button type="button" className={cx('chip', only === undefined && 'on')} onClick={() => setOnly(undefined)}><span>{t.everyone}</span></button>
              {drivers.map(({ id, d }) => (
                <button type="button" key={id || 'none'} className={cx('chip', only === id && 'on')} onClick={() => setOnly(id)}>
                  <span>{d ? nameOf(d, lang) : t.noDriver}</span>{d && !d.phone && <small>{t.noPhone}</small>}
                </button>
              ))}
            </div>
          </div>
        )}
        {audience === 'staff' && m.contacts.length > 0 && (
          <div className="field">
            <span>{t.orderFor}</span>
            <div className="chips">
              <button type="button" className={cx('chip', !to && 'on')} onClick={() => setTo('')}><span>{t.everyone}</span></button>
              {m.contacts.map((c) => (
                <button type="button" key={c.id} className={cx('chip', to === c.id && 'on')} onClick={() => setTo(c.id)}>
                  <span>{c.name}</span><small>{c.role || (!c.phone ? t.noPhone : '')}</small>
                </button>
              ))}
            </div>
          </div>
        )}
        {audience === 'zair' && (
          <label className="field">
            <span>{t.pickJob}</span>
            <select value={jobKey} onChange={(e) => setJobKey(e.target.value)}>
              {!bookedJobs.length && <option value="">—</option>}
              {bookedJobs.map((j) => <option key={j.key} value={j.key}>{j.time ? ampm(j.time) : '—'} · {jobTitle(j, t)} · {j.groups} · {j.pax} {t.pax}</option>)}
            </select>
          </label>
        )}
        <div className="field">
          <span>{t.messageLang}</span>
          <div className="seg">
            <button type="button" className={cx(msgLang === 'ar' && 'on')} onClick={() => setMsgLang('ar')}>عربي</button>
            <button type="button" className={cx(msgLang === 'en' && 'on')} onClick={() => setMsgLang('en')}>English</button>
          </div>
        </div>
      </div>
      <div className="wa-bubble" dir={msgLang === 'ar' ? 'rtl' : 'ltr'}>
        <textarea className="wa-text" readOnly value={text} rows={Math.min(28, text.split('\n').length + 1)} />
      </div>
      <div className="sheet-foot">
        <button type="button" className="btn" onClick={copy}><Icon name="copy" size={16} /> {t.copy}</button>
        <a className="btn btn-wa" href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          <Icon name="whatsapp" size={18} /> {t.openWhatsApp}
        </a>
      </div>
    </Sheet>
  );
}

/* ---------------- settings: when departures leave Najaf ---------------- */

export function SettingsPanel({ board, onClose, save }: { board: BoardState; onClose: () => void; save: (s: Partial<Settings>) => Promise<boolean> }) {
  const { t } = useT();
  const [ba, setBa] = useState(String(board.settings.leadBA));
  const [na, setNa] = useState(String(board.settings.leadNA));
  const [nk, setNk] = useState(board.settings.timeNK);
  const [kn, setKn] = useState(board.settings.timeKN);
  const [busy, setBusy] = useState(false);
  const dirty = Number(ba) !== board.settings.leadBA || Number(na) !== board.settings.leadNA || nk !== board.settings.timeNK || kn !== board.settings.timeKN;
  const ok = /^\d\d:\d\d$/.test(nk) && /^\d\d:\d\d$/.test(kn);
  return (
    <Sheet title={t.settings} onClose={onClose}>
      <p className="help">{t.leadHelp}</p>
      <div className="f-row">
        <label className="field"><span>{t.leadBA}</span><input inputMode="decimal" value={ba} onChange={(e) => setBa(e.target.value.replace(/[^\d.]/g, ''))} /></label>
        <label className="field"><span>{t.leadNA}</span><input inputMode="decimal" value={na} onChange={(e) => setNa(e.target.value.replace(/[^\d.]/g, ''))} /></label>
      </div>
      <p className="help">{t.subHelp}</p>
      <div className="f-row">
        <label className="field"><span>{t.timeNK}</span><input type="time" value={nk} onChange={(e) => setNk(e.target.value)} /></label>
        <label className="field"><span>{t.timeKN}</span><input type="time" value={kn} onChange={(e) => setKn(e.target.value)} /></label>
      </div>
      <div className="sheet-foot">
        <button type="button" className="btn btn-ghost" onClick={onClose}>{t.cancel}</button>
        <button type="button" className="btn btn-primary" disabled={busy || !dirty || !ok} onClick={async () => { setBusy(true); if (await save({ leadBA: Number(ba), leadNA: Number(na), timeNK: nk, timeKN: kn })) onClose(); setBusy(false); }}>{busy ? t.saving : t.save}</button>
      </div>
    </Sheet>
  );
}
