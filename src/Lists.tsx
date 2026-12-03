import { useEffect, useMemo, useState } from 'react';
import { MASTER_NAMES, newId, waNumber } from '../shared/catalog.ts';
import type { BoardState, MasterName } from '../shared/types.ts';
import { api } from './api.ts';
import { useRun } from './ctx.ts';
import { nameOf, useT } from './i18n.ts';
import { Icon, type IconName } from './icons.tsx';
import { Band } from './Panels.tsx';
import { cx, fmt } from './util.ts';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Col { key: string; kind?: 'num' | 'money' | 'phone' | 'code'; width?: number }

const COLS: Record<MasterName, Col[]> = {
  vehicles: [{ key: 'name', width: 150 }, { key: 'ar', width: 130 }, { key: 'size', width: 130 }, { key: 'seats', kind: 'num', width: 80 }, { key: 'cost', kind: 'money', width: 120 }, { key: 'nida', kind: 'money', width: 110 }],
  drivers: [{ key: 'name', width: 160 }, { key: 'ar', width: 140 }, { key: 'phone', kind: 'phone', width: 150 }, { key: 'car', width: 150 }, { key: 'note', width: 200 }],
  routes: [{ key: 'code', kind: 'code', width: 110 }, { key: 'name', width: 200 }, { key: 'ar', width: 160 }],
  hotels: [{ key: 'name', width: 180 }, { key: 'ar', width: 150 }, { key: 'area', width: 130 }, { key: 'phone', kind: 'phone', width: 140 }, { key: 'map', width: 180 }, { key: 'note', width: 180 }],
  contacts: [{ key: 'name', width: 180 }, { key: 'role', width: 160 }, { key: 'phone', kind: 'phone', width: 160 }],
  wajba: [{ key: 'name', width: 200 }, { key: 'ar', width: 180 }, { key: 'unit', width: 120 }],
};
const ICONS: Record<MasterName, IconName> = { vehicles: 'bus', drivers: 'people', routes: 'swap', hotels: 'hotel', contacts: 'whatsapp', wajba: 'meal' };

const numOrNull = (v: string) => { const n = Number(String(v).replace(/[^\d]/g, '')); return n > 0 ? n : null; };

