import { useEffect, useMemo, useRef, useState } from 'react';
import { ampm, coverage, defaultNida, isNoFlight, lineView, parseClock } from '../shared/barnamaj.ts';
import { defaultPrice, hotelOf, suggestVehicle, vehicleOf } from '../shared/catalog.ts';
import type { Allocation, AtrafDay, BoardState, Job, Masters } from '../shared/types.ts';
import { dName, nameOf, useT, vName } from './i18n.ts';
import { Icon, type IconName } from './icons.tsx';
import { clock, cx, dayMonth, fmt, googleFlightUrl, minutesSince, weekday } from './util.ts';

export interface Actions {
  save: (a: Partial<Allocation>) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
  setTime: (key: string, time: string | null) => Promise<boolean>;
  setHotel: (codes: string[], hotel: string | null) => Promise<boolean>;
  saveAtraf: (a: Omit<AtrafDay, 'key' | 'updatedAt'>) => Promise<boolean>;
  deleteAtraf: (key: string) => Promise<boolean>;
  message: (jobKey: string) => void;
  openLists: () => void;
}

export const ICON: Record<string, IconName> = {
  arrival: 'land', departure: 'takeoff', atrafH: 'dome', atrafR: 'dome', nk: 'swap', kn: 'swap', private: 'car',
};
export const TONE: Record<string, string> = {
  arrival: 'arr', departure: 'dep', atrafH: 'atr', atrafR: 'atr', nk: 'sub', kn: 'sub', private: 'pri',
};

type Tx = ReturnType<typeof useT>['t'];

export function jobTitle(job: Job, t: Tx) {
  if (job.type === 'arrival' || job.type === 'departure') {
    const fl = job.flight && !/^NA\b/.test(job.flight) ? job.flight : t.noFlight;
    return `${fl} · ${t.ports[job.port ?? 'OT']}`;
  }
  if (job.type === 'private') return job.groups || t.privateBooking;
  return t[job.type];
}

/* ---------------- the ink stamp ---------------- */

export function Stamp({ fresh }: { fresh: boolean }) {
  const { t } = useT();
  return (
    <span className={cx('stamp', fresh && 'stamp-in')} aria-label={t.booked}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="32" cy="32" r="24.5" fill="none" stroke="currentColor" strokeWidth="1" />
        <path d="m22 33 7 7 13-15" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="stamp-word">{t.stampBooked}</span>
    </span>
  );
}

/* ---------------- a job on the board ---------------- */

export function jobSub(job: Job, t: Tx) {
  if (job.section === 'atraf') {
    const not = (job.paxAll ?? job.pax) - job.pax;
    return `${job.tours.length} ${t.tours.toLowerCase()}${not > 0 ? ` · ${not} ${t.notGoing.toLowerCase()}` : ''}${job.source === 'NJF - 26' ? ` · ${t.njf}` : ''}`;
  }
  if (job.type === 'private') return [job.route, job.codes].filter(Boolean).join(' · ') || t.typed;
  return job.groups;
}

/** Booked lines of a job, worked out. */
export function jobMoney(job: Job, allocs: Allocation[], m: Masters) {
  const mine = allocs.filter((a) => a.job === job.key);
  let amount = 0, missing = false;
  for (const a of mine) { const v = lineView(a, job, m); amount += v.amount + v.nidaAmount; if (v.price == null) missing = true; }
  return { mine, amount, missing, vehicles: mine.reduce((s, a) => s + a.qty, 0) };
}

export function JobCard({ job, b, selected, onSelect, index = 0, wide, dated }: {
  job: Job; b: BoardState; selected: boolean; onSelect: () => void; index?: number; wide?: boolean; dated?: boolean;
}) {
  const { t, lang } = useT();
  const { mine, amount, missing } = jobMoney(job, b.allocations, b.masters);
  const { seats } = coverage(job, b.allocations, b.masters);
  const booked = mine.length > 0;
  const wasBooked = useRef(booked);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (booked && !wasBooked.current) { setFresh(true); const h = setTimeout(() => setFresh(false), 900); wasBooked.current = booked; return () => clearTimeout(h); }
    wasBooked.current = booked;
  }, [booked]);
  const c = clock(job.time);
  const short = booked && seats > 0 && seats < job.pax;
  return (
    <button type="button" onClick={onSelect} aria-pressed={selected}
      className={cx('card', `tone-${TONE[job.type]}`, selected && 'is-sel', booked && 'is-booked', job.needsTime && 'needs-time', wide && 'wide')}
      style={{ ['--i' as string]: Math.min(index, 10) }}>
      <span className="card-face">
        <span className="card-top">
          <span className="card-time">
            {c ? <><b>{c.hm}</b><small>{c.p}</small></> : <b className="dim">—:—</b>}
          </span>
          <span className="card-kind"><Icon name={ICON[job.type]} size={15} /><span>{dated ? `${weekday(job.date, lang)} ${dayMonth(job.date, lang)}` : job.type === 'arrival' ? t.lands : job.type === 'departure' ? (job.time ? t.leaves : t.flight) : t.section[job.section]}</span></span>
          <span className="card-pax"><b>{job.pax}</b> {t.pax}</span>
        </span>
        <span className="card-title">{jobTitle(job, t)}</span>
        <span className="card-sub">{jobSub(job, t)}</span>
        {wide && job.codes && job.section !== 'atraf' && job.type !== 'private' && <span className="card-codes">{job.codes}</span>}
        {job.type === 'departure' && job.flightTime && (
          <span className="card-flight"><Icon name="plane" size={12} /> {t.flightAt} {ampm(job.flightTime)}{job.flightDate !== job.date ? ` · ${weekday(job.flightDate!, lang)} ${dayMonth(job.flightDate!, lang)}` : ''}</span>
        )}
        <span className="card-foot">
          {job.needsTime && <span className="flag"><Icon name="alert" size={12} /> {t.needsTime}</span>}
          {booked ? (
            <span className="booked-sum">
              <span>{mine.map((a) => `${a.qty} × ${vName(b.masters, a.vehicle, lang)}${a.bags ? ` (${t.bags})` : ''}`).join(', ')}</span>
              <small className={cx((missing || short) && 'warn')}>{short ? t.seatsShort(job.pax - seats) : missing ? t.priceMissing : `${fmt(amount)} IQD`}</small>
            </span>
          ) : !job.needsTime && <span className="open-pill"><Icon name="plus" size={13} /> {t.addVehicle}</span>}
        </span>
        {booked && <span className="card-stamp"><Stamp fresh={fresh} /></span>}
      </span>
    </button>
  );
}

