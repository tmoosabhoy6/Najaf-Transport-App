import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ampm, coverage, lineView } from '../shared/barnamaj.ts';
import { staffMessage } from '../shared/messages.ts';
import type { BoardState, Job } from '../shared/types.ts';
import { nameOf, useT, type Lang } from './i18n.ts';
import { Icon, type IconName } from './icons.tsx';
import { AtrafEditor, hasFlight, JobCard, JobDetail, landingDue, LineEditor, type Actions } from './Job.tsx';
import { useCount } from './motion.ts';
import { cx, fmt, googleFlightUrl } from './util.ts';
import { WajbaLanes, WajbaSide } from './Wajba.tsx';

export type Tab = 'search' | 'today' | 'airport' | 'atraf' | 'subvenue' | 'private' | 'wajba' | 'files' | 'lists' | 'accounts';
export const NEW_PRIVATE = 'new:private';
export const NEW_ATRAF = { atrafH: 'new:atrafH', atrafR: 'new:atrafR' } as const;

const byTime = (a: Job, b: Job) => (a.time ?? '99').localeCompare(b.time ?? '99') || a.key.localeCompare(b.key);
export const dayJobs = (b: BoardState, date: string) => b.jobs.filter((j) => j.date === date);
export const isOpen = (j: Job, b: BoardState) => !coverage(j, b.allocations, b.masters).booked;

/** Booked total for a day (vehicles + nida). */
export function dayTotal(b: BoardState, date: string) {
  const byKey = new Map(b.jobs.map((j) => [j.key, j]));
  let total = 0, vehicles = 0;
  for (const a of b.allocations) if (a.date === date) { const v = lineView(a, byKey.get(a.job), b.masters); total += v.amount + v.nidaAmount; vehicles += a.qty; }
  return { total, vehicles };
}

/* ---------------- lanes ---------------- */

interface LaneDef { id: string; title: string; icon: IconName; tone: string; jobs: Job[]; wide?: boolean; grid?: boolean; extra?: ReactNode; empty?: string; after?: ReactNode; pax?: number; dated?: boolean }

export function Lane({ lane, b, sel, onSelect, n, children }: { lane: LaneDef; b: BoardState; sel: string | null; onSelect: (k: string | null) => void; n: number; children?: ReactNode }) {
  const { t } = useT();
  const pax = useCount(lane.pax ?? lane.jobs.reduce((s, j) => s + j.pax, 0));
  const open = lane.jobs.filter((j) => isOpen(j, b)).length;
  return (
    <section className={cx('lane', `tone-${lane.tone}`, lane.grid && 'lane-grid')} style={{ ['--lane' as string]: n }}>
      <header className="lane-head">
        <span className="lane-mark"><Icon name={lane.icon} size={18} /></span>
        <h2>{lane.title}</h2>
        <span className="lane-meta"><b>{pax}</b> {t.pax}{lane.jobs.length > 0 && <> · {open ? <em>{open} {t.open.toLowerCase()}</em> : <em className="ok"><Icon name="check" size={12} /></em>}</>}</span>
      </header>
      <div className="lane-body">
        {lane.extra}
        {children}
        {!children && lane.jobs.length === 0 && !lane.extra && <p className="lane-empty">{lane.empty ?? t.nothingSection}</p>}
        {!children && (
          <div className="cards">
            {lane.jobs.map((j, i) => (
              <JobCard key={j.key} job={j} b={b} selected={sel === j.key} wide={lane.wide} dated={lane.dated}
                onSelect={() => onSelect(sel === j.key ? null : j.key)} index={i} />
            ))}
          </div>
        )}
        {lane.after}
      </div>
    </section>
  );
}

