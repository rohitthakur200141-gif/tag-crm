'use client';
import { useEffect, useRef, useState } from 'react';

// Works without JavaScript too: the form posts straight to the intake address and shows a thank-you page.
export default function FormClient({ token, fields, button, notice }) {
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const page = useRef('');
  useEffect(() => {
    // Pass the page's UTM tags along, so you can see which campaign each lead came from.
    const q = new URLSearchParams(location.search);
    page.current = document.referrer;
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) {
      const el = document.querySelector(`input[name="${k}"]`);
      if (el && q.get(k)) el.value = q.get(k);
    }
  }, []);

  async function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (!/\d{7,}/.test(String(data.phone).replace(/\D/g, ''))) { setError('Please enter a valid phone number.'); return; }
    if (!data.consent) { setError('Please tick the box to agree to be contacted.'); return; }
    setState('sending'); setError('');
    try {
      const r = await fetch(`/api/in/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...data, page: page.current || undefined }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error || 'Could not send. Please try again.'); setState('idle'); return; }
      setDone(j.result === 'duplicate' ? 'Thanks! We already have your details and will call you soon.' : 'Thank you! We’ll call you soon.');
      setState('done');
      window.parent?.postMessage({ type: 'tag-form-sent' }, '*');
    } catch { setError('Could not send. Check your internet and try again.'); setState('idle'); }
  }

  if (state === 'done') return <div className="ef-done"><span>✓</span><p>{done}</p></div>;
  return (
    <form className="ef-form" method="post" action={`/api/in/${token}`} onSubmit={submit} noValidate>
      <label>Your name<input name="name" autoComplete="name" required maxLength={120} /></label>
      <label>Phone number<input name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={20} placeholder="98765 43210" /></label>
      {fields.map(f => (
        <label key={f.name}>{f.label}{f.required ? '' : <small> (optional)</small>}
          {f.type === 'textarea' ? <textarea name={f.name} rows={3} maxLength={500} />
            : f.type === 'select' ? <select name={f.name} defaultValue=""><option value="">Choose…</option>{f.options?.map(o => <option key={o}>{o}</option>)}</select>
            : <input name={f.name} type={f.type} required={f.required} maxLength={200} />}
        </label>
      ))}
      {['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].map(k => <input key={k} type="hidden" name={k} />)}
      <label className="ef-consent"><input type="checkbox" name="consent" value="yes" required /><span>{notice}</span></label>
      <input className="ef-hp" name="_hp" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      {error && <p className="ef-error" role="alert">{error}</p>}
      <button type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : button}</button>
    </form>
  );
}