export function ListsView({ board, flash }: { board: BoardState; flash: (s: string, bad?: boolean) => void }) {
  const { t } = useT();
  const [list, setList] = useState<MasterName>('vehicles');
  const [dirty, setDirty] = useState(false);
  const pick = (l: MasterName) => { if (dirty && !confirm(`${t.unsaved}?`)) return; setDirty(false); setList(l); };
  return (
    <div className="accounts lists-view">
      <header className="hero acc-hero">
        <div className="hero-top">
          <div className="hero-date">
            <h1>{t.listsTitle}</h1>
            <span className="hero-rel">{t.lists[list]}</span>
          </div>
          <dl className="hero-stats">
            {MASTER_NAMES.slice(0, 4).map((l) => <div key={l}><dt>{t.lists[l]}</dt><dd>{board.masters[l].length}</dd></div>)}
          </dl>
        </div>
        <div className="list-tabs" role="tablist">
          {MASTER_NAMES.map((l) => (
            <button key={l} type="button" role="tab" aria-selected={list === l} className={cx('list-tab', list === l && 'on')} onClick={() => pick(l)}>
              <Icon name={ICONS[l]} size={16} /> {t.lists[l]} <i>{board.masters[l].length}</i>
            </button>
          ))}
        </div>
        <Band dark height={18} drift className="hero-band" />
      </header>
      <div className="work acc-work">
        <div className="board-wrap acc-main">
          <ListEditor key={list} list={list} board={board} flash={flash} onDirty={setDirty} />
        </div>
        <aside className="inspector acc-side">
          <div className="insp-panel">
            <div className="summary">
              <div className="sum-sec">
                <h3><Icon name="list" size={15} /> {t.listsTitle}</h3>
                {MASTER_NAMES.map((l) => (
                  <button key={l} type="button" className={cx('sum-row', list === l && 'on-row')} onClick={() => pick(l)}>
                    <b>{board.masters[l].length}</b><span>{t.lists[l]}</span><Icon name="right" size={15} className="flip" />
                  </button>
                ))}
              </div>
              <p className="help">{t.listsHelp}</p>
              <p className="help">{t.listHelp[list]}</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function ListEditor({ list, board, flash, onDirty }: { list: MasterName; board: BoardState; flash: (s: string, bad?: boolean) => void; onDirty: (d: boolean) => void }) {
  const { t, lang } = useT();
  const run = useRun();
  const original = board.masters[list] as Row[];
  const [rows, setRows] = useState<Row[]>(() => structuredClone(original));
  const [paste, setPaste] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const vehicles = board.masters.vehicles;
  const cols = COLS[list];
  const dirty = JSON.stringify(rows) !== JSON.stringify(original);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const priceCols = list === 'routes' ? vehicles : [];

  const blank = (): Row => ({ id: newId(list.slice(0, 1).toUpperCase()), ...(list === 'vehicles' ? { seats: 0 } : {}), ...(list === 'routes' ? { prices: {} } : {}) });
  const set = (i: number, k: string, v: string) => setRows((rs) => rs.map((r, n) => {
    if (n !== i) return r;
    const c = cols.find((x) => x.key === k);
    if (c?.kind === 'num' || c?.kind === 'money') return { ...r, [k]: numOrNull(v) ?? (k === 'seats' ? 0 : null) };
    return { ...r, [k]: c?.kind === 'code' ? v.toUpperCase() : v };
  }));
  const setPrice = (i: number, vid: string, v: string) => setRows((rs) => rs.map((r, n) => {
    if (n !== i) return r;
    const prices = { ...(r.prices ?? {}) };
    const x = numOrNull(v);
    if (x) prices[vid] = x; else delete prices[vid];
    return { ...r, prices };
  }));
  const addPasted = () => {
    const add: Row[] = [];
    for (const line of (paste ?? '').split(/\r?\n/)) {
      const c = line.split('\t').map((x) => x.trim());
      if (!c.some(Boolean)) continue;
      const r = blank();
      cols.forEach((col, k) => {
        const v = c[k] ?? '';
        if (col.kind === 'num' || col.kind === 'money') r[col.key] = numOrNull(v) ?? (col.key === 'seats' ? 0 : null);
        else r[col.key] = col.kind === 'code' ? v.toUpperCase() : v;
      });
      priceCols.forEach((v, k) => { const x = numOrNull(c[cols.length + k] ?? ''); if (x) r.prices[v.id] = x; });
      add.push(r);
    }
    setRows((rs) => [...rs, ...add]);
    setPaste(null);
  };
  const save = async () => {
    setBusy(true);
    const ok = await run(api.masters(list, rows));
    setBusy(false);
    if (!ok) flash(t.errorSave, true);
  };

  const headers = useMemo(() => [...cols.map((c) => t.col[c.key]), ...priceCols.map((v) => `${nameOf(v, lang)} · IQD`)], [cols, priceCols, t, lang]);

  return (
    <div className="list-editor">
      <div className="table-scroll">
        <table className="grid-table">
          <thead>
            <tr>
              <th className="idx">#</th>
              {headers.map((h, i) => <th key={i} style={{ minWidth: cols[i]?.width ?? 110 }}>{h}</th>)}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} style={{ ['--i' as string]: Math.min(i, 20) }}>
                <td className="idx">{i + 1}</td>
                {cols.map((c) => (
                  <td key={c.key}>
                    <input value={c.kind === 'money' ? (r[c.key] ? fmt(r[c.key]) : '') : r[c.key] ?? ''} onChange={(e) => set(i, c.key, e.target.value)}
                      inputMode={c.kind === 'num' || c.kind === 'money' ? 'numeric' : c.kind === 'phone' ? 'tel' : undefined}
                      dir={c.kind ? 'ltr' : c.key === 'ar' ? 'rtl' : undefined}
                      className={cx(c.kind === 'num' || c.kind === 'money' ? 'n' : '')} aria-label={t.col[c.key]} />
                    {c.kind === 'phone' && r[c.key] && waNumber(r[c.key]) && (
                      <a className="cell-wa" href={`https://wa.me/${waNumber(r[c.key])}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><Icon name="whatsapp" size={14} /></a>
                    )}
                  </td>
                ))}
                {priceCols.map((v) => (
                  <td key={v.id}><input className="n" inputMode="numeric" value={r.prices?.[v.id] ? fmt(r.prices[v.id]) : ''} placeholder={v.cost ? fmt(v.cost) : ''} onChange={(e) => setPrice(i, v.id, e.target.value)} aria-label={`${r.code} ${v.name}`} /></td>
                ))}
                <td><button type="button" className="btn btn-ghost btn-sm icon-btn btn-danger" onClick={() => setRows((rs) => rs.filter((_, n) => n !== i))} aria-label={t.remove}><Icon name="trash" size={14} /></button></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={headers.length + 2} className="grid-empty">{t.emptyList}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="grid-tools">
        <button type="button" className="btn" onClick={() => setRows((rs) => [...rs, blank()])}><Icon name="plus" size={16} /> {t.addRow}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setPaste(paste == null ? '' : null)}><Icon name="paste" size={16} /> {t.pasteExcel}</button>
        <span className="grid-sum">{dirty && <em className="warn">{t.unsaved}</em>}</span>
        {dirty && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setRows(structuredClone(original))}>{t.cancel}</button>}
        <button type="button" className="btn btn-primary" disabled={busy || !dirty} onClick={() => void save()}>{busy ? t.saving : t.save}</button>
      </div>
      {list === 'routes' && !vehicles.length && <p className="notice warn"><Icon name="alert" /> {t.needVehicles}</p>}
      {paste != null && (
        <div className="paste-box">
          <small>{t.pasteHelp}<br /><b>{headers.join(' · ')}</b></small>
          <textarea rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} autoFocus />
          <button type="button" className="btn btn-sm btn-primary" disabled={!paste.trim()} onClick={addPasted}>{t.pasteAdd}</button>
        </div>
      )}
    </div>
  );
}
