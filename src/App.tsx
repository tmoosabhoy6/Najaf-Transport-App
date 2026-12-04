import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, ampm } from '../shared/barnamaj.ts';
import type { Audience } from '../shared/messages.ts';
import type { Allocation, BoardState, Job } from '../shared/types.ts';
import { Accounts } from './Accounts.tsx';
import { api, AuthError, whenSignedOut } from './api.ts';
import logoWhite from './assets/logo-white.png';
import { BoardView, dayJobs, dayTotal, Inspector, isOpen, type Tab } from './Board.tsx';
import { RunCtx } from './ctx.ts';
import { FilesView } from './Files.tsx';
import { LangCtx, STRINGS, useT, type Lang, type T } from './i18n.ts';
import { Icon, type IconName } from './icons.tsx';
import { TONE, type Actions } from './Job.tsx';
import { ListsView } from './Lists.tsx';
import { Login } from './Login.tsx';
import { transition, useCount, useIndicator, usePrevious } from './motion.ts';
import { Band, SettingsPanel, WhatsAppPanel } from './Panels.tsx';
import { SearchView } from './Search.tsx';
import { cx, dayMonth, fmt, relDay, weekday } from './util.ts';

const TABS: { id: Tab; icon: IconName }[] = [
  { id: 'today', icon: 'day' }, { id: 'airport', icon: 'land' }, { id: 'atraf', icon: 'dome' },
  { id: 'subvenue', icon: 'swap' }, { id: 'private', icon: 'car' }, { id: 'wajba', icon: 'meal' },
  { id: 'files', icon: 'wrench' }, { id: 'lists', icon: 'list' }, { id: 'accounts', icon: 'receipt' }, { id: 'search', icon: 'search' },
];
/** Sections with their own frame (no day header). */
const FRAMED: Tab[] = ['accounts', 'lists', 'files', 'search'];

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

