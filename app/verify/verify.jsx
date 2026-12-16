'use client';
import { useEffect, useState } from 'react';
import Icon from '../components/icons';

// Confirms the email from the browser (not on page load by the server), so email
// link scanners that only fetch the page don't use the link up.
export default function Verify({ token }) {
  const [state, setState] = useState({ busy: true });
  useEffect(() => {
    fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) })
      .then(async r => ({ ok: r.ok, data: await r.json().catch(() => ({})) }))
      .then(({ ok, data }) => setState(ok ? { done: true, email: data.email } : { error: data.error || 'Something went wrong.' }))
      .catch(() => setState({ error: 'Check your internet connection and open the link again.' }));
  }, [token]);

  return (
    <div className="verify-page">
      <div className="card verify-card rise">
        <img src="/brand/logo-full.png" alt="TAG · Taskaura Global" width={720} height={427} />
        {state.busy && <><span className="spinner" /><h1>Confirming your email…</h1></>}
        {state.done && <>
          <span className="verify-ico ok"><Icon name="check" size={26} /></span>
          <h1>Email verified</h1>
          <p>{state.email ? <><b>{state.email}</b> is confirmed.</> : 'Your email is confirmed.'} Password resets and account messages will come here.</p>
          <a className="btn btn-primary btn-lg" href="/">Open TAG CRM</a>
        </>}
        {state.error && <>
          <span className="verify-ico bad"><Icon name="x" size={26} /></span>
          <h1>Link not valid</h1>
          <p>{state.error}</p>
          <a className="btn btn-primary btn-lg" href="/">Go to TAG CRM</a>
        </>}
      </div>
    </div>
  );
}
