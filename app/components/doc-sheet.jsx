// A quotation, tax invoice or payment receipt laid out as an A4 page. Used by the in-app print view and
// by the customer's link; "Print / Save as PDF" in the browser turns it into a PDF.
import { amountInWords, computeTotals, inr, stateName } from '@/lib/invoicing';

const day = iso => (iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const num = n => (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

function From({ billing, logoUrl }) {
  return (
    <div className="sheet-from">
      {logoUrl && <img src={logoUrl} alt="" className="sheet-logo" />}
      <div>
        <strong>{billing.legalName}</strong>
        {billing.address && <p>{billing.address}</p>}
        <p>{[billing.state && stateName(billing.state), billing.phone, billing.email].filter(Boolean).join(' · ')}</p>
        {billing.gstin && <p>GSTIN <b>{billing.gstin}</b>{billing.pan ? ` · PAN ${billing.pan}` : ''}</p>}
      </div>
    </div>
  );
}

function To({ customer, label = 'Bill to' }) {
  return (
    <div className="sheet-to">
      <small>{label}</small>
      <strong>{customer.name}</strong>
      {customer.address && <p>{customer.address}</p>}
      <p>{[customer.phone, customer.email].filter(Boolean).join(' · ')}</p>
      {customer.gstin && <p>GSTIN <b>{customer.gstin}</b></p>}
      {customer.state && <p>Place of supply: {stateName(customer.state)} ({customer.state})</p>}
    </div>
  );
}

export function DocSheet({ doc, billing, logoUrl }) {
  const t = computeTotals(doc.items, { intra: doc.totals?.intra !== false });
  const invoice = doc.kind === 'invoice';
  const title = invoice ? (billing.gstin ? 'Tax Invoice' : 'Invoice') : 'Quotation';
  return (
    <article className="sheet">
      {doc.status === 'cancelled' && <div className="sheet-stamp">Cancelled</div>}
      {invoice && doc.status === 'draft' && <div className="sheet-stamp draft">Draft</div>}
      <header className="sheet-head">
        <From billing={billing} logoUrl={logoUrl} />
        <div className="sheet-title">
          <h1>{title}</h1>
          <p><span>No.</span> <b>{doc.number ?? 'Not issued yet'}</b></p>
          <p><span>Date</span> {day(doc.issueDate)}</p>
          {doc.dueDate && <p><span>{invoice ? 'Due by' : 'Valid until'}</span> {day(doc.dueDate)}</p>}
        </div>
      </header>
      <To customer={doc.customer} label={invoice ? 'Bill to' : 'Prepared for'} />
      <table className="sheet-items doc-items">
        <thead><tr><th>#</th><th>Item</th><th>HSN/SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Disc.</th><th className="r">Taxable</th><th className="r">GST</th><th className="r">Amount</th></tr></thead>
        <tbody>
          {t.lines.map((l, i) => (
            <tr key={i}><td>{i + 1}</td><td>{l.name}{(l.hsn || l.discount > 0) && <small className="doc-more">{[l.hsn && `HSN/SAC ${l.hsn}`, l.discount > 0 && `${l.discount}% off`].filter(Boolean).join(' · ')}</small>}</td><td>{l.hsn}</td><td className="r">{num(l.qty)}{l.unit ? ` ${l.unit}` : ''}</td><td className="r">{num(l.rate)}</td>
              <td className="r">{l.discount ? `${l.discount}%` : '–'}</td><td className="r">{num(l.taxable)}</td><td className="r">{l.gst}%</td><td className="r">{num(l.amount)}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="sheet-bottom">
        <div className="sheet-tax">
          {t.tax > 0 && (
            <table>
              <thead><tr><th>GST</th><th className="r">Taxable</th>{t.intra ? <><th className="r">CGST</th><th className="r">SGST</th></> : <th className="r">IGST</th>}</tr></thead>
              <tbody>{t.byRate.filter(r => r.rate).map(r => (
                <tr key={r.rate}><td>{r.rate}%</td><td className="r">{num(r.taxable)}</td>{t.intra ? <><td className="r">{num(r.cgst)}</td><td className="r">{num(r.sgst)}</td></> : <td className="r">{num(r.igst)}</td>}</tr>
              ))}</tbody>
            </table>
          )}
          <p className="sheet-words"><small>Amount in words</small>{amountInWords(t.total)}</p>
        </div>
        <dl className="sheet-totals">
          <div><dt>Total before tax</dt><dd>{inr(t.taxable)}</dd></div>
          {t.discount > 0 && <div><dt>Discount given</dt><dd>{inr(t.discount)}</dd></div>}
          {t.intra ? <><div><dt>CGST</dt><dd>{inr(t.cgst)}</dd></div><div><dt>SGST</dt><dd>{inr(t.sgst)}</dd></div></> : <div><dt>IGST</dt><dd>{inr(t.igst)}</dd></div>}
          {t.roundOff !== 0 && <div><dt>Round off</dt><dd>{inr(t.roundOff)}</dd></div>}
          <div className="grand"><dt>Total</dt><dd>{inr(t.total)}</dd></div>
          {invoice && doc.paid > 0 && <><div><dt>Received</dt><dd>{inr(doc.paid)}</dd></div><div className="grand"><dt>Balance due</dt><dd>{inr(Math.max(0, t.total - doc.paid))}</dd></div></>}
        </dl>
      </div>
      {(doc.notes || doc.terms) && (
        <div className="sheet-notes">
          {doc.notes && <div><small>Notes</small><p>{doc.notes}</p></div>}
          {doc.terms && <div><small>Terms</small><p>{doc.terms}</p></div>}
        </div>
      )}
      <footer className="sheet-foot">
        {(billing.accountNumber || billing.upi) && (
          <div className="sheet-bank"><small>Pay to</small>
            {billing.accountNumber && <p>{billing.accountName || billing.legalName} · A/c {billing.accountNumber} · IFSC {billing.ifsc}{billing.bankName ? ` · ${billing.bankName}` : ''}{billing.branch ? `, ${billing.branch}` : ''}</p>}
            {billing.upi && <p>UPI: <b>{billing.upi}</b></p>}
          </div>
        )}
        <div className="sheet-sign"><span>For {billing.legalName}</span><span className="line">Authorised signatory</span></div>
      </footer>
      <p className="sheet-made">{invoice && !billing.gstin ? 'Not registered under GST. ' : ''}Made with TAG CRM</p>
    </article>
  );
}

export function ReceiptSheet({ payment, deal, billing, logoUrl }) {
  return (
    <article className="sheet receipt">
      <header className="sheet-head">
        <From billing={billing} logoUrl={logoUrl} />
        <div className="sheet-title"><h1>Payment Receipt</h1><p><span>No.</span> <b>{payment.receiptNumber}</b></p><p><span>Date</span> {day(payment.paidOn)}</p></div>
      </header>
      <div className="receipt-body">
        <p>Received with thanks from <b>{payment.customerName}</b> the sum of <b>{inr(payment.amount)}</b> ({amountInWords(payment.amount)})
          by <b>{payment.mode}</b>{payment.reference ? <> (ref. <b>{payment.reference}</b>)</> : null}
          {payment.instalmentName ? <> towards <b>{payment.instalmentName}</b></> : null}{payment.invoiceNumber ? <> against invoice <b>{payment.invoiceNumber}</b></> : null} for <b>{deal.title}</b>.</p>
        {payment.note && <p className="hint">{payment.note}</p>}
      </div>
      <footer className="sheet-foot"><div /><div className="sheet-sign"><span>For {billing.legalName}</span><span className="line">Authorised signatory</span></div></footer>
      <p className="sheet-made">Made with TAG CRM</p>
    </article>
  );
}
