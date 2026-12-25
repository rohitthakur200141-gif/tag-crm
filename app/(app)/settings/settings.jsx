'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from '../../components/icons';
import { api, isAdmin, useLang, useSession, useT, useToast } from '../../components/ui';
import { LANGUAGES } from '@/lib/i18n/languages';
import { ballIsStill, setBallStill } from '../../components/blue-ball';
import { saveVoiceSettings, speak, voiceSettings } from '../../components/voice';
import { prettyPhone } from '../share';
import Pipeline from './pipeline';
import EmailSummary from './summary';
import Sessions from './sessions';
import BillingDetails from './billing-details';
import PhoneApp from './phone-app';
import SiteVisitSettings from './site-visits';
import FieldSettings from './field';
import { SignInRules, TwoFactor } from './security';
import PrivacySettings from './privacy';
import GreetingClips from './greetings';
import { CHAT_BOT } from '@/lib/features';
import { setupOf } from '@/lib/industries';

const MORNING_KEY = 'tag.crm.morning';

export default function Settings() {
  const user = useSession();
  const t = useT();
  const admin = isAdmin(user);
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Settings')}</div>
          <h1>{t('Your account')}</h1>
          <p>{t(admin ? 'Your profile, password, company details, your industry, stages and lead fields, and how Ask TAG alerts you.' : 'Your profile, password and how Ask TAG alerts you.')}</p>
        </div>
        <div className="head-actions">
          <button className="btn" onClick={async () => { await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {}); window.location.assign('/login'); }}><Icon name="logout" />{t('Sign out')}</button>
        </div>
      </div>
      <div className="settings-grid">
        <Profile user={user} />
        <Language />
        <Password />
        <TwoFactor />
        {admin && <Company user={user} />}
        {admin && <SignInRules />}
        {admin && <Pipeline user={user} />}
        {admin && <BillingDetails />}
        {admin && <EmailSummary />}
        {admin && <SiteVisitSettings />}
        {admin && <FieldSettings />}
        {CHAT_BOT && admin && <GreetingClips />}
        {admin && <section className="card settings-card">
          <div className="card-head"><div className="head-ico"><Icon name="plug" /></div><div><h2>{t('Connect apps')}</h2>
            <span className="hint">WhatsApp, email, SMS, cloud calling and lead sources now have their own heading in the menu.</span></div></div>
          <div className="card-pad"><div className="row-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/channels" className="btn"><Icon name="whatsapp" />{t('WhatsApp, email & SMS')}</Link>
            <Link href="/sources" className="btn"><Icon name="bolt" />{t('Lead sources')}</Link>
          </div></div>
        </section>}
        {admin && <PrivacySettings />}
        <PhoneApp />
        <Alerts />
        <YourData admin={admin} canExport={user.perms?.export} />
        <Sessions />
        <SignOut user={user} />
      </div>
    </>
  );
}

// Signing out, for every screen size (on phones the left menu is a top bar with no room for it).
function SignOut({ user }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    window.location.assign('/login');
  }
  return (
    <Section icon="logout" title={t('Sign out')} hint={t('You’re signed in as {email}.', { email: user.email })}>
      <div><button className="btn btn-danger" disabled={busy} onClick={signOut}>{busy ? <span className="spinner" /> : <Icon name="logout" />}{t('Sign out of TAG CRM')}</button></div>
    </Section>
  );
}

function Section({ icon, title, hint, children }) {
  return (
    <section className="card settings-card">
      <div className="card-head"><div className="head-ico"><Icon name={icon} /></div><div><h2>{title}</h2>{hint && <span className="hint">{hint}</span>}</div></div>
      <div className="card-pad stack">{children}</div>
    </section>
  );
}

