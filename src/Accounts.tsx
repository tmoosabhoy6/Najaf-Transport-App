import { useCallback, useEffect, useMemo, useState } from 'react';
import { accountsCsv, sheetDate } from '../shared/accounts.ts';
import { addDays } from '../shared/barnamaj.ts';
import type { AccountRow, BoardState } from '../shared/types.ts';
import { api, type RangeData } from './api.ts';
import logo from './assets/logo.png';
import { useT } from './i18n.ts';
import { Icon } from './icons.tsx';
import { useCount } from './motion.ts';
import { Band } from './Panels.tsx';
import { cx, dayMonth, fmt, weekday } from './util.ts';

export function Accounts({ board, flash }: { board: BoardState; flash: (s: string, bad?: boolean) => void }) {
  const { t, lang } = useT();
  const [from, setFrom] = useState(() => addDays(board.today, -6));
  const [to, setTo] = useState(board.today);
  const [data, setData] = useState<RangeData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!from || !to || from > to) return;
    setLoading(true);
    try { setData(await api.range(from, to)); setErr(null); } catch (e) { setErr((e as Error).message); }
    setLoading(false);
  }, [from, to]);
  useEffect(() => { void load(); }, [load, board.allocations]);

  const setVoucher = async (ids: string[], v: string) => {
    try { setData(await api.voucher(ids, v, from, to)); flash(t.saved); }
    catch (e) { flash(t.errorSave + (e as Error).message, true); }
  };

  const rows = data?.rows ?? [];
  const byDay = useMemo(() => {
    const m = new Map<string, AccountRow[]>();
    for (const r of rows) (m.get(r.date) ?? m.set(r.date, []).get(r.date)!).push(r);
    return m;
  }, [rows]);
  const total = rows.reduce((s, r) => s + r.iqd, 0);
  const missing = rows.filter((r) => r.missingPrice).length;

  const nTotal = useCount(total, 900), nRows = useCount(rows.length);
  const vouchered = rows.filter((r) => r.voucher).length;
  const days = [...byDay].map(([d, list]) => ({ d, sum: list.reduce((s, r) => s + r.iqd, 0), n: list.length }));
  const maxDay = Math.max(1, ...days.map((x) => x.sum));
  const byVehicle = useMemo(() => {
    const m = new Map<string, { qty: number; iqd: number }>();
    for (const r of rows) { if (r.nida) continue; const x = m.get(r.vehicle) ?? { qty: 0, iqd: 0 }; x.qty += r.qty; x.iqd += r.iqd; m.set(r.vehicle, x); }
    return [...m].sort((x, y) => y[1].iqd - x[1].iqd);
  }, [rows]);
  const nida = rows.filter((r) => r.nida).reduce((s, r) => s + r.iqd, 0);

  return (
    <div className="accounts">
      <header className="hero acc-hero no-print">
        <div className="hero-top">
          <div className="hero-date">
            <h1>{t.accountsTitle}</h1>
            <span className="hero-rel">{sheetDate(from)} — {sheetDate(to)}</span>
          </div>
          <dl className="hero-stats">
            <div><dt>{t.rows}</dt><dd>{nRows}</dd></div>
            <div><dt>{t.voucherPh}</dt><dd>{vouchered}/{rows.length}</dd></div>
            <div className="iqd"><dt>{t.grandTotal}</dt><dd>{fmt(nTotal)}</dd></div>
          </dl>
          <div className="acc-tools">
            <label className="field"><span>{t.from}</span><input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="field"><span>{t.to}</span><input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
            <button type="button" className="btn btn-light" onClick={() => downloadCsv(rows, from, to)} disabled={!rows.length}><Icon name="download" size={17} /> {t.excel}</button>
            <button type="button" className="btn btn-light" onClick={() => window.print()} disabled={!rows.length}><Icon name="print" size={17} /> {t.print}</button>
          </div>
        </div>
        <Band dark height={18} drift className="hero-band" />
      </header>

      <div className="work acc-work">
        <div className="board-wrap acc-main">
          {err && <div className="notice bad no-print"><Icon name="alert" /> {err}</div>}
          {missing > 0 && <div className="notice warn no-print"><Icon name="alert" /> {t.missingPrices(missing)}</div>}
          <div className="print-area">
            <div className="print-head print-only">
              <img src={logo} alt="" />
              <div>
                <b>Najaf Transport · نقل النجف</b>
                <span>{sheetDate(from)} — {sheetDate(to)}</span>
              </div>
            </div>
            <Band className="band-thin print-only" height={14} />

            {loading && !data ? <div className="skeleton"><div className="sk sk-row" /><div className="sk sk-row" /><div className="sk sk-row" /></div> : !rows.length ? (
              <div className="acc-empty">
                <img src={logo} alt="" />
                <div><h2>{t.noRows}</h2><p>{t.accountsHelp}</p></div>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="ledger" dir="ltr">
                  <thead>
                    <tr>
                      <th>DATE</th><th>GROUP</th><th>TOUR ID</th><th>ROUTE</th><th>VEHICLE</th><th>PAX</th><th>QTY</th>
                      <th>PRICE</th><th>AMOUNT</th><th>NIDA</th><th>VOUCHER NO.</th><th>IQD</th><th>USD</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...byDay].map(([d, list]) => (
                      <DayRows key={d} date={d} rows={list} onVoucher={setVoucher} dayLabel={`${weekday(d, lang, 'long')} ${dayMonth(d, lang, 'long')}`} />
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={11} className="r">{t.grandTotal} · {rows.length} {t.rows}</td>
                      <td className="num total">{fmt(total)}</td><td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
        <aside className="inspector acc-side no-print">
          <div className="insp-panel">
            <div className="summary">
              <div className="sum-sec">
                <h3>{t.dayTotal}</h3>
                {days.length === 0 && <p className="dim small">{t.noRows}</p>}
                {days.map((x, i) => (
                  <div key={x.d} className="bar-row" style={{ ['--i' as string]: i, ['--w' as string]: x.sum / maxDay }}>
                    <span>{weekday(x.d, lang)} {dayMonth(x.d, lang)}</span>
                    <i aria-hidden="true"><em /></i>
                    <b>{fmt(x.sum)}</b>
                  </div>
                ))}
              </div>
              {byVehicle.length > 0 && (
                <div className="sum-sec">
                  <h3>{t.vehicle}</h3>
                  {byVehicle.map(([v, x]) => <div key={v} className="sum-row static"><b>{v}</b><span>× {x.qty}</span><i className="money-i">{fmt(x.iqd)}</i></div>)}
                  {nida > 0 && <div className="sum-row static"><b>NIDA</b><span /><i className="money-i">{fmt(nida)}</i></div>}
                </div>
              )}
              <p className="help">{t.accountsHelp}</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function downloadCsv(rows: AccountRow[], from: string, to: string) {
  const url = URL.createObjectURL(new Blob([accountsCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `Najaf-Transport-Accounts-${from}-${to}.csv` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function DayRows({ date, rows, onVoucher, dayLabel }: { date: string; rows: AccountRow[]; onVoucher: (ids: string[], v: string) => void; dayLabel: string }) {
  const { t } = useT();
  const [all, setAll] = useState('');
  const sub = rows.reduce((s, r) => s + r.iqd, 0);
  return (
    <>
      <tr className="day-row no-print">
        <td colSpan={13}>
          <span className="day-label">{dayLabel}</span>
          <form className="day-voucher" onSubmit={(e) => { e.preventDefault(); if (all.trim()) { onVoucher(rows.map((r) => r.id), all.trim()); setAll(''); } }}>
            <input value={all} onChange={(e) => setAll(e.target.value)} placeholder={t.voucherAll} aria-label={t.voucherAll} />
            <button type="submit" className="btn btn-sm" disabled={!all.trim()}>{t.apply}</button>
          </form>
          <span className="day-sub">{fmt(sub)} IQD</span>
        </td>
      </tr>
      {rows.map((r) => (
        <tr key={r.id} className={cx(r.nida && 'nida-row', r.missingPrice && 'missing')}>
          <td className="nowrap">{sheetDate(date)}</td>
          <td className="grp">{r.group}</td>
          <td className="ids">{r.tourIds}</td>
          <td className="c">{r.route}</td>
          <td className="c">{r.vehicle}</td>
          <td className="num">{r.pax ?? ''}</td>
          <td className="num">{r.qty}</td>
          <td className="num">{r.price != null ? fmt(r.price) : r.nida ? '' : <em className="warn">{t.priceMissing}</em>}</td>
          <td className="num">{fmt(r.amount)}</td>
          <td className="c">{r.nidaText}</td>
          <td className="c voucher"><Voucher row={r} onSave={onVoucher} /></td>
          <td className="num strong">{fmt(r.iqd)}</td>
          <td />
        </tr>
      ))}
    </>
  );
}

function Voucher({ row, onSave }: { row: AccountRow; onSave: (ids: string[], v: string) => void }) {
  const { t } = useT();
  const [v, setV] = useState(row.voucher);
  useEffect(() => setV(row.voucher), [row.voucher]);
  const commit = () => { if (v.trim() !== row.voucher) onSave([row.id], v.trim()); };
  return (
    <>
      <input className="no-print" value={v} placeholder={t.voucherPh} aria-label={t.voucherPh}
        onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      <span className="print-only">{row.voucher}</span>
    </>
  );
}
