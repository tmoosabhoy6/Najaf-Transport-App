import { useMemo, useState } from 'react';
import { wajbaOf } from '../shared/catalog.ts';
import type { BoardState, WajbaMove } from '../shared/types.ts';
import { api } from './api.ts';
import { useRun } from './ctx.ts';
import { nameOf, useT } from './i18n.ts';
import { Icon } from './icons.tsx';
import { useCount } from './motion.ts';
import { cx, fmt } from './util.ts';

/** Stock per item: everything received minus everything given, up to and including a day. */
export function stock(b: BoardState, upTo?: string) {
  const m = new Map<string, { in: number; out: number; inToday: number; outToday: number }>();
  for (const w of b.masters.wajba) m.set(w.id, { in: 0, out: 0, inToday: 0, outToday: 0 });
  for (const x of b.wajba) {
    if (upTo && x.date > upTo) continue;
    const s = m.get(x.item) ?? m.set(x.item, { in: 0, out: 0, inToday: 0, outToday: 0 }).get(x.item)!;
    if (x.kind === 'in') { s.in += x.qty; if (x.date === upTo) s.inToday += x.qty; } else { s.out += x.qty; if (x.date === upTo) s.outToday += x.qty; }
  }
  return m;
}

function MoveForm({ b, date, kind, onDone }: { b: BoardState; date: string; kind: 'in' | 'out'; onDone?: () => void }) {
  const { t, lang } = useT();
  const run = useRun();
  const [item, setItem] = useState(b.masters.wajba[0]?.id ?? '');
  const [qty, setQty] = useState('');
  const [tour, setTour] = useState('');
  const [group, setGroup] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  // tours known on this day (NKERP and Atraaf), to fill the group from the tour ID
  const known = useMemo(() => {
    const m = new Map<string, string>();
    for (const j of b.jobs) if (j.date === date) for (const x of j.tours) if (x.code && !m.has(x.code)) m.set(x.code, x.group);
    return m;
  }, [b.jobs, date]);
  if (!b.masters.wajba.length) return null;
  const submit = async () => {
    setBusy(true);
    const ok = await run(api.wajba({ date, item, kind, qty: Number(qty), tour: tour.trim() || undefined, group: group.trim() || undefined, note: note.trim() || undefined }));
    setBusy(false);
    if (ok) { setQty(''); setTour(''); setGroup(''); setNote(''); onDone?.(); }
  };
  return (
    <form className="editor wajba-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="f-row">
        <label className="field f-name">
          <span>{t.item}</span>
          <select value={item} onChange={(e) => setItem(e.target.value)}>
            {b.masters.wajba.map((w) => <option key={w.id} value={w.id}>{nameOf(w, lang)}{w.unit ? ` (${w.unit})` : ''}</option>)}
          </select>
        </label>
        <label className="field f-qty-n"><span>{t.qty}</span><input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} required /></label>
      </div>
      {kind === 'out' && (
        <div className="f-row">
          <label className="field">
            <span>{t.tourIds}</span>
            <input value={tour} list={`w-tours-${date}`} dir="ltr" onChange={(e) => { setTour(e.target.value); const g = known.get(e.target.value.trim()); if (g && !group) setGroup(g); }} />
            <datalist id={`w-tours-${date}`}>{[...known].map(([c, g]) => <option key={c} value={c}>{g}</option>)}</datalist>
          </label>
          <label className="field f-name"><span>{t.group}</span><input value={group} onChange={(e) => setGroup(e.target.value)} /></label>
        </div>
      )}
      <label className="field f-note"><span>{t.note}</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></label>
      <div className="editor-foot">
        <span />
        <span className="editor-btns">
          <button type="submit" className="btn btn-primary" disabled={busy || !item || !Number(qty)}>{busy ? t.saving : kind === 'in' ? t.wajbaReceive : t.wajbaGive}</button>
        </span>
      </div>
    </form>
  );
}

function MoveRow({ b, x, i }: { b: BoardState; x: WajbaMove; i: number }) {
  const { t, lang } = useT();
  const run = useRun();
  const w = wajbaOf(b.masters, x.item);
  return (
    <div className={cx('line', 'wajba-line', x.kind === 'in' && 'is-in')} style={{ ['--i' as string]: Math.min(i, 12) }}>
      <span className="line-veh"><Icon name={x.kind === 'in' ? 'download' : 'meal'} size={16} /> <b>{x.qty} × {nameOf(w, lang)}</b></span>
      {(x.group || x.tour) && <span className="line-drv">{[x.tour, x.group].filter(Boolean).join(' · ')}</span>}
      {x.note && <span className="line-note">{x.note}</span>}
      {x.by && <span className="line-prog small">{t.by} {x.by}</span>}
      <button type="button" className="btn btn-ghost btn-sm btn-danger push" onClick={() => { if (confirm(t.confirmDelete)) void run(api.wajbaDelete(x.id)); }} aria-label={t.remove}><Icon name="trash" size={14} /></button>
    </div>
  );
}

