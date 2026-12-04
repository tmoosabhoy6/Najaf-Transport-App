import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, ampm, coverage } from '../shared/barnamaj.ts';
import { hotelOf } from '../shared/catalog.ts';
import { search, type TourHit } from '../shared/search.ts';
import type { BoardState, Job, Section } from '../shared/types.ts';
import { api, AuthError, type RangeData } from './api.ts';
import logo from './assets/logo.png';
import { nameOf, STRINGS, useT, vName } from './i18n.ts';
import { Icon } from './icons.tsx';
import { ICON, JobCard, jobTitle, TONE } from './Job.tsx';
import { useCount } from './motion.ts';
import { Band } from './Panels.tsx';
import { cx, dayMonth, weekday } from './util.ts';

const SECTIONS: (Section | 'all')[] = ['all', 'airport', 'atraf', 'subvenue', 'private'];

/** Job types and ports in both languages, so "arrival" and "وصول" both find arrivals. */
const LABELS: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  for (const t of [STRINGS.en, STRINGS.ar]) {
    const add = (k: string, v: string) => { out[k] = out[k] ? `${out[k]} ${v}` : v; };
    for (const k of ['arrival', 'departure', 'atrafH', 'atrafR', 'nk', 'kn'] as const) add(k, t[k]);
    add('private', t.privateBooking);
    for (const [k, v] of Object.entries(t.ports)) add(k, v);
  }
  return out;
})();

/** True when the key is typed into a field (so "/" there is just a slash). */
const typing = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

export function SearchView({ board, query, setQuery, onOpen }: {
  board: BoardState; query: string; setQuery: (q: string) => void; onOpen: (job: Job) => void;
}) {
  const { t, lang } = useT();
  const [from, setFrom] = useState(() => addDays(board.today, -30));
  const [to, setTo] = useState(board.to);
  const [section, setSection] = useState<Section | 'all'>('all');
  const [data, setData] = useState<RangeData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!from || !to || from > to) return;
    try { setData(await api.range(from, to)); setErr(null); } catch (e) { if (!(e instanceof AuthError)) setErr((e as Error).message); }
  }, [from, to]);
  useEffect(() => { void load(); }, [load, board.allocations, board.jobs]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.key === '/' && !typing(e)) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); input.current?.focus(); input.current?.select(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  // until the wider range arrives, search what the board already has
  const src = data ?? { jobs: board.jobs, allocations: board.allocations, masters: board.masters };
  const view: BoardState = useMemo(() => ({ ...board, jobs: src.jobs, allocations: src.allocations, masters: src.masters }), [board, src.jobs, src.allocations, src.masters]);
  const q = useDeferredValue(query);
  const res = useMemo(() => search(q, view.jobs, view.allocations, view.masters, board.tourHotels, LABELS), [q, view, board.tourHotels]);
  const tours = section === 'all' ? res.tours : res.tours.filter((h) => h.moves.some((j) => j.section === section));
  const jobs = section === 'all' ? res.jobs : res.jobs.filter((j) => j.section === section);
  const onBoard = useMemo(() => new Set(board.jobs.map((j) => j.key)), [board.jobs]);
  const nTours = useCount(tours.length), nJobs = useCount(jobs.length);
  const more = res.more.tours + res.more.jobs;
  const stale = q !== query;

  return (
    <div className="accounts search">
      <header className="hero acc-hero search-hero">
        <div className="hero-top">
          <div className="hero-date">
            <h1>{t.find.title}</h1>
            <span className="hero-rel">{dayMonth(from, lang)} — {dayMonth(to, lang)}</span>
          </div>
          <dl className="hero-stats">
            <div><dt>{t.find.tours}</dt><dd>{nTours}</dd></div>
            <div><dt>{t.find.bookings}</dt><dd>{nJobs}</dd></div>
          </dl>
          <div className="acc-tools">
            <label className="field"><span>{t.from}</span><input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="field"><span>{t.to}</span><input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
          </div>
        </div>

        <div className="search-bar">
          <label className="search-box">
            <Icon name="search" size={21} />
            <input ref={input} type="search" value={query} autoFocus enterKeyHint="search" autoComplete="off" spellCheck={false}
              placeholder={t.find.ph} aria-label={t.find.title} onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery(''); } }} />
            {query && <button type="button" className="search-clear" onClick={() => { setQuery(''); input.current?.focus(); }} aria-label={t.find.clear}><Icon name="x" size={17} /></button>}
            <kbd aria-hidden="true">/</kbd>
          </label>
          <div className="seg search-seg" role="group" aria-label={t.find.only}>
            {SECTIONS.map((s) => (
              <button key={s} type="button" className={cx(section === s && 'on')} aria-pressed={section === s} onClick={() => setSection(s)}>
                {s === 'all' ? t.find.all : t.section[s]}
              </button>
            ))}
          </div>
        </div>
        <Band dark height={18} drift className="hero-band" />
      </header>

      <div className={cx('search-main', stale && 'stale')} aria-live="polite">
        {err && <div className="notice bad"><Icon name="alert" /> {err}</div>}

        {!q.trim() ? (
          <div className="acc-empty search-empty">
            <img src={logo} alt="" />
            <div>
              <h2>{t.find.title}</h2>
              <p>{t.find.help}</p>
              <ul className="chips">{t.find.fields.map((f) => <li key={f} className="chip">{f}</li>)}</ul>
            </div>
          </div>
        ) : !tours.length && !jobs.length ? (
          <div className="acc-empty search-empty">
            <img src={logo} alt="" />
            <div><h2>{t.find.none(q.trim())}</h2><p>{t.find.noneHelp}</p></div>
          </div>
        ) : (
          <>
            {tours.length > 0 && (
              <section className="res-sec">
                <h2><Icon name="people" size={16} /> {t.find.tours} <b>{tours.length}</b></h2>
                <div className="tour-grid">
                  {tours.map((h, i) => <TourCard key={h.code} hit={h} b={view} i={i} onBoard={onBoard} onOpen={onOpen} />)}
                </div>
              </section>
            )}
            {jobs.length > 0 && (
              <section className="res-sec">
                <h2><Icon name="car" size={16} /> {t.find.bookings} <b>{jobs.length}</b></h2>
                <div className="search-jobs">
                  {jobs.map((j, i) => (
                    <JobCard key={j.key} job={j} b={view} selected={false} wide dated index={i}
                      onSelect={() => (onBoard.has(j.key) ? onOpen(j) : undefined)} />
                  ))}
                </div>
              </section>
            )}
            {more > 0 && <p className="dim small search-more">{t.find.more(more)}</p>}
          </>
        )}
      </div>
    </div>
  );
}

