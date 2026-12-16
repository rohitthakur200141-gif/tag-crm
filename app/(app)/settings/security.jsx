'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { api, useSession, useToast } from '../../components/ui';
import { PASSWORD_MINS, TWO_FACTOR_RULES } from '@/lib/security-rules';

// Two-step sign-in for yourself: a 6-digit code from an authenticator app after your password.
// gate: shown before the app when the company requires it (no "not now").
export function TwoFactor({ gate = false }) {
  const toast = useToast();
  const [s, setS] = useState(null);
  const [setup, setSetup] = useState(null); // { secret, qr } while setting up
  const [codes, setCodes] = useState(null); // recovery codes, shown once
  const [code, setCode] = useState('');
  const [off, setOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = () => api('/api/profile/two-factor').then(setS).catch(() => setS(false));
  useEffect(() => { load(); }, []);

  async function start() {
    setBusy(true); setError('');
    try { setSetup(await api('/api/profile/two-factor', { method: 'POST', body: { action: 'start' } })); setCode(''); }
    catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  async function confirm(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await api('/api/profile/two-factor', { method: 'POST', body: { action: setup ? 'confirm' : 'recovery', code } });
      setCodes(r.recoveryCodes); setSetup(null); setCode(''); load();
      toast(setup ? 'Two-step sign-in is on' : 'New recovery codes made');
    } catch (err) { setError(err.message); }
    setBusy(false);
  }
  async function switchOff(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api('/api/profile/two-factor', { method: 'DELETE', body: { password: new FormData(e.target).get('password') } });
      setOff(false); load(); toast('Two-step sign-in is off');
    } catch (err) { setError(err.message); }
    setBusy(false);
  }
  function done() {
    setCodes(null);
    if (gate) window.location.reload();
  }

  if (s === null) return gate ? <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div> : null;
  if (s === false) return null;
  const head = (
    <div className="card-head"><div className="head-ico"><Icon name="shield" /></div><div className="grow"><h2>Two-step sign-in</h2>
      <span className="hint">After your password, TAG CRM asks for a 6-digit code from an app on your phone. Someone who learns your password still can’t get in.</span></div>
      {s.enabled && <span className="badge badge-green"><Icon name="check" size={11} />On</span>}</div>
  );

  let body;
  if (codes) {
    body = (
      <>
        <div className="notice success"><Icon name="check" /><div className="grow"><b>Save these recovery codes now.</b> If you lose your phone, type one of them instead of a code. Each works once. You won’t see them again.</div></div>
        <ul className="recovery-codes">{codes.map(c => <li key={c}><code>{c}</code></li>)}</ul>
        <div className="row-gap">
          <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(codes.join('\n')).then(() => toast('Copied'), () => toast('Couldn’t copy. Write them down instead.', true))}><Icon name="copy" />Copy</button>
          <button className="btn btn-sm" onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`TAG CRM recovery codes\n\n${codes.join('\n')}\n\nEach code works once.\n`], { type: 'text/plain' })); a.download = 'tag-crm-recovery-codes.txt'; a.click(); }}><Icon name="download" />Download</button>
          <button className="btn btn-primary btn-sm" onClick={done}>I’ve saved them</button>
        </div>
      </>
    );
  } else if (setup) {
    body = (
      <form method="post" className="stack" onSubmit={confirm}>
        <ol className="steps-list">
          <li>Install an authenticator app on your phone: <b>Google Authenticator</b>, <b>Microsoft Authenticator</b> or <b>Authy</b> (all free).</li>
          <li>In the app, tap <b>+</b> and scan this code.</li>
        </ol>
        <div className="totp-setup">
          <img src={setup.qr} alt="QR code to scan with your authenticator app" width={180} height={180} />
          <div className="grow"><span className="hint">Can’t scan? Type this key into the app instead:</span><code className="totp-key">{setup.secret}</code></div>
        </div>
        <div className="field"><label className="label" htmlFor="tf-code">3. Type the 6-digit code the app shows</label>
          <input id="tf-code" className="input code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={e => setCode(e.target.value)} placeholder="123456" required autoFocus /></div>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="row-gap"><button className="btn btn-primary" disabled={busy || code.replace(/\D/g, '').length !== 6}>{busy ? 'Checking…' : 'Switch on'}</button>
          {!gate && <button type="button" className="btn btn-ghost" onClick={() => setSetup(null)}>Cancel</button>}</div>
      </form>
    );
  } else if (!s.enabled) {
    body = (
      <>
        {s.required && <div className="notice warn"><Icon name="alert" /><div className="grow">Your company asks you to use two-step sign-in. It takes about a minute.</div></div>}
        <div><button className="btn btn-primary" disabled={busy} onClick={start}><Icon name="key" />Set up two-step sign-in</button></div>
      </>
    );
  } else if (off) {
    body = (
      <form method="post" className="stack" onSubmit={switchOff}>
        <div className="field"><label className="label" htmlFor="tf-pw">Your password, to switch it off</label>
          <input id="tf-pw" name="password" type="password" className="input" autoComplete="current-password" required autoFocus /></div>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="row-gap"><button className="btn btn-danger" disabled={busy}>Switch off</button><button type="button" className="btn btn-ghost" onClick={() => { setOff(false); setError(''); }}>Cancel</button></div>
      </form>
    );
  } else {
    body = (
      <>
        <p className="hint" style={{ margin: 0 }}>On since {new Date(s.enabledAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}. {s.recoveryLeft} recovery code{s.recoveryLeft === 1 ? '' : 's'} left.</p>
        <form method="post" className="inline-form" onSubmit={confirm}>
          <input className="input code-input" inputMode="numeric" maxLength={7} value={code} onChange={e => setCode(e.target.value)} placeholder="Code from your app" aria-label="Code from your app" />
          <button className="btn btn-sm" disabled={busy || code.replace(/\D/g, '').length !== 6}>Make new recovery codes</button>
        </form>
        {error && <p className="error-text" role="alert">{error}</p>}
        {!s.required && <div><button className="btn btn-ghost btn-sm danger-text" onClick={() => setOff(true)}>Switch off two-step sign-in</button></div>}
      </>
    );
  }
  return (
    <section className={'card settings-card' + (gate ? ' gate-card' : '')}>
      {head}
      <div className="card-pad stack">{body}</div>
    </section>
  );
}