function Profile({ user }) {
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(prettyPhone(user.phone));
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const changed = name.trim() !== user.name || phone.replace(/\D/g, '') !== (user.phone ?? '').replace(/\D/g, '');

  async function save(e) {
    e.preventDefault(); setBusy(true);
    try {
      const r = await api('/api/profile', { method: 'PATCH', body: { name, phone } });
      setPhone(prettyPhone(r.phone)); toast(t('Profile saved')); router.refresh();
    } catch (err) { toast(t(err.message), true); }
    setBusy(false);
  }
  async function resend() {
    try { await api('/api/auth/verify/resend', { method: 'POST', body: {} }); setSent(true); toast(t('Verification link sent')); }
    catch (err) { toast(t(err.message), true); }
  }

  return (
    <Section icon="users" title={t('Your profile')} hint={t('Shown to your team, and to customers on what you share with them.')}>
      <form method="post" className="stack" onSubmit={save}>
        <div className="field"><label className="label" htmlFor="s-name">{t('Your name')}</label>
          <input id="s-name" className="input" value={name} onChange={e => setName(e.target.value)} maxLength={120} required autoComplete="name" /></div>
        <div className="field"><label className="label" htmlFor="s-email">{t('Email')}</label>
          <div className="input-row">
            <input id="s-email" className="input" value={user.email} readOnly />
            {user.emailVerifiedAt
              ? <span className="pill ok"><Icon name="check" size={13} />{t('Verified')}</span>
              : <button type="button" className="btn btn-sm" onClick={resend} disabled={sent}>{t(sent ? 'Link sent' : 'Verify email')}</button>}
          </div>
          <span className="hint">{t('To change your login email, ask your account owner.')}</span></div>
        <div className="field"><label className="label" htmlFor="s-phone">{t('Mobile number')}</label>
          <input id="s-phone" className="input" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 98765 43210" inputMode="tel" autoComplete="tel" />
          <span className="hint">{t('Customers can call or WhatsApp you on this number from what you share.')}</span></div>
        <div><button className="btn btn-primary" disabled={busy || !changed}>{t(busy ? 'Saving…' : 'Save profile')}</button></div>
      </form>
    </Section>
  );
}

function Password() {
  const user = useSession();
  const toast = useToast();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hasOne, setHasOne] = useState(user.passwordSet !== false); // joined with Google: no password yet
  async function save(e) {
    e.preventDefault(); setBusy(true); setError('');
    const form = e.target;
    const { current, password, again } = Object.fromEntries(new FormData(form));
    if (password !== again) { setError(t('The two new passwords don’t match.')); setBusy(false); return; }
    try {
      const r = await api('/api/profile/password', { method: 'POST', body: { current, password } });
      form.reset(); setHasOne(true);
      toast(r.signedOut ? t('Password changed. Other devices were signed out.') : t('Password changed'));
    } catch (err) { setError(t(err.message)); }
    setBusy(false);
  }
  return (
    <Section icon="key" title={t('Password')} hint={t(hasOne ? 'Changing it signs you out on your other devices.' : 'You sign in with Google. Add a password if you also want to sign in without it.')}>
      <form method="post" className="stack" onSubmit={save}>
        {hasOne && <div className="field"><label className="label" htmlFor="pw-now">{t('Current password')}</label>
          <input id="pw-now" name="current" type="password" className="input" required autoComplete="current-password" /></div>}
        <div className="field"><label className="label" htmlFor="pw-new">{t('New password')}</label>
          <input id="pw-new" name="password" type="password" className="input" required minLength={8} autoComplete="new-password" /></div>
        <div className="field"><label className="label" htmlFor="pw-again">{t('New password again')}</label>
          <input id="pw-again" name="again" type="password" className="input" required minLength={8} autoComplete="new-password" /></div>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div><button className="btn btn-primary" disabled={busy}>{t(busy ? 'Saving…' : hasOne ? 'Change password' : 'Add password')}</button>
          {hasOne && <button type="button" className="btn btn-ghost" onClick={async () => {
            try { await api('/api/auth/forgot', { method: 'POST', body: { email: user.email } }); toast(t('Reset link sent to {email}', { email: user.email })); }
            catch (err) { toast(t(err.message), true); }
          }}>{t('Forgot it? Email me a link')}</button>}</div>
      </form>
    </Section>
  );
}

