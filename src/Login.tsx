import { useState } from 'react';
import { api } from './api.ts';
import logoWhite from './assets/logo-white.png';
import { useT, type Lang } from './i18n.ts';
import { Icon } from './icons.tsx';
import { Band } from './Panels.tsx';
import { cx } from './util.ts';

/** The lock: sign in with the NKERP user name and password. */
export function Login({ onIn, lang, setLang }: { onIn: (who: { user: string; name: string }) => void; lang: Lang; setLang: (l: Lang) => void }) {
  const { t } = useT();
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true); setErr(null);
    try { onIn(await api.login(id.trim(), pw)); }
    catch (e) { setErr((e as Error).message); setPw(''); }
    setBusy(false);
  };
  return (
    <div className="login">
      <div className="login-glow" aria-hidden="true" />
      <form className="login-card" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="login-brand">
          <img src={logoWhite} alt="" width={84} height={90} />
          <span><b>{t.app}</b><small>{lang === 'ar' ? 'جمعية فيض حسيني' : 'Faiz-e-Husaini Society'}</small></span>
        </div>
        <Band dark height={14} drift className="login-band" />
        <div className="login-body">
          <h1><Icon name="lock" size={20} /> {t.locked}</h1>
          <p>{t.signInHelp}</p>
          <label className="field"><span>{t.user}</span><input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required dir="ltr" /></label>
          <label className="field"><span>{t.password}</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required dir="ltr" /></label>
          {err && <p className="login-err" role="alert"><Icon name="alert" size={15} /> {err}</p>}
          <button type="submit" className="btn btn-primary login-go" disabled={busy || !id.trim() || !pw}>{busy ? t.signingIn : t.signIn}</button>
          <button type="button" className="lang-switch" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}>
            <span className={cx(lang === 'en' && 'on')}>EN</span><span className={cx(lang === 'ar' && 'on')}>عربي</span>
          </button>
        </div>
      </form>
    </div>
  );
}
