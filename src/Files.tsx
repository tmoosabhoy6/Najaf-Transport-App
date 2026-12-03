import { useMemo, useRef, useState } from 'react';
import type { BoardState, FileMeta, Maintenance } from '../shared/types.ts';
import { api } from './api.ts';
import { useRun } from './ctx.ts';
import { useT } from './i18n.ts';
import { Icon } from './icons.tsx';
import { Band } from './Panels.tsx';
import { cx, dayMonth, fmt, weekday } from './util.ts';

const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const ext = (name: string) => (name.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? '').toUpperCase();

/** Car maintenance typed by the desk, and the files that go with it (maintenance papers, Excel lists, anything else). */
export function FilesView({ board, flash }: { board: BoardState; flash: (s: string, bad?: boolean) => void }) {
  const { t, lang } = useT();
  const run = useRun();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [cat, setCat] = useState<FileMeta['category']>('maintenance');
  const [car, setCar] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'all' | FileMeta['category']>('all');
  const input = useRef<HTMLInputElement>(null);
  const maint = [...board.maintenance].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const files = board.files.filter((f) => filter === 'all' || f.category === filter);
  const cars = useMemo(() => [...new Set([...board.maintenance.map((m) => m.car), ...board.masters.drivers.map((d) => d.car).filter(Boolean) as string[]])].sort(), [board]);
  const costAll = board.maintenance.reduce((s, m) => s + (m.cost ?? 0), 0);
  const due = board.maintenance.filter((m) => m.next && m.next <= board.today).length;

  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    for (const f of Array.from(list)) {
      if (f.size > 25 * 1024 * 1024) { flash(`${f.name}: ${t.fileBig}`, true); continue; }
      await run(api.upload(f, cat, car.trim() || undefined), `${t.saved} · ${f.name}`);
    }
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  return (
    <div className="accounts files-view">
      <header className="hero acc-hero">
        <div className="hero-top">
          <div className="hero-date">
            <h1>{t.filesTitle}</h1>
            <span className="hero-rel">{board.files.length} {t.files.toLowerCase()}</span>
          </div>
          <dl className="hero-stats">
            <div><dt>{t.maint}</dt><dd>{board.maintenance.length}</dd></div>
            <div className={cx(due > 0 && 'hot')}><dt>{t.nextDue}</dt><dd>{due}</dd></div>
            <div className="iqd"><dt>{t.cost} · IQD</dt><dd>{fmt(costAll)}</dd></div>
          </dl>
          <div className="acc-tools">
            <button type="button" className="btn btn-light" onClick={() => input.current?.click()} disabled={busy}><Icon name="upload" size={17} /> {busy ? t.uploading : t.upload}</button>
          </div>
        </div>
        <Band dark height={18} drift className="hero-band" />
      </header>
      <div className="work acc-work">
        <div className="board-wrap">
          <div className="lanes lanes-2">
            <section className="lane tone-sub" style={{ ['--lane' as string]: 0 }}>
              <header className="lane-head">
                <span className="lane-mark"><Icon name="wrench" size={18} /></span>
                <h2>{t.maint}</h2>
                <span className="lane-meta"><b>{maint.length}</b> · {fmt(costAll)} IQD</span>
              </header>
              <div className="lane-body">
                {adding ? <MaintEditor cars={cars} today={board.today} onDone={() => setAdding(false)} />
                  : <button type="button" className="btn btn-add" onClick={() => { setAdding(true); setEditing(null); }}><Icon name="plus" size={16} /> {t.addMaint}</button>}
                {!maint.length && !adding && <p className="lane-empty">{t.noMaint}</p>}
                <div className="lines">
                  {maint.map((m, i) => editing === m.id
                    ? <MaintEditor key={m.id} cars={cars} today={board.today} initial={m} onDone={() => setEditing(null)} />
                    : (
                      <div key={m.id} className="line maint-line" style={{ ['--i' as string]: Math.min(i, 12) }}>
                        <span className="line-veh"><Icon name="wrench" size={16} /> <b>{m.car}</b></span>
                        <span className="line-drv">{weekday(m.date, lang)} {dayMonth(m.date, lang)}</span>
                        <span className="line-prog">{m.work}</span>
                        {m.km ? <span className="line-prog">{fmt(m.km)} km</span> : null}
                        {m.next && <span className={cx('line-prog', m.next <= board.today && 'warn')}>{t.nextDue} {dayMonth(m.next, lang)}</span>}
                        <span className="line-money">{m.cost ? fmt(m.cost) : ''}</span>
                        {m.note && <span className="line-note">{m.note}</span>}
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEditing(m.id); setAdding(false); }}>{t.edit}</button>
                      </div>
                    ))}
                </div>
              </div>
            </section>
            <section className="lane tone-pri" style={{ ['--lane' as string]: 1 }}>
              <header className="lane-head">
                <span className="lane-mark"><Icon name="file" size={18} /></span>
                <h2>{t.files}</h2>
                <span className="lane-meta"><b>{board.files.length}</b></span>
              </header>
              <div className="lane-body">
                <div
                  className={cx('dropzone', busy && 'busy')}
                  onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('over'); }}
                  onDragLeave={(e) => e.currentTarget.classList.remove('over')}
                  onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('over'); void upload(e.dataTransfer.files); }}>
                  <div className="f-row">
                    <label className="field">
                      <span>{t.category}</span>
                      <select value={cat} onChange={(e) => setCat(e.target.value as FileMeta['category'])}>
                        {(['maintenance', 'list', 'other'] as const).map((c) => <option key={c} value={c}>{t.cats[c]}</option>)}
                      </select>
                    </label>
                    <label className="field">
                      <span>{t.car}</span>
                      <input value={car} onChange={(e) => setCar(e.target.value)} list="cars" />
                    </label>
                  </div>
                  <button type="button" className="btn btn-primary" onClick={() => input.current?.click()} disabled={busy}><Icon name="upload" size={16} /> {busy ? t.uploading : t.upload}</button>
                  <small className="dim">{t.fileBig}</small>
                  <input ref={input} type="file" multiple hidden onChange={(e) => void upload(e.target.files)} />
                </div>
                <div className="seg file-filter">
                  {(['all', 'maintenance', 'list', 'other'] as const).map((c) => (
                    <button key={c} type="button" className={cx(filter === c && 'on')} onClick={() => setFilter(c)}>{c === 'all' ? t.everyone : t.cats[c]}</button>
                  ))}
                </div>
                {!files.length && <p className="lane-empty">{t.noFiles}</p>}
                <div className="lines">
                  {files.map((f, i) => (
                    <div key={f.id} className="line file-line" style={{ ['--i' as string]: Math.min(i, 12) }}>
                      <span className="file-ext">{ext(f.name) || <Icon name="file" size={16} />}</span>
                      <span className="file-name"><b>{f.name}</b><small>{t.cats[f.category]}{f.car ? ` · ${f.car}` : ''} · {size(f.size)} · {dayMonth(new Date(f.at + 3 * 3600_000).toISOString().slice(0, 10), lang)}{f.by ? ` · ${f.by}` : ''}</small></span>
                      <a className="btn btn-sm push" href={`/api/files/${f.id}`} download={f.name}><Icon name="download" size={15} /> {t.download}</a>
                      <button type="button" className="btn btn-ghost btn-sm btn-danger icon-btn" onClick={() => { if (confirm(t.confirmDelete)) void run(api.fileDelete(f.id)); }} aria-label={t.remove}><Icon name="trash" size={14} /></button>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
          <datalist id="cars">{cars.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
      </div>
    </div>
  );
}

function MaintEditor({ cars, today, initial, onDone }: { cars: string[]; today: string; initial?: Maintenance; onDone: () => void }) {
  const { t } = useT();
  const run = useRun();
  const [date, setDate] = useState(initial?.date ?? today);
  const [car, setCar] = useState(initial?.car ?? '');
  const [work, setWork] = useState(initial?.work ?? '');
  const [cost, setCost] = useState(initial?.cost ? String(initial.cost) : '');
  const [km, setKm] = useState(initial?.km ? String(initial.km) : '');
  const [next, setNext] = useState(initial?.next ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const ok = await run(api.maint({ id: initial?.id, date, car: car.trim(), work: work.trim(), cost: Number(cost) || null, km: Number(km) || null, next: next || undefined, note: note.trim() || undefined }));
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="f-row">
        <label className="field"><span>{t.time}</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
        <label className="field f-name"><span>{t.car}</span><input value={car} onChange={(e) => setCar(e.target.value)} list="cars" required /></label>
      </div>
      <label className="field"><span>{t.work}</span><input value={work} onChange={(e) => setWork(e.target.value)} maxLength={300} required /></label>
      <div className="f-row">
        <label className="field"><span>{t.cost} · IQD</span><input inputMode="numeric" value={cost ? fmt(Number(cost)) : ''} onChange={(e) => setCost(e.target.value.replace(/\D/g, ''))} /></label>
        <label className="field"><span>{t.km}</span><input inputMode="numeric" value={km ? fmt(Number(km)) : ''} onChange={(e) => setKm(e.target.value.replace(/\D/g, ''))} /></label>
        <label className="field"><span>{t.nextDue}</span><input type="date" value={next} onChange={(e) => setNext(e.target.value)} /></label>
      </div>
      <label className="field f-note"><span>{t.note}</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>
      <div className="editor-foot">
        <span />
        <span className="editor-btns">
          {initial && <button type="button" className="btn btn-danger btn-ghost" disabled={busy} onClick={async () => { if (!confirm(t.confirmDelete)) return; setBusy(true); const ok = await run(api.maintDelete(initial.id)); setBusy(false); if (ok) onDone(); }}><Icon name="trash" size={16} /> {t.remove}</button>}
          <button type="button" className="btn btn-ghost" onClick={onDone} disabled={busy}>{t.cancel}</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !car.trim() || !work.trim()}>{busy ? t.saving : t.save}</button>
        </span>
      </div>
    </form>
  );
}