/* ---------------- seats against pax (Atraf "not going" frees seats) ---------------- */

function SeatsBar({ job, b }: { job: Job; b: BoardState }) {
  const { t } = useT();
  const { seats } = coverage(job, b.allocations, b.masters);
  if (!job.pax) return null;
  const k = Math.min(1, seats / job.pax);
  const diff = seats - job.pax;
  return (
    <div className={cx('seats', diff < 0 ? 'short' : 'ok')}>
      <span className="seats-label">{t.seatsBooked} <b>{seats}</b> / {job.pax}</span>
      <i aria-hidden="true"><em style={{ ['--w' as string]: k }} /></i>
      <small>{diff < 0 ? t.seatsShort(-diff) : diff > 0 ? t.seatsSpare(diff) : t.allBooked}</small>
    </div>
  );
}

/** Everything about one job, in the inspector: time fix, tours and hotels, seats, booked lines, the editor. */
export function JobDetail({ job, b, actions, onClose }: { job: Job; b: BoardState; actions: Actions; onClose: () => void }) {
  const { t, lang } = useT();
  const { mine, amount, missing, vehicles } = jobMoney(job, b.allocations, b.masters);
  const [adding, setAdding] = useState(mine.length === 0);
  const [editing, setEditing] = useState<string | null>(null);
  const [atrafEdit, setAtrafEdit] = useState(false);
  useEffect(() => { setAdding(b.allocations.filter((a) => a.job === job.key).length === 0); setEditing(null); setAtrafEdit(false); }, [job.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const c = clock(job.time);
  const atraf = job.section === 'atraf' ? b.atraf[job.key] : undefined;
  return (
    <div className={cx('detail', `tone-${TONE[job.type]}`)}>
      <div className="detail-head">
        <span className="detail-mark"><Icon name={ICON[job.type]} size={22} /></span>
        <div className="detail-title">
          <h2>{jobTitle(job, t)}</h2>
          <small>{job.type === 'arrival' ? t.arrival : job.type === 'departure' ? t.departure : t.section[job.section]} · {weekday(job.date, lang)} {dayMonth(job.date, lang)}</small>
        </div>
        <button type="button" className="btn btn-ghost icon-btn" onClick={onClose} aria-label={t.close}><Icon name="x" /></button>
      </div>
      <div className="detail-facts">
        <span><small>{job.type === 'arrival' ? t.lands : job.type === 'departure' ? t.leaves : t.time}</small><b>{c ? `${c.hm} ${c.p}` : '—'}</b></span>
        <span><small>{job.section === 'atraf' ? t.going : t.pax}</small><b>{job.pax}{job.paxAll && job.paxAll > job.pax ? <small className="of"> / {job.paxAll}</small> : null}</b></span>
        <span><small>{t.route}</small><b dir="ltr">{job.route || '—'}</b></span>
        <span><small>{t.amount}</small><b className={cx('money-b', missing && 'warn')}>{vehicles ? (missing ? t.priceMissing : fmt(amount)) : '—'}</b></span>
      </div>
      {job.type === 'departure' && job.flightTime && (
        <p className="detail-note"><Icon name="plane" size={14} /> {job.flight} · {t.flightAt} {ampm(job.flightTime)} · {weekday(job.flightDate!, lang)} {dayMonth(job.flightDate!, lang)}</p>
      )}
      {job.groups && job.section !== 'atraf' && job.type !== 'private' && <p className="detail-groups">{job.groups}</p>}
      {job.note && <p className="detail-groups">{job.note}</p>}

      {job.needsTime ? <TimeFix job={job} actions={actions} /> : <FlightCheck job={job} actions={actions} />}

      <SeatsBar job={job} b={b} />

      {atraf && (atrafEdit
        ? <AtrafEditor b={b} type={atraf.type} date={atraf.date} initial={atraf} actions={actions} onDone={() => setAtrafEdit(false)} />
        : (
          <div className="detail-sec">
            {atraf.source === 'sheet' && (
              <p className="detail-note">
                <Icon name="sheet" size={14} />
                {b.sync.njfUrl ? <a href={b.sync.njfUrl} target="_blank" rel="noreferrer">{t.fromNjf}</a> : t.fromNjf}
              </p>
            )}
            <h3>{t.atrafList} <small>{job.tours.length}</small>
              <button type="button" className="btn btn-ghost btn-sm push" onClick={() => setAtrafEdit(true)}><Icon name="list" size={14} /> {atraf.source === 'sheet' ? t.editNotGoing : t.editTours}</button>
            </h3>
            <TourHotels job={job} b={b} actions={actions} atraf />
          </div>
        ))}

      {!atraf && job.tours.length > 0 && (
        <div className="detail-sec">
          <h3><Icon name="hotel" size={15} /> {t.hotelsBags} <small>{job.tours.length}</small></h3>
          <TourHotels job={job} b={b} actions={actions} />
        </div>
      )}

      <div className="detail-sec">
        <h3>{t.vehiclesTitle} {vehicles > 0 && <small>{vehicles}</small>}
          {mine.length > 0 && <button type="button" className="btn btn-ghost btn-sm push wa-ink" onClick={() => actions.message(job.key)}><Icon name="whatsapp" size={15} /> {t.zairMsg}</button>}
        </h3>
        <div className="lines">
          {mine.map((a) => editing === a.id
            ? <LineEditor key={a.id} job={job} b={b} initial={a} actions={actions} onDone={() => setEditing(null)} />
            : <LineSummary key={a.id} a={a} job={job} m={b.masters} onEdit={() => { setEditing(a.id); setAdding(false); }} />)}
          {adding
            ? <LineEditor job={job} b={b} actions={actions} onDone={() => setAdding(false)} />
            : <button type="button" className="btn btn-add" onClick={() => { setAdding(true); setEditing(null); }}>
                <Icon name="plus" size={16} /> {mine.length ? t.addAnother : t.addVehicle}
              </button>}
        </div>
      </div>
    </div>
  );
}

/** Each tour with its hotel (for the bags pick-up and drop), and Atraf "not going". */
function TourHotels({ job, b, actions, atraf }: { job: Job; b: BoardState; actions: Actions; atraf?: boolean }) {
  const { t, lang } = useT();
  const hotels = b.masters.hotels;
  const codes = [...new Set(job.tours.map((x) => x.code).filter(Boolean))];
  return (
    <div className="tours-table hotel-table">
      <table>
        <thead>
          <tr><th>{t.tourIds}</th><th>{t.group}</th><th className="num">{t.pax}</th>{atraf && <th className="num">{t.notGoing}</th>}<th>{t.hotel}</th></tr>
        </thead>
        <tbody>
          {job.tours.map((tr, i) => (
            <tr key={tr.code + i} style={{ ['--i' as string]: Math.min(i, 16) }}>
              <td dir="ltr"><b>{tr.code || '—'}</b>{job.nkerpTimes && tr.time && <small className="tt"> {ampm(tr.time)}</small>}</td>
              <td>{tr.group}{tr.leader && <small className="dim"> · {tr.leader}</small>}</td>
              <td className="num">{tr.pax}</td>
              {atraf && <td className={cx('num', (tr.notGoing ?? 0) > 0 && 'not-going')}>{tr.notGoing || ''}</td>}
              <td>
                {tr.code && hotels.length > 0 ? (
                  <select className="mini-select" value={b.tourHotels[tr.code] ?? ''} onChange={(e) => void actions.setHotel([tr.code], e.target.value || null)} aria-label={`${t.hotel} ${tr.code}`}>
                    <option value="">{t.noHotel}</option>
                    {hotels.map((h) => <option key={h.id} value={h.id}>{nameOf(h, lang)}</option>)}
                  </select>
                ) : <span className="dim">{nameOf(hotelOf(b.masters, b.tourHotels[tr.code]), lang) || '—'}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {hotels.length > 0 && codes.length > 1 && (
        <div className="all-hotel">
          <span>{t.allTo}</span>
          <select className="mini-select" value="" onChange={(e) => { if (e.target.value) void actions.setHotel(codes, e.target.value === '-' ? null : e.target.value); }}>
            <option value="">…</option>
            {hotels.map((h) => <option key={h.id} value={h.id}>{nameOf(h, lang)}</option>)}
            <option value="-">{t.noHotel}</option>
          </select>
        </div>
      )}
      {!hotels.length && <p className="lane-help small">{t.listHelp.hotels} <button type="button" className="btn btn-ghost btn-sm" onClick={actions.openLists}>{t.openLists}</button></p>}
    </div>
  );
}

function LineSummary({ a, job, m, onEdit }: { a: Allocation; job: Job; m: Masters; onEdit: () => void }) {
  const { t, lang } = useT();
  const v = lineView(a, job, m);
  const d = dName(m, a.driver, lang);
  return (
    <div className={cx('line', a.bags && 'is-bags')}>
      <span className="line-veh"><Icon name={a.bags ? 'bag' : 'bus'} size={16} /> <b>{a.qty} × {vName(m, a.vehicle, lang)}</b></span>
      <span className="line-drv">{d || <em className="dim">{t.noDriver}</em>}</span>
      {a.bags && <span className="line-prog">{t.bags}{a.hotel ? ` · ${nameOf(hotelOf(m, a.hotel), lang)}` : ''}{a.time ? ` · ${ampm(a.time)}` : ''}</span>}
      {!a.bags && v.seats > 0 && <span className="line-prog">{v.seats} {t.seats}</span>}
      {v.route && <span className="line-prog" dir="ltr">{v.route}</span>}
      {a.tours?.length ? <span className="line-tours">{v.codes} · {v.pax} {t.pax}</span> : null}
      <span className="line-money">
        {v.price == null ? <em className="warn">{t.priceMissing}</em> : <>{fmt(v.amount)}</>}
        {a.nida && v.nidaAmount > 0 && <small> + {t.nida} {fmt(v.nidaAmount)}</small>}
      </span>
      {a.note && <span className="line-note">{a.note}</span>}
      <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit}>{t.edit}</button>
    </div>
  );
}

/* ---------------- a booked line, edited ---------------- */

export function LineEditor({ job, b, initial, actions, onDone }: {
  job: Job; b: BoardState; initial?: Allocation; actions: Actions; onDone: () => void;
}) {
  const { t, lang } = useT();
  const m = b.masters;
  const [veh, setVeh] = useState<string>(initial?.vehicle ?? suggestVehicle(m, job.pax));
  const [qty, setQty] = useState(initial?.qty ?? Math.max(1, Math.ceil(job.pax / Math.max(1, vehicleOf(m, initial?.vehicle ?? suggestVehicle(m, job.pax)).seats || job.pax || 1))));
  const [drv, setDrv] = useState<string>(initial?.driver ?? '');
  const [route, setRoute] = useState(initial?.route ?? '');
  const [price, setPrice] = useState<string>(initial?.price != null ? String(initial.price) : '');
  const [override, setOverride] = useState(initial?.price != null);
  const [nida, setNida] = useState(initial?.nida ?? defaultNida(job, initial?.vehicle ?? veh, m));
  const [nidaTouched, setNidaTouched] = useState(Boolean(initial));
  const [nidaRate, setNidaRate] = useState<string>(initial?.nidaRate != null ? String(initial.nidaRate) : '');
  const [tours, setTours] = useState<string[] | null>(initial?.tours?.length ? initial.tours : null);
  const [pax, setPax] = useState<string>(initial?.pax != null ? String(initial.pax) : '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [bags, setBags] = useState(initial?.bags ?? false);
  const [hotel, setHotel] = useState(initial?.hotel ?? '');
  const [busy, setBusy] = useState(false);
  const isPrivate = job.type === 'private';
  const typedPax = isPrivate;
  const [name, setName] = useState(initial?.group ?? '');
  const [tourText, setTourText] = useState(initial?.tourText ?? '');
  const [time, setTime] = useState(initial?.time ? ampm(initial.time) : '');
  const [timeBad, setTimeBad] = useState(false);

  // the hotels of this job's tours come first for a bags line
  const jobHotels = useMemo(() => [...new Set(job.tours.map((x) => b.tourHotels[x.code]).filter(Boolean))], [job.tours, b.tourHotels]);
  useEffect(() => { if (bags && !hotel && jobHotels.length === 1) setHotel(jobHotels[0]); }, [bags]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!m.vehicles.length) {
    return (
      <div className="editor editor-empty">
        <p><Icon name="alert" size={16} /> {t.needVehicles}</p>
        <span className="editor-btns">
          <button type="button" className="btn btn-ghost" onClick={onDone}>{t.cancel}</button>
          <button type="button" className="btn btn-primary" onClick={actions.openLists}><Icon name="list" size={16} /> {t.openLists}</button>
        </span>
      </div>
    );
  }

  const effRoute = route.trim().toUpperCase() || job.route;
  const listed = defaultPrice(m, effRoute, veh);
  const usesList = listed != null && !override;
  const priceNum = usesList ? listed : Number(String(price).replace(/[^\d]/g, '')) || null;
  const rateFixed = vehicleOf(m, veh).nida ?? null;
  const rate = rateFixed || (Number(nidaRate.replace(/[^\d]/g, '')) || 0);
  const codes = [...new Set(job.tours.map((x) => x.code).filter(Boolean))];
  const going = (x: { pax: number; notGoing?: number }) => Math.max(0, x.pax - (x.notGoing ?? 0));
  const pickedPax = tours ? job.tours.filter((x) => tours.includes(x.code)).reduce((s, x) => s + going(x), 0) : job.pax;
  const total = (priceNum ?? 0) * qty + (nida ? rate * qty : 0);
  const seats = bags ? 0 : vehicleOf(m, veh).seats * qty;
  const needPax = typedPax ? Number(pax) || 0 : pickedPax;

  const pickVehicle = (v: string) => {
    setVeh(v);
    if (!nidaTouched) setNida(defaultNida(job, v, m));
  };

  const submit = async () => {
    let clockTime: string | undefined;
    if ((isPrivate || bags) && time.trim()) {
      const c = parseClock(time);
      if (!c) { setTimeBad(true); return; }
      clockTime = c;
    }
    setBusy(true);
    const ok = await actions.save({
      ...(initial ? { id: initial.id } : {}),
      ...(isPrivate ? { group: name.trim() || undefined, tourText: tourText.trim() || undefined } : {}),
      time: isPrivate || bags ? clockTime : undefined,
      job: initial?.job ?? job.key, date: initial?.date ?? job.date, route: route.trim().toUpperCase() || undefined,
      vehicle: veh, qty, driver: drv, price: usesList ? null : priceNum, nida,
      nidaRate: rateFixed ? null : (Number(nidaRate.replace(/[^\d]/g, '')) || null),
      bags: bags || undefined, hotel: bags ? hotel || undefined : undefined,
      tours: tours && tours.length < codes.length ? tours : undefined,
      pax: typedPax ? (Number(pax) || 0) : (initial?.pax ?? null), note: note.trim() || undefined,
    });
    setBusy(false);
    if (ok) onDone();
  };

  const idBase = `${job.key}-${initial?.id ?? 'new'}`;
  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {isPrivate && (
        <div className="f-row f-private">
          <label className="field f-name"><span>{t.group}</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePh} required /></label>
          <label className="field"><span>{t.tourIds}</span><input value={tourText} onChange={(e) => setTourText(e.target.value)} placeholder={t.tourIdPh} /></label>
          {!bags && <label className="field f-time"><span>{t.time}</span><input value={time} onChange={(e) => { setTime(e.target.value); setTimeBad(false); }} placeholder={t.timePh} aria-invalid={timeBad} /></label>}
        </div>
      )}

      <div className="bags-toggle">
        <label className={cx('switch', bags && 'on')}>
          <input type="checkbox" checked={bags} onChange={(e) => setBags(e.target.checked)} />
          <i aria-hidden="true" />
        </label>
        <span><b><Icon name="bag" size={15} /> {t.bagsLine}</b><small>{t.bagsHelp}</small></span>
      </div>
      {bags && (
        <div className="f-row">
          <label className="field f-name">
            <span>{t.hotel}</span>
            <select value={hotel} onChange={(e) => setHotel(e.target.value)}>
              <option value="">{t.noHotel}</option>
              {[...m.hotels].sort((x, y) => Number(jobHotels.includes(y.id)) - Number(jobHotels.includes(x.id))).map((h) => <option key={h.id} value={h.id}>{nameOf(h, lang)}{h.area ? ` · ${h.area}` : ''}</option>)}
            </select>
          </label>
          <label className="field f-time"><span>{t.time}</span><input value={time} onChange={(e) => { setTime(e.target.value); setTimeBad(false); }} placeholder={t.timePh} aria-invalid={timeBad} /></label>
        </div>
      )}

      <fieldset className="f-veh">
        <legend>{t.vehicle}</legend>
        <div className="chips" role="radiogroup">
          {m.vehicles.map((v) => (
            <label key={v.id} className={cx('chip', veh === v.id && 'on')}>
              <input type="radio" name={`veh-${idBase}`} checked={veh === v.id} onChange={() => pickVehicle(v.id)} />
              <span>{nameOf(v, lang)}</span><small>{v.seats || ''}{v.size ? ` · ${v.size}` : ''}</small>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="f-row">
        <label className="field f-qty">
          <span>{t.qty}</span>
          <span className="stepper">
            <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="−"><Icon name="minus" size={16} /></button>
            <input inputMode="numeric" value={qty} onChange={(e) => setQty(Math.max(1, Math.min(99, Number(e.target.value.replace(/\D/g, '')) || 1)))} />
            <button type="button" onClick={() => setQty((q) => Math.min(99, q + 1))} aria-label="+"><Icon name="plus" size={16} /></button>
          </span>
        </label>
        <label className="field f-drv">
          <span>{t.driver}</span>
          <select value={drv} onChange={(e) => setDrv(e.target.value)}>
            <option value="">{t.noDriver}</option>
            {m.drivers.map((d) => <option key={d.id} value={d.id}>{nameOf(d, lang)}{d.car ? ` · ${d.car}` : ''}</option>)}
          </select>
        </label>
        <label className="field f-route">
          <span>{t.route}</span>
          <input value={route} onChange={(e) => setRoute(e.target.value)} placeholder={job.route || t.routePh} list={`routes-${idBase}`} dir="ltr" />
          <datalist id={`routes-${idBase}`}>{m.routes.map((r) => <option key={r.id} value={r.code}>{r.name ?? ''}</option>)}</datalist>
        </label>
        {typedPax && !bags && (
          <label className="field f-pax">
            <span>{t.pax}</span>
            <input inputMode="numeric" value={pax} onChange={(e) => setPax(e.target.value.replace(/\D/g, ''))} required />
          </label>
        )}
      </div>

      <div className="f-row">
        <div className="field f-price">
          <span>{t.price}</span>
          {usesList ? (
            <span className="listed">
              <b>{fmt(listed!)}</b> <small>IQD · {t.listPrice}</small>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setOverride(true); setPrice(String(listed)); }}>{t.edit}</button>
            </span>
          ) : (
            <span className="price-in">
              <input inputMode="numeric" placeholder={t.typePrice} value={price ? fmt(Number(price.replace(/\D/g, '')) || 0) : ''}
                onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} aria-label={t.price} />
              <small>IQD</small>
              {listed != null && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setOverride(false); setPrice(''); }}>{t.listPrice}</button>}
            </span>
          )}
        </div>
        <div className="field f-nida">
          <span>{t.nida}</span>
          <span className="nida">
            <label className={cx('switch', nida && 'on')}>
              <input type="checkbox" checked={nida} onChange={(e) => { setNida(e.target.checked); setNidaTouched(true); }} />
              <i aria-hidden="true" />
            </label>
            {nida && (rateFixed
              ? <small>{fmt(rateFixed)} × {qty}</small>
              : <input className="nida-rate" inputMode="numeric" placeholder={t.nidaPer} value={nidaRate ? fmt(Number(nidaRate) || 0) : ''}
                  onChange={(e) => setNidaRate(e.target.value.replace(/\D/g, ''))} aria-label={t.nidaPer} />)}
          </span>
        </div>
      </div>

      {codes.length > 1 && !bags && (
        <fieldset className="f-tours">
          <legend>{t.carries} <small>{t.splitHelp}</small></legend>
          <div className="chips">
            {codes.map((code) => {
              const on = !tours || tours.includes(code);
              const tr = job.tours.find((x) => x.code === code)!;
              return (
                <label key={code} className={cx('chip', 'chip-tour', on && 'on')}>
                  <input type="checkbox" checked={on} onChange={() => {
                    const cur = tours ?? codes;
                    const next = on ? cur.filter((c) => c !== code) : [...cur, code];
                    setTours(next.length === codes.length ? null : next);
                  }} />
                  <span>{code}</span><small>{tr.group} · {job.tours.filter((x) => x.code === code).reduce((s, x) => s + going(x), 0)}</small>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      <label className="field f-note">
        <span>{t.note}</span>
        <input value={note} placeholder={t.notePh} onChange={(e) => setNote(e.target.value)} maxLength={140} />
      </label>

      <div className="editor-foot">
        <span className="editor-total">
          {!bags && needPax > 0 && <small className={cx(seats < needPax && 'warn')}>{seats} {t.seats} / {needPax} {t.pax} · </small>}
          {priceNum == null ? <em className="warn">{t.priceMissing}</em> : <><b>{fmt(total)}</b> <small>IQD</small></>}
        </span>
        <span className="editor-btns">
          {initial && (
            <button type="button" className="btn btn-danger btn-ghost" disabled={busy} onClick={async () => { setBusy(true); const ok = await actions.remove(initial.id); setBusy(false); if (ok) onDone(); }}>
              <Icon name="trash" size={16} /> {t.remove}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onDone} disabled={busy}>{t.cancel}</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !veh || (typedPax && !bags && !Number(pax)) || (isPrivate && !name.trim()) || (tours != null && tours.length === 0)}>
            {busy ? t.saving : t.save}
          </button>
        </span>
      </div>
    </form>
  );
}

/* ---------------- Atraaf Hannana / Rushaid, typed by hand ---------------- */

interface Row { code: string; group: string; leader?: string; pax: string; notGoing: string }

export function AtrafEditor({ b, type, date, initial, actions, onDone }: {
  b: BoardState; type: 'atrafH' | 'atrafR'; date: string; initial?: AtrafDay; actions: Actions; onDone: () => void;
}) {
  const { t } = useT();
  // a list from NJF - 26: its tours and pax are the Sheet's, only "not going" is typed here
  const fromSheet = initial?.source === 'sheet';
  const [rows, setRows] = useState<Row[]>(() => initial?.tours.length
    ? initial.tours.map((x) => ({ code: x.code, group: x.group, leader: x.leader, pax: String(x.pax), notGoing: x.notGoing ? String(x.notGoing) : '' }))
    : [{ code: '', group: '', pax: '', notGoing: '' }]);
  const [time, setTime] = useState(initial?.time ? ampm(initial.time) : '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [paste, setPaste] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [timeBad, setTimeBad] = useState(false);
  // every tour the app knows (NKERP arrivals, transfers), to fill the group and pax from the tour ID
  const known = useMemo(() => {
    const m = new Map<string, { group: string; leader: string; pax: number }>();
    for (const j of b.jobs) for (const x of j.tours) if (x.code && !m.has(x.code) && j.section !== 'atraf') m.set(x.code, { group: x.group, leader: x.leader, pax: x.pax });
    return m;
  }, [b.jobs]);
  const set = (i: number, k: keyof Row, v: string) => setRows((rs) => rs.map((r, n) => {
    if (n !== i) return r;
    const next = { ...r, [k]: v };
    if (k === 'code') { const hit = known.get(v.trim()); if (hit) { if (!r.group) next.group = hit.group; if (!r.pax) next.pax = String(hit.pax); next.leader = hit.leader; } }
    return next;
  }));
  const all = rows.reduce((s, r) => s + (Number(r.pax) || 0), 0);
  const going = rows.reduce((s, r) => s + Math.max(0, (Number(r.pax) || 0) - (Number(r.notGoing) || 0)), 0);

  const addPasted = () => {
    const add: Row[] = [];
    for (const line of (paste ?? '').split(/\r?\n/)) {
      const c = line.split('\t').map((x) => x.trim());
      if (!c.some(Boolean)) continue;
      const hit = known.get(c[0]);
      add.push({ code: c[0] ?? '', group: c[1] || hit?.group || '', leader: hit?.leader, pax: (c[2] ?? '').replace(/\D/g, '') || String(hit?.pax ?? ''), notGoing: (c[3] ?? '').replace(/\D/g, '') });
    }
    setRows((rs) => [...rs.filter((r) => r.code || r.group || r.pax), ...add]);
    setPaste(null);
  };

  const submit = async () => {
    let clockTime: string | undefined;
    if (time.trim()) { const c = parseClock(time); if (!c) { setTimeBad(true); return; } clockTime = c; }
    setBusy(true);
    const ok = await actions.saveAtraf({
      type, date, time: clockTime, note: note.trim() || undefined,
      tours: rows.filter((r) => (r.code || r.group) && Number(r.pax) > 0).map((r) => ({ code: r.code.trim(), group: r.group.trim(), leader: r.leader, pax: Number(r.pax), notGoing: Math.min(Number(r.pax), Number(r.notGoing) || 0) })),
    });
    setBusy(false);
    if (ok) onDone();
  };

  return (
    <form className="editor atraf-editor" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <p className="help">{fromSheet ? t.atrafSheetHelp : t.atrafHelp}</p>
      <div className="f-row">
        <label className="field f-time"><span>{t.time}</span><input value={time} onChange={(e) => { setTime(e.target.value); setTimeBad(false); }} placeholder={t.timePh} aria-invalid={timeBad} /></label>
        <label className="field f-name"><span>{t.note}</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></label>
      </div>
      <div className="grid-edit atraf-grid">
        <table>
          <colgroup><col style={{ width: '27%' }} /><col /><col style={{ width: 58 }} /><col style={{ width: 66 }} /><col style={{ width: 38 }} /></colgroup>
          <thead><tr><th>{t.tourIds}</th><th>{t.group}</th><th className="num">{t.pax}</th><th className="num">{t.notGoing}</th><th /></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><input value={r.code} onChange={(e) => set(i, 'code', e.target.value)} list="known-tours" dir="ltr" aria-label={t.tourIds} readOnly={fromSheet} /></td>
                <td><input value={r.group} onChange={(e) => set(i, 'group', e.target.value)} aria-label={t.group} readOnly={fromSheet} /></td>
                <td><input className="n" inputMode="numeric" value={r.pax} onChange={(e) => set(i, 'pax', e.target.value.replace(/\D/g, ''))} aria-label={t.pax} readOnly={fromSheet} /></td>
                <td><input className={cx('n', Number(r.notGoing) > 0 && 'not-going')} inputMode="numeric" value={r.notGoing} onChange={(e) => set(i, 'notGoing', e.target.value.replace(/\D/g, ''))} aria-label={t.notGoing} /></td>
                <td>{!fromSheet && <button type="button" className="btn btn-ghost btn-sm icon-btn" onClick={() => setRows((rs) => rs.filter((_, n) => n !== i))} aria-label={t.remove}><Icon name="x" size={14} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <datalist id="known-tours">{[...known].map(([code, x]) => <option key={code} value={code}>{x.group} · {x.pax}</option>)}</datalist>
      </div>
      <div className="grid-tools">
        {!fromSheet && <>
          <button type="button" className="btn btn-sm" onClick={() => setRows((rs) => [...rs, { code: '', group: '', pax: '', notGoing: '' }])}><Icon name="plus" size={14} /> {t.addTour}</button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPaste(paste == null ? '' : null)}><Icon name="paste" size={14} /> {t.pasteExcel}</button>
        </>}
        <span className="grid-sum"><b>{going}</b> {t.going.toLowerCase()} · {all} {t.allOnList}</span>
      </div>
      {paste != null && (
        <div className="paste-box">
          <small>{t.pasteHelp} ({t.tourIds}, {t.group}, {t.pax}, {t.notGoing})</small>
          <textarea rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} autoFocus />
          <button type="button" className="btn btn-sm btn-primary" disabled={!paste.trim()} onClick={addPasted}>{t.pasteAdd}</button>
        </div>
      )}
      <div className="editor-foot">
        <span className="editor-total"><b>{going}</b> <small>{t.pax}</small></span>
        <span className="editor-btns">
          {initial && !fromSheet && (
            <button type="button" className="btn btn-danger btn-ghost" disabled={busy} onClick={async () => { setBusy(true); const ok = await actions.deleteAtraf(initial.key); setBusy(false); if (ok) onDone(); }}>
              <Icon name="trash" size={16} /> {t.deleteAtraf}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onDone} disabled={busy}>{t.cancel}</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? t.saving : t.save}</button>
        </span>
      </div>
    </form>
  );
}

/* ---------------- a flight time that needs resolving ---------------- */

export function TimeFix({ job, actions }: { job: Job; actions: Actions }) {
  const { t } = useT();
  const [val, setVal] = useState(job.timeTyped && job.flightTime ? ampm(job.flightTime) : '');
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const when = job.flightDate ?? job.date;
  const set = async () => {
    const tm = parseClock(val);
    if (!tm) { setBad(true); return; }
    setBusy(true); await actions.setTime(job.key, tm); setBusy(false);
  };
  return (
    <div className="timefix">
      <p>
        <Icon name="alert" size={16} /> {t.needsTimeHelp}
        {job.nkerpTimes && <> <span className="nk">{t.nkerpTimes}: {job.nkerpTimes.map(ampm).join(' · ')}</span></>}
      </p>
      <div className="timefix-act">
        <a className="btn" href={googleFlightUrl(job.flight ?? '', when)} target="_blank" rel="noreferrer">
          <Icon name="search" size={16} /> {t.searchGoogle} <span className="dim">{job.flight}</span>
        </a>
        <form onSubmit={(e) => { e.preventDefault(); void set(); }} className="timefix-in">
          <input value={val} onChange={(e) => { setVal(e.target.value); setBad(false); }} placeholder={t.timePh} aria-invalid={bad} aria-label={t.flightAt} />
          <button type="submit" className="btn btn-primary" disabled={busy || !val}>{t.setTime}</button>
        </form>
      </div>
    </div>
  );
}

/* ---------------- every flight: a one-tap live check, and a new time when it is delayed ---------------- */

/** A flight that has a real number: Google search ready for its number and date, and the time can be changed. */
export const hasFlight = (job: Job) => (job.type === 'arrival' || job.type === 'departure') && Boolean(job.flight) && !isNoFlight(job.flight ?? '');

/** Minutes past (positive) or to (negative) an arrival's landing time; null when not an arrival with a time. */
export function landingDue(job: Job, now = Date.now()) {
  if (job.type !== 'arrival' || !job.flightTime) return null;
  return minutesSince(job.flightDate ?? job.date, job.flightTime, now);
}

export function FlightCheck({ job, actions }: { job: Job; actions: Actions }) {
  const { t } = useT();
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState('');
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(h); }, []);
  useEffect(() => { setEditing(false); setVal(''); setBad(false); }, [job.key]);
  if (!hasFlight(job)) return null;
  const due = landingDue(job, now);
  // landing time passed (up to 4 hours) or within the next hour: the check is the thing to do
  const urgent = due != null && due >= -60 && due <= 240;
  const set = async () => {
    const tm = parseClock(val);
    if (!tm) { setBad(true); return; }
    setBusy(true); const ok = await actions.setTime(job.key, tm); setBusy(false);
    if (ok) { setEditing(false); setVal(''); }
  };
  return (
    <div className={cx('flightcheck', urgent && due! >= 0 && 'due')}>
      <p>
        <Icon name={urgent && due! >= 0 ? 'alert' : 'plane'} size={16} />
        <span>{urgent ? (due! >= 0 ? t.dueAgo(due!) : t.dueIn(-due!)) : t.checkHelp}</span>
        {job.timeTyped && <span className="typed">{t.flightAt} {ampm(job.flightTime)} ({t.typedTime})</span>}
      </p>
      <div className="timefix-act">
        <a className={cx('btn', urgent ? 'btn-primary' : '')} href={googleFlightUrl(job.flight ?? '', job.flightDate ?? job.date)} target="_blank" rel="noreferrer">
          <Icon name="search" size={16} /> {t.checkLive} <span className="fl" dir="ltr">{job.flight}</span>
        </a>
        {editing ? (
          <form onSubmit={(e) => { e.preventDefault(); void set(); }} className="timefix-in">
            <input autoFocus value={val} onChange={(e) => { setVal(e.target.value); setBad(false); }} placeholder={t.timePh} aria-invalid={bad} aria-label={t.changeTime} />
            <button type="submit" className="btn btn-primary" disabled={busy || !val}>{t.setTime}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>{t.cancel}</button>
          </form>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}><Icon name="clock" size={14} /> {t.changeTime}</button>
        )}
        {job.timeTyped && !editing && <button type="button" className="btn btn-ghost btn-sm" onClick={() => actions.setTime(job.key, null)}>{t.clearTime}</button>}
      </div>
    </div>
  );
}