function readHash(): { tab: Tab; date?: string } {
  const [tab, date] = location.hash.replace(/^#\/?/, '').split('/');
  return { tab: (TABS.some((t) => t.id === tab) ? tab : 'today') as Tab, date: /^\d{4}-\d\d-\d\d$/.test(date ?? '') ? date : undefined };
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (store.get('lang') === 'ar' ? 'ar' : 'en'));
  const t = STRINGS[lang];
  const [who, setWho] = useState<{ user: string; name: string } | null | undefined>(undefined);
  const [board, setBoard] = useState<BoardState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTabRaw] = useState<Tab>(() => readHash().tab);
  const [date, setDateRaw] = useState<string | undefined>(() => readHash().date);
  const [sel, setSel] = useState<string | null>(null);
  const [panel, setPanel] = useState<'wa' | 'settings' | null>(null);
  const [waStart, setWaStart] = useState<{ audience: Audience; job?: string } | undefined>(undefined);
  const [toast, setToast] = useState<{ text: string; bad?: boolean; n: number } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [query, setQuery] = useState('');

  const setTab = (x: Tab) => transition(() => { setTabRaw(x); setSel(null); });
  const setDate = (d: string | undefined) => { setDateRaw(d); setSel(null); };
  /** A search result: its own section, on its day, selected. */
  const openJob = (j: Job) => transition(() => {
    setTabRaw(j.section);
    setDateRaw(j.date === board?.today ? undefined : j.date);
    setSel(j.key);
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    store.set('lang', lang);
  }, [lang]);

  // the lock: nothing loads until NKERP has accepted a login
  useEffect(() => {
    whenSignedOut(() => { setWho(null); setBoard(null); });
    api.session().then(setWho, () => setWho(null));
  }, []);

  const load = useCallback(async () => {
    try { setBoard(await api.board()); setError(null); } catch (e) { if (!(e instanceof AuthError)) setError((e as Error).message); }
  }, []);
  useEffect(() => {
    if (!who) return;
    void load();
    const h = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 20_000);
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(h); window.removeEventListener('focus', onFocus); };
  }, [load, who]);

  const day = date ?? board?.today;
  useEffect(() => {
    const h = `#/${tab}${date ? `/${date}` : ''}`;
    if (location.hash !== h) history.replaceState(null, '', h);
  }, [tab, date]);
  useEffect(() => {
    const on = () => { const r = readHash(); setTabRaw(r.tab); setDateRaw(r.date); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sel && !panel) setSel(null);
      // "/" or Ctrl/⌘ K opens the search from anywhere (the search box takes it from there)
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
      if (tab !== 'search' && !panel && ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)))) { e.preventDefault(); setTab('search'); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [sel, panel, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const flash = useCallback((text: string, bad = false) => setToast({ text, bad, n: Date.now() }), []);
  useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(null), toast.bad ? 6000 : 2200); return () => clearTimeout(h); }, [toast]);

  const run = useCallback(async (p: Promise<BoardState>, ok = STRINGS[lang].saved) => {
    try { setBoard(await p); flash(ok); return true; }
    catch (e) { if (!(e instanceof AuthError)) flash(STRINGS[lang].errorSave + (e as Error).message, true); return false; }
  }, [lang, flash]);

  const openWa = useCallback((audience: Audience, job?: string) => { setWaStart({ audience, job }); setPanel('wa'); }, []);
  const actions: Actions = useMemo(() => ({
    save: (a: Partial<Allocation>) => run(api.save(a)),
    remove: (id: string) => run(api.remove(id)),
    setTime: (key: string, time: string | null) => run(api.time(key, time)),
    setHotel: (codes: string[], hotel: string | null) => run(api.hotel(codes, hotel)),
    saveAtraf: (a) => run(api.atraf(a)),
    deleteAtraf: (key: string) => run(api.atrafDelete(key)),
    message: (job: string) => openWa('zair', job),
    openLists: () => setTab('lists'),
  }), [run, openWa]); // eslint-disable-line react-hooks/exhaustive-deps

  const syncNow = async () => { setSyncing(true); await run(api.sync(), t.synced); setSyncing(false); };
  const signOut = async () => { await api.logout().catch(() => undefined); setWho(null); setBoard(null); };
  const framed = FRAMED.includes(tab);

  if (who === undefined) return <LangCtx.Provider value={{ lang, t }}><div className="login" aria-busy="true" /></LangCtx.Provider>;
  if (who === null) return <LangCtx.Provider value={{ lang, t }}><Login onIn={setWho} lang={lang} setLang={setLang} /></LangCtx.Provider>;

  return (
    <LangCtx.Provider value={{ lang, t }}>
    <RunCtx.Provider value={run}>
      <div className={cx('app', framed && 'is-acc', sel && 'has-sel')}>
        <Rail tab={tab} setTab={setTab} board={board} syncing={syncing} onSync={syncNow} error={error}
          lang={lang} setLang={setLang} onSettings={() => setPanel('settings')} who={who} onSignOut={signOut} />

        <div className="stage">
          {!board && !error && <Skeleton />}
          {error && !board && <div className="notice bad"><Icon name="alert" /> {t.offline} <small>{error}</small></div>}

          {board && day && !framed && (
            <>
              <Hero board={board} date={day} onPick={(d) => setDate(d === board.today ? undefined : d)} onOrder={() => openWa('order')} sel={sel} onSelect={setSel} />
              <div className="work">
                <div className="board-wrap" key={`${tab}`}>
                  <BoardView tab={tab} b={board} date={day} sel={sel} onSelect={setSel} />
                </div>
                <aside className={cx('inspector', sel && 'open')} aria-label={t.dayView}>
                  <div className="insp-scrim" onClick={() => setSel(null)} aria-hidden="true" />
                  <div className="insp-panel">
                    <Inspector tab={tab} b={board} date={day} sel={sel} onSelect={setSel} actions={actions} flash={flash} />
                  </div>
                </aside>
              </div>
            </>
          )}
          {board && tab === 'accounts' && <Accounts board={board} flash={flash} />}
          {board && tab === 'lists' && <ListsView board={board} flash={flash} />}
          {board && tab === 'files' && <FilesView board={board} flash={flash} />}
          {board && tab === 'search' && <SearchView board={board} query={query} setQuery={setQuery} onOpen={openJob} />}
        </div>

        {board && day && panel === 'wa' && <WhatsAppPanel board={board} date={day} onClose={() => setPanel(null)} flash={flash} start={waStart} />}
        {board && panel === 'settings' && <SettingsPanel board={board} onClose={() => setPanel(null)} save={(s) => run(api.settings(s))} />}

        <div className="toast-zone" aria-live="polite">
          {toast && <div key={toast.n} className={cx('toast', toast.bad && 'bad')}><Icon name={toast.bad ? 'alert' : 'check'} size={16} /> {toast.text}</div>}
        </div>
      </div>
    </RunCtx.Provider>
    </LangCtx.Provider>
  );
}

/* ---------------- the green rail ---------------- */

function ago(ms: number, t: T) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 45) return t.justNow;
  const m = Math.round(s / 60);
  return m < 60 ? t.ago(m, t.min) : t.ago(Math.round(m / 60), t.h);
}