function ToursTable({ job, b }: { job: Job; b: BoardState }) {
  const { t, lang } = useT();
  const atraf = job.section === 'atraf';
  return (
    <div className="tours-table">
      <table>
        <thead><tr><th>{t.tourIds}</th><th>{t.group}</th><th className="hide-s">{t.hotel}</th><th className="num">{t.pax}</th>{atraf && <th className="num">{t.notGoing}</th>}</tr></thead>
        <tbody>
          {job.tours.map((tr, i) => (
            <tr key={tr.code + i} style={{ ['--i' as string]: Math.min(i, 16) }}>
              <td dir="ltr"><b>{tr.code}</b></td><td>{tr.group}</td>
              <td className="hide-s dim">{nameOf(b.masters.hotels.find((h) => h.id === b.tourHotels[tr.code]), lang)}</td>
              <td className="num">{tr.pax}</td>
              {atraf && <td className={cx('num', (tr.notGoing ?? 0) > 0 && 'not-going')}>{tr.notGoing || ''}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BoardView({ tab, b, date, sel, onSelect }: { tab: Tab; b: BoardState; date: string; sel: string | null; onSelect: (k: string | null) => void }) {
  const { t } = useT();
  const jobs = dayJobs(b, date).sort(byTime);
  const of = (...types: string[]) => jobs.filter((j) => types.includes(j.type));
  const upcoming = (...types: string[]) => b.jobs.filter((j) => types.includes(j.type) && j.date > date).sort((x, y) => x.date.localeCompare(y.date) || byTime(x, y)).slice(0, 12);
  let lanes: LaneDef[] = [];
  if (tab === 'wajba') return <WajbaLanes b={b} date={date} />;
  if (tab === 'today') {
    lanes = [
      { id: 'arr', title: t.arrivals, icon: 'land', tone: 'arr', jobs: of('arrival') },
      { id: 'dep', title: t.departures, icon: 'takeoff', tone: 'dep', jobs: of('departure') },
      { id: 'other', title: `${t.section.atraf} · ${t.short.subvenue} · ${t.section.private}`, icon: 'dome', tone: 'atr', jobs: of('atrafH', 'atrafR', 'nk', 'kn', 'private') },
    ];
  } else if (tab === 'airport') {
    lanes = [
      { id: 'arr', title: t.arrivals, icon: 'land', tone: 'arr', jobs: of('arrival'), wide: true },
      { id: 'dep', title: t.departures, icon: 'takeoff', tone: 'dep', jobs: of('departure'), wide: true },
    ];
  } else if (tab === 'atraf') {
    lanes = (['atrafH', 'atrafR'] as const).map((type, n) => {
      const list = of(type);
      const neu = NEW_ATRAF[type];
      return {
        id: type, title: t[type], icon: 'dome' as IconName, tone: n ? 'sub' : 'atr', jobs: list,
        after: list[0]?.tours.length ? <ToursTable job={list[0]} b={b} /> : (
          <button type="button" className={cx('btn btn-add', sel === neu && 'on')} onClick={() => onSelect(neu)}><Icon name="plus" size={16} /> {t.newAtraf} {t[type]}</button>
        ),
        extra: !list.length ? <p className="lane-help">{b.sync.njfUrl ? t.atrafSheetLane : t.atrafHelp}</p> : undefined,
      };
    });
  } else if (tab === 'subvenue') {
    const nk = of('nk'), kn = of('kn');
    lanes = [
      { id: 'nk', title: t.nk, icon: 'swap', tone: 'sub', jobs: nk, after: nk[0]?.tours.length ? <ToursTable job={nk[0]} b={b} /> : undefined },
      { id: 'kn', title: t.kn, icon: 'swap', tone: 'dep', jobs: kn, after: kn[0]?.tours.length ? <ToursTable job={kn[0]} b={b} /> : undefined },
      { id: 'next', title: t.comingDays, icon: 'day', tone: 'sub', jobs: upcoming('nk', 'kn'), wide: true, dated: true, empty: t.nothingComing },
    ];
  } else if (tab === 'private') {
    lanes = [
      { id: 'p', title: t.tabs.private, icon: 'car', tone: 'pri', jobs: of('private'), wide: true, empty: t.privateHelp, after: (
        <button type="button" className={cx('btn btn-add', sel === NEW_PRIVATE && 'on')} onClick={() => onSelect(NEW_PRIVATE)}><Icon name="plus" size={16} /> {t.newPrivate}</button>
      ) },
      { id: 'next', title: `${t.tabs.private} · ${t.comingDays}`, icon: 'day', tone: 'pri', jobs: upcoming('private'), wide: true, dated: true, empty: t.nothingComing },
    ];
  }
  return (
    <div className={cx('lanes', `lanes-${lanes.length}`)} key={`${tab}-${date}`}>
      {lanes.map((l, i) => <Lane key={l.id} lane={l} b={b} sel={sel} onSelect={onSelect} n={i} />)}
    </div>
  );
}

/* ---------------- the inspector ---------------- */

export function Inspector({ tab, b, date, sel, onSelect, actions, flash }: {
  tab: Tab; b: BoardState; date: string; sel: string | null; onSelect: (k: string | null) => void; actions: Actions; flash: (s: string) => void;
}) {
  const { t } = useT();
  const job = sel ? b.jobs.find((j) => j.key === sel) : undefined;
  if (job) return <div className="insp-in" key={job.key}><JobDetail job={job} b={b} actions={actions} onClose={() => onSelect(null)} /></div>;
  const atrafType = sel === NEW_ATRAF.atrafH ? 'atrafH' : sel === NEW_ATRAF.atrafR ? 'atrafR' : null;
  if (atrafType) {
    return (
      <div className="insp-in" key={sel}>
        <div className={cx('detail', atrafType === 'atrafH' ? 'tone-atr' : 'tone-sub')}>
          <div className="detail-head">
            <span className="detail-mark"><Icon name="dome" size={22} /></span>
            <div className="detail-title"><h2>{t[atrafType]}</h2><small>{t.atrafHelp}</small></div>
            <button type="button" className="btn btn-ghost icon-btn" onClick={() => onSelect(null)} aria-label={t.close}><Icon name="x" /></button>
          </div>
          <AtrafEditor key={`${sel}-${date}`} b={b} type={atrafType} date={date} actions={actions} onDone={() => onSelect(`${atrafType}|${date}`)} />
        </div>
      </div>
    );
  }
  if (sel === NEW_PRIVATE || (tab === 'private' && !sel)) {
    const blank: Job = { key: 'private|new', type: 'private', section: 'private', date, groups: '', codes: '', pax: 0, tours: [], route: '', source: 'typed' };
    return (
      <div className="insp-in" key={sel ?? 'private'}>
        <div className="detail tone-pri">
          <div className="detail-head">
            <span className="detail-mark"><Icon name="car" size={22} /></span>
            <div className="detail-title"><h2>{t.newPrivate}</h2><small>{t.privateHelp}</small></div>
            {sel && <button type="button" className="btn btn-ghost icon-btn" onClick={() => onSelect(null)} aria-label={t.close}><Icon name="x" /></button>}
          </div>
          <LineEditor key={`${sel}-${date}`} job={blank} b={b} actions={actions} onDone={() => onSelect(null)} />
        </div>
      </div>
    );
  }
  if (tab === 'wajba') return <div className="insp-in" key={`wajba-${date}`}><WajbaSide b={b} date={date} /></div>;
  return <div className="insp-in" key={`sum-${date}`}><DaySummary b={b} date={date} onSelect={onSelect} flash={flash} /></div>;
}

function DaySummary({ b, date, onSelect, flash }: { b: BoardState; date: string; onSelect: (k: string | null) => void; flash: (s: string) => void }) {
  const { t, lang } = useT();
  const jobs = dayJobs(b, date).sort(byTime);
  const open = jobs.filter((j) => isOpen(j, b));
  const needTime = jobs.filter((j) => j.needsTime);
  const flights = jobs.filter(hasFlight);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(h); }, []);
  const booked = jobs.length - open.length;
  const openN = useCount(open.length);
  const drivers = useMemo(() => {
    const m = new Map<string, { vehicles: number; amount: number }>();
    const byKey = new Map(b.jobs.map((j) => [j.key, j]));
    for (const a of b.allocations) {
      if (a.date !== date) continue;
      const v = lineView(a, byKey.get(a.job), b.masters);
      const x = m.get(a.driver) ?? { vehicles: 0, amount: 0 };
      x.vehicles += a.qty; x.amount += v.amount + v.nidaAmount;
      m.set(a.driver, x);
    }
    return [...m].map(([id, x]) => ({ id, name: nameOf(b.masters.drivers.find((d) => d.id === id), lang) || t.noDriver, ...x }));
  }, [b, date, lang, t.noDriver]);
  const [msgLang, setMsgLang] = useState<Lang>(lang);
  useEffect(() => setMsgLang(lang), [lang]);
  const text = useMemo(() => staffMessage(date, b.jobs, b.allocations, b.masters, b.tourHotels, b.wajba, msgLang), [b, date, msgLang]);
  const copy = async () => { try { await navigator.clipboard.writeText(text); flash(t.copied); } catch { flash(t.copied); } };

  return (
    <div className="summary">
      <div className="sum-progress">
        <b className="sum-big">{openN}</b>
        <div>
          <h2>{open.length ? t.open : t.allBooked}</h2>
          <p>{booked} / {jobs.length} {t.booked.toLowerCase()}</p>
        </div>
      </div>

      {needTime.length > 0 && (
        <div className="sum-sec">
          <h3><Icon name="alert" size={15} /> {t.needsTime}</h3>
          {needTime.map((j) => (
            <button type="button" key={j.key} className="sum-row warn-row" onClick={() => onSelect(j.key)}>
              <b dir="ltr">{j.flight}</b><span>{j.nkerpTimes?.map(ampm).join(' · ')}</span><Icon name="right" size={15} className="flip" />
            </button>
          ))}
        </div>
      )}

      {flights.length > 0 && (
        <div className="sum-sec">
          <h3><Icon name="plane" size={15} /> {t.flights}</h3>
          {flights.map((j) => {
            const due = landingDue(j, now);
            const late = due != null && due >= 0 && due <= 240;
            return (
              <div key={j.key} className={cx('sum-row flight-row', late && 'warn-row')}>
                <button type="button" className="flight-open" onClick={() => onSelect(j.key)}>
                  <b>{j.flightTime ? ampm(j.flightTime) : '—'}</b>
                  <span><bdi dir="ltr">{j.flight}</bdi> · {j.type === 'arrival' ? t.lands : t.departure}{late ? ` · ${t.dueShort(due!)}` : ''}</span>
                </button>
                <a className={cx('btn btn-sm', late ? 'btn-primary' : 'btn-ghost')} href={googleFlightUrl(j.flight ?? '', j.flightDate ?? j.date)} target="_blank" rel="noreferrer" aria-label={`${t.checkLive} ${j.flight}`}>
                  <Icon name="search" size={14} /> {t.checkLive}
                </a>
              </div>
            );
          })}
        </div>
      )}

      {open.length > 0 && (
        <div className="sum-sec">
          <h3>{t.open}</h3>
          {open.slice(0, 8).map((j) => (
            <button type="button" key={j.key} className="sum-row" onClick={() => onSelect(j.key)}>
              <b>{j.time ? ampm(j.time) : '—'}</b><span>{j.type === 'arrival' || j.type === 'departure' ? `${j.flight} · ${j.groups}` : t[j.type as 'nk'] ?? j.groups}</span><i>{j.pax}</i>
            </button>
          ))}
          {open.length > 8 && <p className="dim small">+{open.length - 8}</p>}
        </div>
      )}

      {drivers.length > 0 && (
        <div className="sum-sec">
          <h3>{t.driver}</h3>
          {drivers.map((d) => (
            <div key={d.id || 'none'} className="sum-row static drv-row"><b>{d.name}</b><span>{d.vehicles} {t.vehicles}</span><i className="money-i">{fmt(d.amount)}</i></div>
          ))}
        </div>
      )}

      <div className="sum-sec wa-sec">
        <h3><Icon name="whatsapp" size={15} /> {t.audStaff}
          <span className="seg seg-sm">
            <button type="button" className={cx(msgLang === 'ar' && 'on')} onClick={() => setMsgLang('ar')}>عربي</button>
            <button type="button" className={cx(msgLang === 'en' && 'on')} onClick={() => setMsgLang('en')}>EN</button>
          </span>
        </h3>
        <pre className="wa-preview" dir={msgLang === 'ar' ? 'rtl' : 'ltr'}>{text}</pre>
        <div className="wa-act">
          <button type="button" className="btn" onClick={copy}><Icon name="copy" size={15} /> {t.copy}</button>
          <a className="btn btn-wa" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={16} /> {t.openWhatsApp}</a>
        </div>
      </div>
    </div>
  );
}
