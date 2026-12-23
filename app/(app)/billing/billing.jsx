'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import PlanCards from '../../components/plan-cards';
import { Modal, api, isAdmin, rupees, useSession, useToast } from '../../components/ui';
import { PLANS } from '@/lib/plans';

function loadRazorpay() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('The payment window could not load. Check your connection and try again.'));
    document.head.append(s);
  });
}

export default function Billing() {
  const user = useSession();
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(null);
  const [testOrder, setTestOrder] = useState(null);
  const [error, setError] = useState('');

  const [dateText, setDateText] = useState('');
  useEffect(() => { api('/api/billing').then(setInfo).catch(e => setError(e.message)); }, []);
  // Formatted in the browser so the date matches the viewer's language and time zone.
  const expiresAt = info?.access?.expiresAt ?? user.access.expiresAt;
  useEffect(() => { setDateText(new Date(expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })); }, [expiresAt]);

  if (!isAdmin(user)) {
    return <div className="card card-pad"><h2>Plan & billing</h2><p className="hint" style={{ marginTop: 8 }}>Only the account owner and admins can manage the plan.</p></div>;
  }

  const access = info?.access ?? user.access;

  async function confirm(body) {
    await api('/api/billing/confirm', { method: 'POST', body });
    toast('Plan activated. Thank you!');
    setTimeout(() => window.location.reload(), 900);
  }

  // The payment window closed. If money was taken anyway (a UPI app, a lost connection), the server finds out from
  // Razorpay. Look a few times, as a payment can take a moment to settle.
  async function settle() {
    const before = access.expiresAt;
    for (const wait of [1500, 6000, 10000]) {
      await new Promise(r => setTimeout(r, wait));
      const next = await api('/api/billing').catch(() => null);
      if (!next) continue;
      setInfo(next);
      if (next.access.expiresAt !== before) {
        toast('Payment received. Your plan is active.');
        setTimeout(() => window.location.reload(), 900);
        return;
      }
    }
  }

  async function choose(plan, seats, period) {
    setError('');
    setBusy(plan);
    try {
      const order = await api('/api/billing/checkout', { method: 'POST', body: { plan, seats, period } });
      if (order.provider === 'test') { setTestOrder(order); return; }
      await loadRazorpay();
      const checkout = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'TAG CRM',
        description: order.description,
        prefill: order.prefill,
        theme: { color: '#155baa' },
        handler: response => confirm({ orderId: response.razorpay_order_id, paymentId: response.razorpay_payment_id, signature: response.razorpay_signature })
          .catch(e => { setError(`${e.message} If money was taken, your plan will start by itself in a few minutes. Please don’t pay again.`); settle(); }),
        modal: { ondismiss: () => { setBusy(null); settle(); } },
      });
      checkout.on('payment.failed', r => setError(r.error?.description || 'The payment did not go through.'));
      checkout.open();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(b => (b === plan ? null : b));
    }
  }

  const ends = dateText;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Plan & billing</div>
          <h1>Pick the plan that fits your calling</h1>
          <p>Start with Calling for one person. Move to Team when you add callers. Change any time.</p>
        </div>
      </div>

      <div className="card card-pad current-plan" style={{ marginBottom: 22 }}>
        <span className="ico ico-brand" style={{ width: 56, height: 56, borderRadius: 16, display: 'grid', placeItems: 'center' }}><Icon name={access.active ? 'shield' : 'lock'} size={26} /></span>
        <div className="grow">
          <span className={'badge ' + (access.active ? 'badge-brand' : 'badge-amber')}>{access.active ? 'Active' : 'Ended'}</span>
          <h2>{access.planName}</h2>
          <p className="hint">
            {access.active ? `${access.plan === 'trial' ? 'Trial ends' : 'Paid until'} ${ends} · ${access.daysLeft} day${access.daysLeft === 1 ? '' : 's'} left` : `Ended on ${ends}`}
            {info && ` · ${info.users} of ${access.seats} user${access.seats === 1 ? '' : 's'}`}
          </p>
        </div>
        {info?.checkout === 'test' && <span className="badge badge-amber"><Icon name="info" size={12} />Test mode · no real charges</span>}
      </div>

      {error && <div className="notice danger" style={{ marginBottom: 18 }}><Icon name="alert" /><div className="grow">{error}</div></div>}

      <PlanCards onChoose={choose} current={access} company={user.companyName} minSeats={Math.max(2, info?.users ?? 2)} busy={busy} />

      {info?.payments?.length > 0 && (
        <div className="card" style={{ marginTop: 26 }}>
          <div className="card-head"><h2>Payment history</h2></div>
          <div className="table-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="grid">
              <thead><tr><th>Date</th><th>Plan</th><th>Users</th><th>Period</th><th>Amount</th></tr></thead>
              <tbody>
                {info.payments.map(p => (
                  <tr key={p.id}>
                    <td>{new Date(p.paidAt).toLocaleDateString()}</td>
                    <td>{PLANS[p.plan]?.name ?? p.plan}{p.provider === 'test' && <span className="hint"> (test)</span>}</td>
                    <td>{p.seats}</td>
                    <td>{p.period === 'year' ? 'Yearly' : 'Monthly'}</td>
                    <td className="num">{rupees(p.amountPaise / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="hint" style={{ marginTop: 22, textAlign: 'center' }}>Prices in Indian rupees. Secure payments by Razorpay (UPI, cards, net banking).</p>

      {testOrder && (
        <Modal title="Test checkout" onClose={() => { setTestOrder(null); setBusy(null); }}>
          <p className="hint">Payments aren't connected yet, so this activates the plan without charging anything. Real customers will see the Razorpay payment window here.</p>
          <div className="summary" style={{ marginTop: 16 }}>
            <div style={{ flex: 1 }}><small>{testOrder.description}</small><b>{rupees(testOrder.amountPaise / 100)}</b></div>
          </div>
          <div className="row">
            <button className="btn" onClick={() => { setTestOrder(null); setBusy(null); }}>Cancel</button>
            <button className="btn btn-primary" onClick={() => confirm({ orderId: testOrder.orderId }).catch(e => { setError(e.message); setTestOrder(null); setBusy(null); })}>
              <Icon name="check" />Activate (test)
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
