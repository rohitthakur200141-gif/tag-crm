'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from './components/icons';
import { BrandMark } from './components/shell';
import Robot from './components/robot';
import BlueBall from './components/blue-ball';
import { unlock } from './components/voice';
import { makeT } from '@/lib/i18n/translate';
import { LANGUAGES, LANG_COOKIE } from '@/lib/i18n/languages';

// The language picker on the sign-in pages: remembered in a cookie (and saved to the profile once signed in).
export function LanguagePick({ lang, label = 'Language' }) {
  function pick(code) {
    document.cookie = `${LANG_COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`;
    // A ?lang= in the address (from the marketing website) would win over this choice, so drop it.
    const url = new URL(window.location.href);
    if (url.searchParams.has('lang')) { url.searchParams.delete('lang'); window.location.replace(url); } else window.location.reload();
  }
  // Arrived with ?lang=: remember it, so the sign-in and reset pages open in the same language.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('lang')) document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
  }, [lang]);
  return (
    <label className="lang-pick"><Icon name="globe" size={14} />
      <select value={lang} onChange={e => pick(e.target.value)} aria-label={label}>{LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.native}</option>)}</select>
    </label>
  );
}

// Google's own four-colour mark (their branding rules ask for it unchanged).
const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>
);

// Shared sign-in / sign-up page. fields: [{ name, label, type?, autoComplete?, placeholder?, options?, value? (the option chosen at first) }]
// hidden: extra values to send. message: show the server's message instead of redirecting (e.g. "check your email").
// aside: shown under the fields (e.g. a "Forgot password?" link).
// google: address of the "Continue with Google" button. notice: an error to show at first. note: a hint above the fields.
// auto: send the form by itself on arrival.
// title, subtitle, labels, submit and footer come already translated from the page (lib/i18n/server.js); dict translates the rest.
export default function AuthForm({ title, subtitle, endpoint, fields, submit, footer, hidden, message = false, aside, after = '/', lang = 'en', dict, google, notice = '', note, auto = false }) {
  const t = useMemo(() => makeT(dict), [dict]);
  const router = useRouter();
  const [error, setError] = useState(notice);
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState(null); // two-step sign-in: the password was right, now the authenticator code
  const [device, setDevice] = useState(null); // a new phone or computer: the code emailed to them (lib/devices.js)
  const [sent, setSent] = useState('');
  const [move, setMove] = useState(null); // after Google, on a new phone or computer: confirm moving to it

  function onSubmit(event) {
    event.preventDefault();
    unlock();
    return send(Object.fromEntries(new FormData(event.target)));
  }

  const sentOnce = useRef(false);
  useEffect(() => { if (auto && !sentOnce.current) { sentOnce.current = true; send({}); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(values) {
    setBusy(true); setError('');
    try {
      const response = await fetch(move ? '/api/auth/google/finish' : device ? '/api/auth/login/device' : ticket ? '/api/auth/login/code' : endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(move ? { confirm: true } : device ? { ticket: device.ticket, code: values.code } : ticket ? { ticket, code: values.code } : { ...values, ...hidden }),
      });
      const data = await response.json().catch(() => ({}));
      if ((ticket || device) && response.status === 401) { setTicket(null); setDevice(null); throw new Error(t(data.error || 'Please sign in again.')); }
      if (!response.ok) throw new Error(t(data.error || 'Something went wrong.'));
      if (data.twoFactor) { setTicket(data.ticket); setBusy(false); return; }
      if (data.deviceSwitch) { setTicket(null); setMove(data); setBusy(false); return; }
      if (data.deviceCode) { setTicket(null); setDevice(data); setSent(''); setBusy(false); return; }
      if (data.signIn) { window.location.assign('/login?reset=1'); return; }
      if (message) { setDone(t(data.message || 'Done.')); setBusy(false); return; }
      try { sessionStorage.setItem('tag.crm.signedin', '1'); } catch { /* private window */ } // Ask TAG reads the plan after a sign-in
      // Without loading a new page: the browser then lets Ask TAG speak by itself, because they just pressed the button.
      router.replace(after);
      router.refresh();
    } catch (err) {
      setError(err.message); setBusy(false);
    }
  }

  async function resend() {
    setError(''); setSent('');
    try {
      const response = await fetch('/api/auth/login/device', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: device.ticket, resend: true }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(t(data.error || 'Something went wrong.'));
      setSent(t('A new code is on its way.'));
    } catch (err) { setError(err.message); }
  }
  const back = () => { setTicket(null); setDevice(null); setError(''); };
  const kind = (device ?? move)?.kind === 'phone' ? 'phone' : 'computer';

  return (
    <div className="auth-page">
      <section className="auth-art" aria-label="About TAG CRM">
        <BlueBall className="ball-auth" points={5000} />
        <Link href="/pricing" className="brand"><BrandMark /><span><strong>CRM</strong><small>{t('Calling workspace for sales teams')}</small></span></Link>
        {/* Ask TAG, the 3D robot: floats beside the headline and talks in a hologram bubble. */}
        <div className="aa-robot" aria-hidden="true">
          <div className="aa-robot-glow" />
          <Robot className="aa-robot-3d" label="" />
          <div className="aa-bubble"><span className="ai-dot" /><span>Ask TAG<b>{t('“Call Priya first!”')}</b></span></div>
        </div>
        <div className="aa-main">
          <span className="aa-eyebrow"><span className="aa-dot" />{t('The calling CRM for Indian sales teams')}</span>
          <h1>{t('Every lead called.')}<br /><em>{t('Every deal followed up.')}</em></h1>
          <p className="lead">{t('Import your leads, call them in the right order and let Ask TAG write the follow-up. Built for teams that sell on the phone.')}</p>

          <div className="aa-preview" aria-hidden="true">
            <div className="aa-preview-head">
              <span className="aa-win"><i /><i /><i /></span>
              <strong>{t('Today’s call queue')}</strong>
              <span className="aa-live">{t('Live')}</span>
            </div>
            <div className="aa-stats">
              <div><b>48</b><small>{t('Calls today')}</small></div>
              <div><b>61%</b><small>{t('Connected')}</small></div>
              <div><b>6</b><small>{t('Meetings booked')}</small></div>
            </div>
            <ul className="aa-rows">
              {[
                ['PS', 'Priya Sharma', 'Website enquiry · Pune', 92, 'Call first', 'hot'],
                ['RM', 'Rahul Mehta', 'Facebook ad · Mumbai', 78, 'Callback 4 PM', 'warm'],
                ['AK', 'Anita Kapoor', 'IndiaMART · Delhi', 64, 'New', 'new'],
              ].map(([i, n, src, score, tag, tone]) => (
                <li key={n}>
                  <span className={'aa-av ' + tone}>{i}</span>
                  <span className="grow"><strong>{n}</strong><small>{t(src)}</small></span>
                  <span className={'aa-tag ' + tone}>{t(tag)}</span>
                  <span className="aa-score">{score}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="aa-features">
            {[['upload', 'Import anything', 'Excel, PDF, photos or contacts'], ['spark', 'AI call briefs', 'Know what to say before you dial'], ['bell', 'No missed callbacks', 'Reminders on laptop and phone']].map(([icon, h, d]) => (
              <div key={h}><span className="aa-ico"><Icon name={icon} size={16} /></span><strong>{t(h)}</strong><small>{t(d)}</small></div>
            ))}
          </div>
        </div>
        <div className="aa-foot">
          <span><Icon name="lock" size={13} />{t('Two-step sign-in')}</span>
          <span><Icon name="shield" size={13} />{t('DPDP-ready privacy tools')}</span>
          <span>© Taskaura Global</span>
        </div>
      </section>
      <section className="auth-side">
        <BlueBall className="ball-phone" points={3400} />
        <form method="post" className="auth-form" onSubmit={onSubmit}>
          <LanguagePick lang={lang} label={t('Language')} />
          <img className="auth-logo" src="/brand/logo-full.png" alt="TAG · Taskaura Global" width={720} height={427} />
          <h2>{move ? t(kind === 'phone' ? 'Use this phone?' : 'Use this computer?') : device ? t(kind === 'phone' ? 'New phone? Enter the code' : 'New computer? Enter the code') : ticket ? t('Enter your code') : title}</h2>
          <p>{move ? t('Each login works on one phone and one computer.') : device ? t('Each login works on one phone and one computer. We emailed a 6-digit code to {email}.', { email: device.emailHint }) : ticket ? t('Open your authenticator app and type the 6-digit code for TAG CRM.') : subtitle}</p>
          {google && !ticket && !device && !done && <>
            <a className="btn btn-lg btn-block google-btn" href={google}><GoogleMark />{t('Continue with Google')}</a>
            <div className="or-line"><span>{t('or')}</span></div>
          </>}
          {note && !ticket && !device && !move && <div className="notice" style={{ marginBottom: 14 }}><Icon name="users" /><span>{note}</span></div>}
          {move ? (
            <div className="notice" style={{ marginBottom: 14 }}><Icon name={kind === 'phone' ? 'phone' : 'globe'} />
              <span>{move.other && t(kind === 'phone' ? 'This signs out your other phone ({device}).' : 'This signs out your other computer ({device}).', { device: move.other.label })} {t(kind === 'phone' ? 'Phone changes left in 30 days: {n}' : 'Computer changes left in 30 days: {n}', { n: move.left })}</span></div>
          ) : device ? (
            <div className="field" key="device-code">
              {device.other && <div className="notice" style={{ marginBottom: 12 }}><Icon name={kind === 'phone' ? 'phone' : 'globe'} />
                <span>{t(kind === 'phone' ? 'This signs out your other phone ({device}).' : 'This signs out your other computer ({device}).', { device: device.other.label })} {t(kind === 'phone' ? 'Phone changes left in 30 days: {n}' : 'Computer changes left in 30 days: {n}', { n: device.left })}</span></div>}
              {!device.other && <p className="hint" style={{ margin: '0 0 12px' }}>{t(kind === 'phone' ? 'Phone changes left in 30 days: {n}' : 'Computer changes left in 30 days: {n}', { n: device.left })}</p>}
              <label className="label" htmlFor="f-dcode">{t('6-digit code from your email')}</label>
              <input id="f-dcode" className="input code-input" name="code" inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" required autoFocus maxLength={9} />
              <p className="hint" style={{ margin: '6px 0 0' }}>
                {t('Didn’t get it? Check spam, or')} <button type="button" className="link-btn" onClick={resend}>{t('send a new code')}</button>.
                {kind === 'phone' && ' ' + t('On iPhone, use either the home-screen app or Safari, not both: each counts as a phone.')}
              </p>
              {sent && <p className="hint" role="status" style={{ margin: '6px 0 0' }}>{sent}</p>}
            </div>
          ) : ticket ? (
            <div className="field" key="code">
              <label className="label" htmlFor="f-code">{t('6-digit code')}</label>
              <input id="f-code" className="input code-input" name="code" inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" required autoFocus maxLength={14} />
              <p className="hint" style={{ margin: '6px 0 0' }}>{t('Lost your phone? Type one of your recovery codes instead (like abcde-fghij).')}</p>
            </div>
          ) : done ? <div className="notice success" role="status" style={{ marginBottom: 14 }}><Icon name="check" />{done}</div> : fields.map(f => (
            <div className="field" key={f.name}>
              <label className="label" htmlFor={'f-' + f.name}>{f.label}</label>
              {f.options ? (
                <select id={'f-' + f.name} className="select" name={f.name} defaultValue={f.value ?? f.options[0].value} required>
                  {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <input id={'f-' + f.name} className="input" name={f.name} type={f.type || 'text'} autoComplete={f.autoComplete} placeholder={f.placeholder} defaultValue={f.options ? undefined : f.value} required={!f.optional}
                  minLength={f.autoComplete === 'new-password' ? 8 : undefined} />
              )}
              {f.hint && <p className="hint" style={{ margin: '6px 0 0' }}>{f.hint}</p>}
            </div>
          ))}
          {!done && !ticket && !device && aside}
          <p role="alert" className="error-text" style={{ marginBottom: 10 }}>{error}</p>
          {!done && <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? <span className="spinner" /> : null}{busy ? t('Please wait…') : device || move ? t(kind === 'phone' ? 'Use this phone' : 'Use this computer') : ticket ? t('Verify and sign in') : submit}</button>}
          {(ticket || device) && <p className="forgot-link"><button type="button" className="link-btn" onClick={back}>{t('Back')}</button></p>}
          <p className="foot">{footer}</p>
        </form>
      </section>
    </div>
  );
}