// The screen shown instead of the app until two-step sign-in is set up, when the company requires it.
export function TwoFactorGate() {
  const user = useSession();
  return (
    <div className="gate-wrap">
      <div className="page-head"><div><div className="eyebrow">One more step</div><h1>Protect your account</h1>
        <p>{user.companyName} asks {user.role === 'owner' || user.role === 'admin' ? 'owners and admins' : 'everyone'} to use two-step sign-in. Set it up once, then carry on.</p></div></div>
      <TwoFactor gate />
      <p className="hint" style={{ marginTop: 14 }}>Not now? <button className="link-btn" onClick={async () => {
        await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
        window.location.assign('/login');
      }}>Sign out</button></p>
    </div>
  );
}

// Company sign-in rules: who must use two-step sign-in, and how strong passwords must be. Owners and admins.
export function SignInRules() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const load = () => api('/api/company/security').then(setD).catch(() => setD(false));
  useEffect(() => { load(); }, []);
  if (!d) return null;
  async function save(change) {
    try { await api('/api/company/security', { method: 'PATCH', body: change }); toast('Saved'); load(); } catch (e) { toast(e.message, true); }
  }
  const s = d.security;
  return (
    <section className="card settings-card">
      <div className="card-head"><div className="head-ico"><Icon name="lock" /></div><div><h2>Sign-in rules for your team</h2>
        <span className="hint">{d.withTwoFactor} of {d.people} {d.people === 1 ? 'person uses' : 'people use'} two-step sign-in.</span></div></div>
      <div className="card-pad stack">
        <div className="field"><label className="label" htmlFor="sr-2fa">Two-step sign-in</label>
          <select id="sr-2fa" className="select" value={s.require2fa} onChange={e => save({ require2fa: e.target.value })}>
            {TWO_FACTOR_RULES.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
          <small className="hint">{TWO_FACTOR_RULES.find(r => r.id === s.require2fa).hint} If someone loses their phone, reset it for them on the Team page.</small></div>
        <div className="field"><label className="label" htmlFor="sr-min">Passwords must be at least</label>
          <select id="sr-min" className="select" style={{ maxWidth: 220 }} value={s.passwordMin} onChange={e => save({ passwordMin: Number(e.target.value) })}>
            {PASSWORD_MINS.map(n => <option key={n} value={n}>{n} characters</option>)}
          </select></div>
        <label className="check-row"><input type="checkbox" checked={s.passwordMix} onChange={e => save({ passwordMix: e.target.checked })} /><span>Passwords must have both letters and numbers</span></label>
        <p className="hint" style={{ margin: 0 }}>Password rules apply the next time each person sets a password. Very common passwords (like “password123”) are always refused. After 10 wrong passwords, that email is locked for 15 minutes.</p>
      </div>
    </section>
  );
}
