// The booking form as an A4 page: company, buyers, unit, price breakdown, payment plan, partner and signatures.
import { amountInWords, inr } from '@/lib/invoicing';
import { bookingTotals } from '@/lib/realty-kinds';

const day = iso => (iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

export function BookingSheet({ booking: b, billing, logoUrl, schedule, rera }) {
  const t = bookingTotals(b.price);
  const u = b.unit ?? {};
  return (
    <article className="sheet booking-sheet">
      {b.status === 'cancelled' && <div className="sheet-stamp">Cancelled</div>}
      <header className="sheet-head">
        <div className="sheet-from">
          {logoUrl && <img src={logoUrl} alt="" className="sheet-logo" />}
          <div><strong>{billing.legalName}</strong>{billing.address && <p>{billing.address}</p>}
            <p>{[billing.phone, billing.email].filter(Boolean).join(' · ')}</p>{billing.gstin && <p>GSTIN <b>{billing.gstin}</b></p>}</div>
        </div>
        <div className="sheet-title"><h1>Booking Form</h1><p><span>No.</span> <b>{b.number}</b></p><p><span>Date</span> {day(b.bookingDate)}</p></div>
      </header>

      <h3 className="sheet-h">Unit</h3>
      <table className="sheet-kv"><tbody>
        <tr><th>Project</th><td>{u.project}{rera ? ` (RERA ${rera})` : ''}</td><th>Unit</th><td><b>{u.name}</b></td></tr>
        <tr><th>Type</th><td>{u.kind || '–'}</td><th>Floor</th><td>{u.floor === 0 ? 'Ground' : u.floor ?? '–'}</td></tr>
        <tr><th>Carpet area</th><td>{u.carpet ? `${Number(u.carpet).toLocaleString('en-IN')} sq ft` : '–'}</td><th>Facing</th><td>{u.facing || '–'}</td></tr>
      </tbody></table>

      <h3 className="sheet-h">{b.buyers.length > 1 ? 'Buyers' : 'Buyer'}</h3>
      <table className="sheet-items"><thead><tr><th>#</th><th>Name</th><th>Phone / email</th><th>PAN</th><th>Address</th></tr></thead>
        <tbody>{b.buyers.map((x, i) => <tr key={i}><td>{i + 1}</td><td><b>{x.name}</b>{x.relation ? <small> ({x.relation})</small> : null}</td><td>{[x.phone, x.email].filter(Boolean).join(' · ')}</td><td>{x.pan}</td><td>{x.address}</td></tr>)}</tbody></table>

      <div className="sheet-bottom">
        <div className="sheet-tax">
          <h3 className="sheet-h">Price</h3>
          <table><tbody>
            {t.parts.map(p => <tr key={p.key}><td>{p.label}</td><td className="r">{inr(p.amount)}</td></tr>)}
            <tr><td><b>Agreement value</b></td><td className="r"><b>{inr(t.agreement)}</b></td></tr>
            <tr><td>GST {t.gstPct}%</td><td className="r">{inr(t.gst)}</td></tr>
          </tbody></table>
          <p className="sheet-words"><small>Total in words</small>{amountInWords(t.total)}</p>
          {t.government > 0 && <p className="sheet-words"><small>Paid by the buyer to the government (estimate, not included above)</small>{[t.stamp > 0 && `Stamp duty ${inr(t.stamp)}`, t.registration > 0 && `Registration ${inr(t.registration)}`].filter(Boolean).join(' · ')}</p>}
        </div>
        <dl className="sheet-totals">
          <div><dt>Agreement value</dt><dd>{inr(t.agreement)}</dd></div>
          <div><dt>GST</dt><dd>{inr(t.gst)}</dd></div>
          <div className="grand"><dt>Total</dt><dd>{inr(t.total)}</dd></div>
          {schedule?.received > 0 && <><div><dt>Received so far</dt><dd>{inr(schedule.received)}</dd></div><div className="grand"><dt>Balance</dt><dd>{inr(Math.max(0, t.total - schedule.received))}</dd></div></>}
        </dl>
      </div>

      {schedule?.instalments?.length > 0 && <>
        <h3 className="sheet-h">Payment plan</h3>
        <table className="sheet-items"><thead><tr><th>#</th><th>Payment</th><th>Due</th><th className="r">%</th><th className="r">Amount</th><th className="r">Received</th></tr></thead>
          <tbody>{schedule.instalments.map((i, n) => <tr key={i.id}><td>{n + 1}</td><td>{i.name}</td><td>{day(i.dueDate)}</td><td className="r">{t.total ? Math.round((i.amount / t.total) * 1000) / 10 : 0}%</td><td className="r">{inr(i.amount)}</td><td className="r">{i.paid ? inr(i.paid) : '–'}</td></tr>)}</tbody></table>
      </>}

      {(b.partnerName || b.notes) && (
        <div className="sheet-notes">
          {b.partnerName && <div><small>Channel partner</small><p>{b.partnerName}{b.partnerFirm ? `, ${b.partnerFirm}` : ''}</p></div>}
          {b.notes && <div><small>Special terms</small><p>{b.notes}</p></div>}
        </div>
      )}
      {billing.terms && <div className="sheet-notes"><div><small>Terms</small><p>{billing.terms}</p></div></div>}
      <footer className="sheet-foot booking-signs">
        {b.buyers.map((x, i) => <div key={i} className="sheet-sign"><span>{x.name}</span><span className="line">{i === 0 ? 'Buyer' : 'Co-applicant'}</span></div>)}
        <div className="sheet-sign"><span>For {billing.legalName}</span><span className="line">Authorised signatory</span></div>
      </footer>
      <p className="sheet-made">Made with TAG CRM</p>
    </article>
  );
}