export function WajbaLanes({ b, date }: { b: BoardState; date: string }) {
  const { t, lang } = useT();
  const given = b.wajba.filter((x) => x.date === date && x.kind === 'out').sort((x, y) => y.createdAt - x.createdAt);
  const recv = b.wajba.filter((x) => x.date === date && x.kind === 'in').sort((x, y) => y.createdAt - x.createdAt);
  const st = stock(b, date);
  const givenN = useCount(given.reduce((s, x) => s + x.qty, 0));
  const noItems = !b.masters.wajba.length;
  return (
    <div className="lanes lanes-2" key={`wajba-${date}`}>
      <section className="lane tone-atr" style={{ ['--lane' as string]: 0 }}>
        <header className="lane-head">
          <span className="lane-mark"><Icon name="meal" size={18} /></span>
          <h2>{t.wajbaGiven}</h2>
          <span className="lane-meta"><b>{givenN}</b> {t.givenOut.toLowerCase()}</span>
        </header>
        <div className="lane-body">
          <p className="lane-help">{noItems ? t.noWajbaItems : t.wajbaHelp}</p>
          <MoveForm b={b} date={date} kind="out" />
          <div className="lines">
            {given.map((x, i) => <MoveRow key={x.id} b={b} x={x} i={i} />)}
            {!given.length && !noItems && <p className="lane-empty">{t.nothingGiven}</p>}
          </div>
        </div>
      </section>
      <section className="lane tone-sub" style={{ ['--lane' as string]: 1 }}>
        <header className="lane-head">
          <span className="lane-mark"><Icon name="sheet" size={18} /></span>
          <h2>{t.wajbaStock}</h2>
          <span className="lane-meta"><b>{b.masters.wajba.length}</b> {t.item.toLowerCase()}</span>
        </header>
        <div className="lane-body">
          {!noItems && (
            <div className="tours-table">
              <table>
                <thead><tr><th>{t.item}</th><th className="num">{t.received}</th><th className="num">{t.givenOut}</th><th className="num">{t.balance}</th></tr></thead>
                <tbody>
                  {b.masters.wajba.map((w, i) => {
                    const s = st.get(w.id)!;
                    const bal = s.in - s.out;
                    return (
                      <tr key={w.id} style={{ ['--i' as string]: i }}>
                        <td><b>{nameOf(w, lang)}</b>{w.unit && <small className="dim"> · {w.unit}</small>}</td>
                        <td className="num">{fmt(s.in)}{s.inToday ? <small className="ok-t"> +{s.inToday}</small> : null}</td>
                        <td className="num">{fmt(s.out)}{s.outToday ? <small className="dim"> −{s.outToday}</small> : null}</td>
                        <td className={cx('num', 'bal', bal < 0 && 'neg')}>{fmt(bal)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <h3 className="lane-sub">{t.wajbaReceive}</h3>
          <MoveForm b={b} date={date} kind="in" />
          <div className="lines">{recv.map((x, i) => <MoveRow key={x.id} b={b} x={x} i={i} />)}</div>
        </div>
      </section>
    </div>
  );
}

export function WajbaSide({ b, date }: { b: BoardState; date: string }) {
  const { t, lang } = useT();
  const st = stock(b, date);
  const items = b.masters.wajba;
  const max = Math.max(1, ...items.map((w) => { const s = st.get(w.id)!; return s.in; }));
  const given = b.wajba.filter((x) => x.date === date && x.kind === 'out');
  const groups = new Map<string, number>();
  for (const g of given) { const k = g.group || g.tour || '—'; groups.set(k, (groups.get(k) ?? 0) + g.qty); }
  return (
    <div className="summary">
      <div className="sum-progress">
        <b className="sum-big">{given.reduce((s, x) => s + x.qty, 0)}</b>
        <div><h2>{t.wajbaGiven}</h2><p>{groups.size} {t.group.toLowerCase()}</p></div>
      </div>
      {b.sync.wajbaUrl && (
        <a className="btn btn-primary wajba-sheet" href={b.sync.wajbaUrl} target="_blank" rel="noreferrer"><Icon name="sheet" size={16} /> {t.wajbaSheet}</a>
      )}
      <div className="sum-sec">
        <h3>{t.balance}</h3>
        {!items.length && <p className="dim small">{t.noWajbaItems}</p>}
        {items.map((w, i) => {
          const s = st.get(w.id)!;
          const bal = s.in - s.out;
          return (
            <div key={w.id} className="bar-row" style={{ ['--i' as string]: i, ['--w' as string]: Math.max(0, bal) / max }}>
              <span>{nameOf(w, lang)}</span><i aria-hidden="true"><em /></i><b className={cx(bal < 0 && 'warn')}>{fmt(bal)}</b>
            </div>
          );
        })}
      </div>
      {groups.size > 0 && (
        <div className="sum-sec">
          <h3>{t.group}</h3>
          {[...groups].map(([g, n]) => <div key={g} className="sum-row static"><b>{n}</b><span>{g}</span><i /></div>)}
        </div>
      )}
    </div>
  );
}