// The language you use TAG CRM in. Saved to your profile; Ask TAG answers and speaks in it too.
function Language() {
  const t = useT();
  const lang = useLang();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function pick(code) {
    setBusy(true);
    try { await api('/api/profile', { method: 'PATCH', body: { language: code } }); window.location.reload(); }
    catch (err) { toast(t(err.message), true); setBusy(false); }
  }
  return (
    <Section icon="globe" title={t('Language')} hint={t('Menus, buttons and Ask TAG in your language. Your leads and notes stay as you typed them.')}>
      <div className="lang-grid" role="radiogroup" aria-label={t('Language')}>
        {LANGUAGES.map(l => (
          <button key={l.code} type="button" role="radio" aria-checked={lang === l.code} className={'lang-opt' + (lang === l.code ? ' on' : '')} disabled={busy} onClick={() => lang !== l.code && pick(l.code)}>
            <strong>{l.native}</strong><small>{l.name}</small>
          </button>
        ))}
      </div>
      <p className="hint" style={{ margin: 0 }}>{t('Translations are new. If something reads oddly, tell us and we’ll fix it.')}</p>
    </Section>
  );
}

// Shrinks a logo to at most 512px, keeping transparency.
async function shrinkLogo(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  return new File([blob], 'logo.png', { type: 'image/png' });
}

function Company({ user }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(user.companyName);
  const [zone, setZone] = useState(user.timeZone || 'Asia/Kolkata');
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const input = useRef();
  const zones = useMemo(() => {
    let all = [];
    try { all = Intl.supportedValuesOf('timeZone'); } catch { all = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'UTC']; }
    const top = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York'];
    return [...top, ...all.filter(z => !top.includes(z))];
  }, []);
  const changed = name.trim() !== user.companyName || zone !== user.timeZone;

  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { await api('/api/company', { method: 'PATCH', body: { name, timeZone: zone } }); toast('Company details saved'); router.refresh(); }
    catch (err) { toast(err.message, true); }
    setBusy(false);
  }
  async function upload(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('Choose a PNG, JPG or WebP image.', true); return; }
    setLogoBusy(true);
    try {
      const small = await shrinkLogo(file);
      const form = new FormData(); form.append('file', small);
      const r = await fetch('/api/company/logo', { method: 'POST', body: form });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Upload failed.');
      toast('Logo updated'); router.refresh();
    } catch (err) { toast(err.message, true); }
    setLogoBusy(false);
    input.current.value = '';
  }
  async function removeLogo() {
    try { await api('/api/company/logo', { method: 'DELETE' }); toast('Logo removed'); router.refresh(); }
    catch (err) { toast(err.message, true); }
  }
  const logoUrl = user.hasLogo ? `/api/company/logo?v=${new Date(user.logoUpdatedAt).getTime()}` : null;

  return (
    <Section icon="building" title="Company" hint="Only owners and admins can change these.">
      <div className="logo-row">
        <div className="logo-box">{logoUrl ? <img src={logoUrl} alt="Company logo" /> : <span>{user.companyName.slice(0, 2).toUpperCase()}</span>}</div>
        <div className="stack" style={{ gap: 8 }}>
          <strong>Company logo</strong>
          <span className="hint">Shows in the menu and on pages customers open. PNG with a clear background looks best.</span>
          <div className="row-gap">
            <button type="button" className="btn btn-sm" onClick={() => input.current.click()} disabled={logoBusy}><Icon name="upload" />{logoBusy ? 'Uploading…' : logoUrl ? 'Change logo' : 'Upload logo'}</button>
            {logoUrl && <button type="button" className="btn btn-ghost btn-sm" onClick={removeLogo}>Remove</button>}
          </div>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => upload(e.target.files[0])} />
        </div>
      </div>
      <form method="post" className="stack" onSubmit={save}>
        <div className="field"><label className="label" htmlFor="c-name">Company name</label>
          <input id="c-name" className="input" value={name} onChange={e => setName(e.target.value)} maxLength={120} required /></div>
        <div className="field"><label className="label" htmlFor="c-zone">Time zone</label>
          <select id="c-zone" className="select" value={zone} onChange={e => setZone(e.target.value)}>
            {zones.map(z => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
          </select>
          <span className="hint">Used for dates in exports and for Ask TAG’s “today”.</span></div>
        <div><button className="btn btn-primary" disabled={busy || !changed}>{busy ? 'Saving…' : 'Save company'}</button></div>
      </form>
    </Section>
  );
}

