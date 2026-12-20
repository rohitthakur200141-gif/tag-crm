'use client';
import { useEffect, useMemo, useState } from 'react';
import { makeT } from '@/lib/i18n/translate';
import Icon from '../components/icons';

// Confirms the email from the browser (not on page load by the server), so email
// link scanners that only fetch the page don't use the link up.
export default function Verify({ token, dict }) {
  const t = useMemo(() => makeT(dict), [dict]);
  const [state, setState] = useState({ busy: true });
  useEffect(() => {
    fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) })
      .then(async r => ({ ok: r.ok, data: await r.json().catch(() => ({})) }))
      .then(({ ok, data }) => setState(ok ? { done: true, email: data.email } : { error: t(data.error || 'Something went wrong.') }))
      .catch(() => setState({ error: t('Check your internet connection and open the link again.') }));
  }, [token]);

  return (
    <div className="verify-page">
      <div className="card verify-card rise">
        <img src="/brand/logo-full.png" alt="TAG · Taskaura Global" width={720} height={427} />
        {state.busy && <><span className="spinner" /><h1>{t('Confirming your email…')}</h1></>}
        {state.done && <>
          <span className="verify-ico ok"><Icon name="check" size={26} /></span>
          <h1>{t('Email verified')}</h1>
          <p>{state.email ? <><b>{state.email}</b> {t('is confirmed.')}</> : t('Your email is confirmed.')} {t('Password resets and account messages will come here.')}</p>
          <a className="btn btn-primary btn-lg" href="/">{t('Open TAG CRM')}</a>
        </>}
        {state.error && <>
          <span className="verify-ico bad"><Icon name="x" size={26} /></span>
          <h1>{t('Link not valid')}</h1>
          <p>{state.error}</p>
          <a className="btn btn-primary btn-lg" href="/">{t('Go to TAG CRM')}</a>
        </>}
      </div>
    </div>
  );
}
