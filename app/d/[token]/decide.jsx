'use client';
import { useState } from 'react';

// Accept or decline a quotation from its link.
export default function Decide({ token }) {
  const [state, setState] = useState('');
  const [busy, setBusy] = useState(false);
  async function decide(decision) {
    setBusy(true);
    const r = await fetch(`/api/d/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }) });
    const d = await r.json().catch(() => ({}));
    setState(r.ok ? (decision === 'accepted' ? 'Thank you! We’ve let the team know you accepted.' : 'Thanks for letting us know.') : d.error || 'Something went wrong.');
    setBusy(false);
  }
  if (state) return <div className="decide-done">{state}</div>;
  return (
    <div className="decide">
      <span>Happy with this quotation?</span>
      <button className="btn t-red" disabled={busy} onClick={() => decide('rejected')}>Decline</button>
      <button className="btn full t-green" disabled={busy} onClick={() => decide('accepted')}>Accept quotation</button>
    </div>
  );
}