function Alerts() {
  const [s, setS] = useState(null);
  const [morning, setMorning] = useState(true);
  const [perm, setPerm] = useState('unsupported');
  const [still, setStill] = useState(false);
  useEffect(() => {
    setS(voiceSettings());
    setStill(ballIsStill());
    setMorning(localStorage.getItem(MORNING_KEY) !== 'off');
    if (typeof Notification !== 'undefined') setPerm(Notification.permission);
  }, []);
  if (!s) return null;
  const update = next => { const all = { ...s, ...next }; setS(all); saveVoiceSettings(all); };
  return (
    <Section icon="bell" title="Alerts and motion on this device" hint="Saved in this browser, so each laptop or phone can be different.">
      <label className="toggle"><input type="checkbox" checked={s.on} onChange={e => update({ on: e.target.checked })} /> {CHAT_BOT ? 'Ask TAG speaks' : 'Speak'} reminders and callback alerts</label>
      {CHAT_BOT && <label className="toggle"><input type="checkbox" checked={morning} onChange={e => { setMorning(e.target.checked); localStorage.setItem(MORNING_KEY, e.target.checked ? 'on' : 'off'); }} /> Ask TAG reads out my plan once a day, when I first open the CRM</label>}
      {CHAT_BOT && <label className="toggle"><input type="checkbox" checked={Boolean(s.replies)} onChange={e => update({ replies: e.target.checked })} /> Read every Ask TAG answer aloud</label>}
      <label className="toggle"><input type="checkbox" checked={!still} onChange={e => { setStill(!e.target.checked); setBallStill(!e.target.checked); }} /> Moving blue ball in the background</label>
      <div className="row-gap">
        {perm === 'default' && <button className="btn btn-sm" onClick={() => Notification.requestPermission().then(setPerm)}><Icon name="bell" />Allow pop-up alerts</button>}
        {perm === 'granted' && <span className="pill ok"><Icon name="check" size={13} />Pop-up alerts allowed</span>}
        {perm === 'denied' && <span className="hint">Pop-up alerts are blocked in this browser’s site settings.</span>}
        <button className="btn btn-sm btn-ghost" onClick={() => speak(CHAT_BOT ? 'Hello! I am Ask TAG. Your first call today is at eleven.' : 'Your first call today is at eleven.', { force: true })}><Icon name="speaker" />Test voice</button>
      </div>
      {CHAT_BOT && <span className="hint">Pick the voice and speed from the settings button in Ask TAG.</span>}
    </Section>
  );
}

function YourData({ admin, canExport }) {
  if (!canExport) return (
    <Section icon="download" title="Your data" hint="Downloads are switched off for you.">
      <p className="hint" style={{ margin: 0 }}>Your admin has turned off downloading leads to Excel for your account. Ask them if you need a copy.</p>
    </Section>
  );
  return (
    <Section icon="download" title="Your data" hint="It’s yours. Take it out any time.">
      <p className="hint" style={{ margin: 0 }}>{admin ? 'Download every lead in your company' : 'Download the leads assigned to you'}, with status, tags, source, callbacks and the last call note, as Excel or CSV.</p>
      <div className="row-gap">
        <a className="btn btn-sm" href="/api/leads/export?format=xlsx"><Icon name="table" />Excel (.xlsx)</a>
        <a className="btn btn-sm" href="/api/leads/export?format=csv"><Icon name="file" />CSV</a>
      </div>
    </Section>
  );
}