function Rail({ tab, setTab, board, syncing, onSync, error, lang, setLang, onSettings, who, onSignOut }: {
  tab: Tab; setTab: (t: Tab) => void; board: BoardState | null; syncing: boolean; onSync: () => void; error: string | null;
  lang: Lang; setLang: (l: Lang) => void; onSettings: () => void; who: { user: string; name: string }; onSignOut: () => void;
}) {
  const { t } = useT();
  const nav = useRef<HTMLElement>(null);
  const ind = useIndicator(nav, '.nav-item.on', [tab, lang]);
  const [, tick] = useState(0);
  useEffect(() => { const h = setInterval(() => tick((x) => x + 1), 15_000); return () => clearInterval(h); }, []);
  const ok = board?.sync.nkerpOk;
  const bad = Boolean(error || board?.sync.error);
  const busy = syncing || board?.sync.running;
  const openToday = board ? dayJobs(board, board.today).filter((j) => isOpen(j, board)).length : 0;
  return (
    <aside className="rail">
      <div className="rail-brand">
        <img src={logoWhite} alt="" width={64} height={68} />
        <span><b>{t.app}</b><small>{lang === 'ar' ? 'جمعية فيض حسيني' : 'Faiz-e-Husaini Society'}</small></span>
      </div>
      <Band dark height={14} className="rail-band" />

      <nav className="rail-nav" ref={nav} aria-label="Sections">
        {ind && <span className="nav-ind" style={{ transform: `translateY(${ind.y}px)`, height: ind.h }} aria-hidden="true" />}
        {TABS.map((x) => (
          <button key={x.id} type="button" className={cx('nav-item', tab === x.id && 'on')} onClick={() => setTab(x.id)} aria-current={tab === x.id ? 'page' : undefined}>
            <Icon name={x.icon} size={20} />
            <span className="long">{t.tabs[x.id]}</span>
            <span className="short">{t.short[x.id]}</span>
            {x.id === 'today' && openToday > 0 && <i className="nav-count">{openToday}</i>}
          </button>
        ))}
      </nav>

      <div className="rail-foot">
        <button type="button" className={cx('sync-card', bad && 'bad', busy && 'busy')} onClick={onSync} title={board?.sync.error || error || t.syncNow}>
          <i className="dot" aria-hidden="true" />
          <span><b>{busy ? t.syncing : bad ? t.syncProblem : board?.sync.njfUrl ? `NKERP · ${t.njf}` : 'NKERP · Najaf'}</b><small>{ok ? `${t.synced} ${ago(Date.now() - ok, t)}` : t.syncNow}</small></span>
          <Icon name="sync" size={16} className="spin" />
        </button>
        {board && board.log.length > 0 && (
          <div className="feed">
            <h3>{t.log}</h3>
            <ul>
              {board.log.slice(0, 6).map((l) => (
                <li key={l.at + l.text} className={l.level}>
                  <time>{new Date(l.at + 3 * 3600_000).toISOString().slice(11, 16)}</time>
                  <span>{l.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="rail-tools">
          <button type="button" className="lang-btn" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')} aria-label="Language">
            <span className={cx(lang === 'en' && 'on')}>EN</span><span className={cx(lang === 'ar' && 'on')}>عربي</span>
          </button>
          <button type="button" className="rail-icon" onClick={onSettings} title={t.settings} aria-label={t.settings}><Icon name="sliders" /></button>
          {board?.sync.njfUrl && <a className="rail-icon" href={board.sync.njfUrl} target="_blank" rel="noreferrer" title={t.njfSheet} aria-label={t.njfSheet}><Icon name="dome" /></a>}
          {board?.sync.sheetUrl && <a className="rail-icon" href={board.sync.sheetUrl} target="_blank" rel="noreferrer" title={t.sheet} aria-label={t.sheet}><Icon name="sheet" /></a>}
          <button type="button" className="rail-icon" onClick={onSignOut} title={`${t.signOut} · ${who.name}`} aria-label={t.signOut}><Icon name="logout" /></button>
        </div>
        <div className="rail-user"><Icon name="lock" size={13} /> <span>{who.name}</span></div>
      </div>
    </aside>
  );
}

/* ---------------- the green hero: the day ---------------- */

function Hero({ board, date, onPick, onOrder, sel, onSelect }: {
  board: BoardState; date: string; onPick: (d: string) => void; onOrder: () => void; sel: string | null; onSelect: (k: string | null) => void;
}) {
  const { t, lang } = useT();
  const prev = usePrevious(date);
  const dir = prev && prev !== date ? (date > prev ? 'fwd' : 'back') : 'none';
  const jobs = dayJobs(board, date).sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
  const open = jobs.filter((j) => isOpen(j, board)).length;
  const pax = jobs.reduce((s, j) => s + j.pax, 0);
  const tot = dayTotal(board, date);
  const nJobs = useCount(jobs.length), nOpen = useCount(open), nPax = useCount(pax), nIqd = useCount(tot.total, 900);
  const rel = relDay(date, board.today, t);
  return (
    <header className="hero">
      <div className="hero-top">
        <div className={cx('hero-date', `dir-${dir}`)} key={date}>
          <h1><span className="wd">{weekday(date, lang, 'long')}</span> <span className="dm">{dayMonth(date, lang, 'long')}</span></h1>
          {rel && <span className="hero-rel">{rel}</span>}
        </div>
        <dl className="hero-stats">
          <div><dt>{t.total}</dt><dd>{nJobs}</dd></div>
          <div className={cx(open > 0 && 'hot')}><dt>{t.open}</dt><dd>{nOpen}</dd></div>
          <div><dt>{t.pax}</dt><dd>{nPax}</dd></div>
          <div className="iqd"><dt>{t.dayTotal} · IQD</dt><dd>{fmt(nIqd)}</dd></div>
        </dl>
        <button type="button" className="btn btn-wa hero-wa" onClick={onOrder}><Icon name="whatsapp" size={19} /> {t.whatsapp}</button>
      </div>

      <DateRibbon board={board} date={date} onPick={onPick} />

      {jobs.length > 0 && (
        <div className="strip" role="list" aria-label={t.tabs.today}>
          {jobs.map((j, i) => {
            const st = j.needsTime ? 'time' : isOpen(j, board) ? 'open' : 'done';
            return (
              <button key={j.key} type="button" role="listitem" className={cx('seg-j', st, `tone-${TONE[j.type]}`, sel === j.key && 'sel')}
                style={{ ['--i' as string]: i, flexGrow: Math.max(1, Math.sqrt(j.pax)) }} onClick={() => onSelect(sel === j.key ? null : j.key)}
                title={`${j.time ? ampm(j.time) : '—'} · ${j.flight ?? t[j.type as 'nk'] ?? ''} · ${j.pax} ${t.pax}`}>
                <span />
              </button>
            );
          })}
        </div>
      )}
      <Band dark height={18} drift className="hero-band" />
    </header>
  );
}

function DateRibbon({ board, date, onPick }: { board: BoardState; date: string; onPick: (d: string) => void }) {
  const { t, lang } = useT();
  const ref = useRef<HTMLDivElement>(null);
  const days: string[] = [];
  for (let d = board.from; d <= board.to; d = addDays(d, 1)) days.push(d);
  const ind = useIndicator(ref, '.date.on', [date, lang, days.length]);
  useEffect(() => {
    // scroll only the strip (scrollIntoView would also scroll the header and the page)
    const strip = ref.current, el = strip?.querySelector<HTMLElement>('.date.on');
    if (strip && el) strip.scrollTo({ left: el.offsetLeft - strip.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' });
  }, [date]);
  const openBy = useMemo(() => {
    const m: Record<string, { open: number; all: number }> = {};
    for (const j of board.jobs) {
      const x = (m[j.date] ??= { open: 0, all: 0 });
      x.all++;
      if (isOpen(j, board)) x.open++;
    }
    return m;
  }, [board]);
  const step = (n: number) => { const i = days.indexOf(date) + n; if (days[i]) onPick(days[i]); };
  return (
    <div className="dates">
      <button type="button" className="date-arrow flip" onClick={() => step(-1)} aria-label="Previous day"><Icon name="left" /></button>
      <div className="date-strip" ref={ref}>
        {ind && <span className="date-ind" style={{ transform: `translateX(${ind.x}px)`, width: ind.w }} aria-hidden="true" />}
        {days.map((d) => {
          const c = openBy[d];
          const rel = relDay(d, board.today, t);
          return (
            <button key={d} type="button" className={cx('date', d === date && 'on', d === board.today && 'is-today', d < board.today && 'past')}
              onClick={() => onPick(d)} aria-current={d === date ? 'date' : undefined}>
              <small>{rel ?? weekday(d, lang)}</small>
              <b>{Number(d.slice(8, 10))}</b>
              <span className="date-meta">
                {c ? (c.open ? <i className="pip open">{c.open}</i> : <i className="pip ok"><Icon name="check" size={11} /></i>) : <i className="pip none" />}
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" className="date-arrow flip" onClick={() => step(1)} aria-label="Next day"><Icon name="right" /></button>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="skeleton" aria-busy="true">
      <div className="sk sk-hero" />
      <div className="sk-lanes">{Array.from({ length: 3 }, (_, i) => <div key={i} className="sk sk-lane" style={{ animationDelay: `${i * 120}ms` }} />)}</div>
    </div>
  );
}
