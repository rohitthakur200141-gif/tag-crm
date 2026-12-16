'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { api, useToast } from '../../components/ui';
import { GST_STATES } from '@/lib/invoicing';

const FIELDS = [
  ['legalName', 'Legal name', 'As on your GST registration'], ['gstin', 'GSTIN', 'Leave empty if not registered'], ['pan', 'PAN', ''],
  ['phone', 'Phone', ''], ['email', 'Email', ''], ['bankName', 'Bank', ''], ['accountName', 'Account name', ''], ['accountNumber', 'Account number', ''],
  ['ifsc', 'IFSC', ''], ['branch', 'Branch', ''], ['upi', 'UPI ID', 'e.g. sunrisehomes@hdfcbank'],
  ['quotePrefix', 'Quotation numbers start with', 'QT'], ['invoicePrefix', 'Invoice numbers start with', 'INV'], ['receiptPrefix', 'Receipt numbers start with', 'RC'],
];

// The company details printed on quotations, invoices and receipts. Owners and admins.
export default function BillingDetails() {
  const toast = useToast();
  const [b, setB] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/company/billing').then(d => setB(d.billing)).catch(() => setB(false)); }, []);
  if (!b) return null;
  const set = (k, v) => setB(x => ({ ...x, [k]: v }));
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api('/api/company/billing', { method: 'PUT', body: b }); setB(r.billing); toast('Billing details saved'); } catch (err) { toast(err.message, true); }
    setBusy(false);
  }
  return (
    <section className="card settings-card channels-card">
      <div className="card-head"><div className="head-ico"><Icon name="file" /></div><div><h2>Billing details</h2>
        <span className="hint">Printed on quotations, invoices and receipts. Your logo comes from Company above.</span></div></div>
      <form method="post" className="card-pad" onSubmit={save}>
        <div className="form-grid billing-grid">
          {FIELDS.slice(0, 5).map(([k, l, h]) => <Field key={k} k={k} label={l} hint={h} value={b[k] ?? ''} set={set} />)}
          <div className="field"><label className="label" htmlFor="bd-state">State</label>
            <select id="bd-state" className="select" value={b.state ?? ''} onChange={e => set('state', e.target.value)}><option value="">Choose…</option>{GST_STATES.map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}</select>
            <small className="hint">Decides CGST + SGST or IGST.</small></div>
          <div className="full field"><label className="label" htmlFor="bd-address">Address</label><textarea id="bd-address" className="textarea" rows={2} value={b.address ?? ''} onChange={e => set('address', e.target.value)} /></div>
          {FIELDS.slice(5).map(([k, l, h]) => <Field key={k} k={k} label={l} hint={h} value={b[k] ?? ''} set={set} />)}
          <div className="full field"><label className="label" htmlFor="bd-terms">Standard terms</label><textarea id="bd-terms" className="textarea" rows={3} value={b.terms ?? ''} onChange={e => set('terms', e.target.value)} placeholder="e.g. Prices valid for 15 days. 10% booking amount. Stamp duty and registration extra." /></div>
        </div>
        <button className="btn btn-primary" disabled={busy} style={{ marginTop: 14 }}>{busy ? 'Saving…' : 'Save billing details'}</button>
      </form>
    </section>
  );
}

function Field({ k, label, hint, value, set }) {
  return (
    <div className="field"><label className="label" htmlFor={'bd-' + k}>{label}</label>
      <input id={'bd-' + k} className="input" value={value} onChange={e => set(k, e.target.value)} placeholder={hint && /^[A-Z]+$/.test(hint) ? hint : ''} />
      {hint && !/^[A-Z]+$/.test(hint) && <small className="hint">{hint}</small>}</div>
  );
}