function TourCard({ hit, b, i, onBoard, onOpen }: { hit: TourHit; b: BoardState; i: number; onBoard: Set<string>; onOpen: (j: Job) => void }) {
  const { t, lang } = useT();
  const hotel = hotelOf(b.masters, hit.hotel);
  const sub = [hit.leader, hit.office].filter(Boolean).join(' · ');
  return (
    <article className={cx('tour-card', hit.exact && 'exact')} style={{ ['--i' as string]: Math.min(i, 12) }}>
      <header className="tour-head">
        <b className="tour-code" dir="ltr">{hit.code}</b>
        <span className="tour-name"><b>{hit.group || '—'}</b>{sub && <small>{sub}</small>}</span>
        <span className="tour-pax"><b>{hit.pax}</b> {t.pax}</span>
        <span className="tour-facts">
          {hotel && <span><Icon name="hotel" size={13} /> {nameOf(hotel, lang)}</span>}
          {hit.tourId && <span dir="ltr">NKERP {hit.tourId}</span>}
          {hit.ref && <span dir="ltr">{hit.ref}</span>}
        </span>
      </header>
      <ol className="moves">
        {hit.moves.map((j) => <Move key={j.key} job={j} b={b} on={onBoard.has(j.key)} onOpen={onOpen} />)}
      </ol>
    </article>
  );
}

function Move({ job, b, on, onOpen }: { job: Job; b: BoardState; on: boolean; onOpen: (j: Job) => void }) {
  const { t, lang } = useT();
  const lines = b.allocations.filter((a) => a.job === job.key);
  const booked = coverage(job, b.allocations, b.masters).booked;
  const what = job.type === 'arrival' || job.type === 'departure' ? `${t[job.type]} · ${jobTitle(job, t)}` : jobTitle(job, t);
  const cars = lines.map((a) => `${a.qty} × ${vName(b.masters, a.vehicle, lang)}`).join(', ');
  return (
    <li>
      <button type="button" className={cx('move', `tone-${TONE[job.type]}`)} disabled={!on} onClick={() => onOpen(job)} title={on ? t.find.open : t.find.outside}>
        <span className="move-mark"><Icon name={ICON[job.type]} size={16} /></span>
        <span className="move-when"><b>{weekday(job.date, lang)} {dayMonth(job.date, lang)}</b><small>{job.time ? ampm(job.time) : '—'}</small></span>
        <span className="move-what"><b>{what}</b><small>{cars || `${job.pax} ${t.pax}`}</small></span>
        <span className={cx('move-state', booked ? 'ok' : 'open')}>{booked ? t.booked : t.open}</span>
      </button>
    </li>
  );
}
