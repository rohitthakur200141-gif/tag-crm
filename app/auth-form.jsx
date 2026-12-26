'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from './components/icons';
import { BrandMark, CrmWord } from './components/brand';
import Robot from './components/robot';
import BlueBall from './components/blue-ball';
import { unlock } from './components/voice';
import { makeT } from '@/lib/i18n/translate';
import { LANGUAGES, LANG_COOKIE } from '@/lib/i18n/languages';
import { SIGN_IN_ROBOT } from '@/lib/features';
import { mobileNumber } from '@/lib/phone';
import SoftRing, { SwapText, pause, wantsStill } from './components/soft-ring';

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

// The picture beside each field.
const FIELD_ICON = { company: 'briefcase', industry: 'target', name: 'user', phone: 'phone', email: 'mail', password: 'lock', code: 'shield' };

// Shared sign-in / sign-up page. fields: [{ name, label, type?, autoComplete?, placeholder?, options?, value? (the option chosen at first),
//   why? (shown instead of the subtitle while this field is open) }]
// One field shows at a time: the arrow button (or Enter) slides to the next, and sends the form after the last.
// hidden: extra values to send. message: show the server's message instead of redirecting (e.g. "check your email").
// aside: shown under the fields (e.g. a "Forgot password?" link).
// google: address of the "Continue with Google" button. notice: an error to show at first. note: a hint above the fields.
// auto: send the form by itself on arrival. icon: the picture in the ring. success: the line under “You’re in”.
// at: 'login' or 'signup' shows the switch between the two, and onSwitch(to) moves there (app/auth-switch.jsx).
// title, subtitle, labels, submit and footer come already translated from the page (lib/i18n/server.js); dict translates the rest.
export default function AuthForm({ title, subtitle, endpoint, fields, submit, footer, hidden, message = false, aside, after = '/', lang = 'en', dict, google, notice = '', note, auto = false, icon = 'finger', success, at = null, onSwitch }) {
  const t = useMemo(() => makeT(dict), [dict]);
  const router = useRouter();
  const form = useRef(null);
  const [error, setError] = useState(notice);
  const [done, setDone] = useState('');
  const [phase, setPhase] = useState(auto ? 'busy' : 'idle'); // 'idle' · 'busy' · 'bad' (a short shake) · 'done'
  const [step, setStep] = useState(0); // the field that is showing
  const [ticket, setTicket] = useState(null); // two-step sign-in: the password was right, now the authenticator code
  const [device, setDevice] = useState(null); // a new phone or computer: the code emailed to them (lib/devices.js)
  const [sent, setSent] = useState('');
  const [move, setMove] = useState(null); // after Google, on a new phone or computer: confirm moving to it
  const busy = phase === 'busy' || phase === 'done';

  // Switched between sign in and sign up: start that one fresh.
  const [shown, setShown] = useState(at);
  if (shown !== at) { setShown(at); setStep(0); setError(''); setDone(''); setPhase('idle'); setTicket(null); setDevice(null); setMove(null); }

  const kind = (device ?? move)?.kind === 'phone' ? 'phone' : 'computer';
  const codeField = (label, maxLength) => ({ name: 'code', label, code: true, maxLength });
  // What the card asks for right now.
  const view = move ? { id: 'move', icon: kind === 'phone' ? 'mobile' : 'globe', fields: [], title: t(kind === 'phone' ? 'Use this phone?' : 'Use this computer?'), subtitle: t('Each login works on one phone and one computer.'), submit: t(kind === 'phone' ? 'Use this phone' : 'Use this computer') }
    : device ? { id: 'device', icon: kind === 'phone' ? 'mobile' : 'globe', fields: [codeField(t('6-digit code from your email'), 9)], title: t(kind === 'phone' ? 'New phone? Enter the code' : 'New computer? Enter the code'),
      subtitle: t('Each login works on one phone and one computer. We emailed a 6-digit code to {email}.', { email: device.emailHint }), submit: t(kind === 'phone' ? 'Use this phone' : 'Use this computer') }
    : ticket ? { id: 'ticket', icon: 'shield', fields: [codeField(t('6-digit code'), 14)], title: t('Enter your code'), subtitle: t('Open your authenticator app and type the 6-digit code for TAG CRM.'), submit: t('Verify and sign in') }
    : { id: at ?? 'form', icon, fields, title, subtitle, submit };
  const last = Math.max(0, view.fields.length - 1);
  const first = view.id === (at ?? 'form'); // not one of the extra steps after the password

  function show(i) {
    setStep(i);
    // Straight away, while the press still counts: phones then keep the keyboard open.
    form.current?.elements.namedItem(view.fields[i].name)?.focus({ preventScroll: true });
  }

  function onSubmit(event) {
    event.preventDefault();
    if (busy) return;
    unlock();
    const inputs = view.fields.map(f => event.target.elements.namedItem(f.name));
    // Browsers check an email address by themselves, but not a phone number.
    view.fields.forEach((f, i) => { if (f.type === 'tel') inputs[i].setCustomValidity(!inputs[i].value || mobileNumber(inputs[i].value) ? '' : t('That phone number is not valid.')); });
    // This field has to be right before the next one slides in.
    if (inputs[step] && !inputs[step].reportValidity()) return;
    setError('');
    if (step < last) return show(step + 1);
    const wrong = inputs.findIndex(x => !x.checkValidity());
    if (wrong >= 0) { show(wrong); inputs[wrong].reportValidity(); return; }
    return send(Object.fromEntries(new FormData(event.target)));
  }

  // On a computer the first field is ready to type in. Not on a phone: the keyboard would cover the card.
  useEffect(() => { if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) form.current?.querySelector('[data-here] [name]')?.focus({ preventScroll: true }); }, [at]);

  const sentOnce = useRef(false);
  useEffect(() => { if (auto && !sentOnce.current) { sentOnce.current = true; send({}); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(values) {
    setPhase('busy'); setError('');
    const next = change => { change(); setStep(0); setPhase('idle'); };
    try {
      const response = await fetch(move ? '/api/auth/google/finish' : device ? '/api/auth/login/device' : ticket ? '/api/auth/login/code' : endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(move ? { confirm: true } : device ? { ticket: device.ticket, code: values.code } : ticket ? { ticket, code: values.code } : { ...values, ...hidden }),
      });
      const data = await response.json().catch(() => ({}));
      if ((ticket || device) && response.status === 401) { setTicket(null); setDevice(null); setStep(0); throw new Error(t(data.error || 'Please sign in again.')); }
      if (!response.ok) {
        // Back to the field the message is about (sign-up has several).
        const about = first && fields.findIndex(f => new RegExp(`\\b${f.name}\\b`, 'i').test(data.error || ''));
        if (first && fields.length > 2 && about >= 0) setStep(about);
        throw new Error(t(data.error || 'Something went wrong.'));
      }
      if (data.twoFactor) return next(() => setTicket(data.ticket));
      if (data.deviceSwitch) return next(() => { setTicket(null); setMove(data); });
      if (data.deviceCode) return next(() => { setTicket(null); setDevice(data); setSent(''); });
      if (data.signIn) { window.location.assign('/login?reset=1'); return; }
      setPhase('done');
      if (message) { setDone(t(data.message || 'Done.')); return; }
      // Let the ring close and the tick draw itself before the CRM opens.
      await pause(wantsStill() ? 350 : 1350);
      document.documentElement.dataset.arrive = '';
      // Without loading a new page: the browser then lets Ask TAG speak by itself, because they just pressed the button.
      router.replace(after);
      router.refresh();
    } catch (err) {
      setError(err.message); setPhase('bad');
      setTimeout(() => setPhase(p => (p === 'bad' ? 'idle' : p)), 520);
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
  const back = () => { setTicket(null); setDevice(null); setError(''); setStep(0); };
  // The switch at the top and the links under the card go there without loading a new page.
  function follow(event) {
    const link = event.target.closest('a');
    const to = link?.pathname.slice(1);
    if (!onSwitch || !['login', 'signup'].includes(to) || event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    event.preventDefault();
    if (to !== at && !busy) onSwitch(to);
  }
  const moved = move ?? device;
  const switches = moved && t(kind === 'phone' ? 'Phone changes left in 30 days: {n}' : 'Computer changes left in 30 days: {n}', { n: moved.left });
  const cta = step < last ? t('Next') : view.submit;

  return (
    <div className="auth-page" lang={lang}>
      <section className="auth-art" aria-label="About TAG CRM">
        <BlueBall className="ball-auth" points={5000} />
        <Link href="/pricing" className="brand"><BrandMark /><span><CrmWord /><small>{t('Calling workspace for sales teams')}</small></span></Link>
        {/* Ask TAG, the 3D robot: floats beside the headline and talks in a hologram bubble. */}
        {SIGN_IN_ROBOT && <div className="aa-robot" aria-hidden="true">
          <div className="aa-robot-glow" />
          <Robot className="aa-robot-3d" label="" />
          <div className="aa-bubble"><span className="ai-dot" /><span>Ask TAG<b>{t('“Call Priya first!”')}</b></span></div>
        </div>}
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
        <LanguagePick lang={lang} label={t('Language')} />
        <div className="auth-wrap" onClick={follow}>
          <div className="auth-top">
            <BlueBall className="ball-phone" points={3400} />
            <img className="auth-logo" src="/brand/logo-full.png" alt="TAG · Taskaura Global" width={720} height={427} />
          </div>
          <form method="post" ref={form} className="soft-card auth-form" data-view={view.id} onSubmit={onSubmit} noValidate aria-busy={phase === 'busy'}>
            {at && <nav className="soft-switch" data-at={at} aria-label={t('Sign in')}>
              <a href="/login" aria-current={at === 'login' ? 'page' : undefined}>{t('Sign in')}</a>
              <a href="/signup" aria-current={at === 'signup' ? 'page' : undefined}>{t('Sign up')}</a>
            </nav>}
            <SoftRing state={phase} icon={view.icon} />
            <div role="status">
              <SwapText as="h2">{phase === 'done' && !done ? t('You’re in') : view.title}</SwapText>
              {!error && <SwapText as="p">{phase === 'done' && !done ? success ?? t('Signed in securely') : view.fields[step]?.why ?? view.subtitle}</SwapText>}
            </div>
            {/* In the place of the subtitle, so the card keeps its height. */}
            <p role="alert" className="error-text">{error}</p>
            {note && first && <div className="notice"><Icon name="users" /><span>{note}</span></div>}
            {moved && <div className="notice"><Icon name={view.icon} />
              <span>{moved.other && t(kind === 'phone' ? 'This signs out your other phone ({device}).' : 'This signs out your other computer ({device}).', { device: moved.other.label })} {switches}</span></div>}
            {done ? <div className="notice success" role="status"><Icon name="check" />{done}</div> : view.fields.length > 0 && <>
              <div className="soft-steps" key={view.id} style={{ '--at': step }} onScroll={e => { e.currentTarget.scrollLeft = 0; }}>
                <div className="soft-track">
                  {view.fields.map((f, i) => (
                    <label className="soft-step" key={f.name} data-here={i === step || undefined}>
                      <Icon name={FIELD_ICON[f.name] ?? 'edit'} strokeWidth={1.5} />
                      <span className="soft-label">{f.label}</span>
                      {f.options ? (
                        <select name={f.name} defaultValue={f.value ?? f.options[0].value} required onFocus={() => setStep(i)}>
                          {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      ) : f.code ? (
                        <input className="soft-code" name={f.name} inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" required autoFocus maxLength={f.maxLength} />
                      ) : (
                        <input name={f.name} type={f.type || 'text'} autoComplete={f.autoComplete} placeholder={f.placeholder} defaultValue={f.value} required={!f.optional} enterKeyHint={i < last ? 'next' : 'go'}
                          minLength={f.autoComplete === 'new-password' ? 8 : undefined} onFocus={() => setStep(i)} />
                      )}
                    </label>
                  ))}
                </div>
              </div>
              {last > 0 && <div className="soft-dots">
                {[...view.fields, null].map((f, i) => {
                  const now = phase === 'done' ? last + 1 : phase === 'busy' ? last : step;
                  return f && i < step && !busy
                    ? <button type="button" key={f.name} className="past" onClick={() => show(i)} aria-label={`${t('Back')}: ${f.label}`} />
                    : <i key={f?.name ?? 'in'} className={i === now ? 'now' : i < now ? 'past' : undefined} />;
                })}
              </div>}
              {view.fields[step]?.hint && <p className="hint">{view.fields[step].hint}</p>}
              {device && <p className="hint">
                {t('Didn’t get it? Check spam, or')} <button type="button" className="link-btn" onClick={resend}>{t('send a new code')}</button>.
                {kind === 'phone' && /iPhone|iPad/.test(navigator.userAgent) && ' ' + t('On iPhone, use either the home-screen app or Safari, not both: each counts as a phone.')}
              </p>}
              {device && sent && <p className="hint" role="status">{sent}</p>}
              {ticket && !device && <p className="hint">{t('Lost your phone? Type one of your recovery codes instead (like abcde-fghij).')}</p>}
            </>}
            {!done && <div className="soft-move">
              <button className="soft-go" data-state={phase} aria-disabled={busy} aria-label={phase === 'busy' ? t('Please wait…') : cta}>
                <svg className="go-arc" viewBox="0 0 80 80" aria-hidden="true"><g><circle cx="40" cy="40" r="38" pathLength="100" /></g></svg>
                <Icon name="arrow" strokeWidth={2} />
                <span className="soft-go-text" aria-hidden="true">{phase === 'busy' ? t('Please wait…') : phase === 'done' ? '' : cta}</span>
              </button>
              {!busy && (ticket || device || (first && step > 0)) && <button type="button" className="soft-back" onClick={ticket || device ? back : () => show(step - 1)} aria-label={t('Back')}><Icon name="arrow" strokeWidth={2} /></button>}
            </div>}
            <div className="soft-links">{!done && first && aside}</div>
            {google && first && !done && <>
              <div className="or-line"><span>{t('or')}</span></div>
              <a className="btn btn-lg btn-block google-btn" href={google}><GoogleMark />{t('Continue with Google')}</a>
            </>}
            {(first || move) && <p className="foot">{footer}</p>}
          </form>
        </div>
      </section>
    </div>
  );
}
