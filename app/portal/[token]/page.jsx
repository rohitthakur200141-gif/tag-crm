import { notFound } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { logPortal, portalByToken, portalData, portalEmailHint, portalUnlocked } from '@/lib/portal';
import { money } from '@/lib/deals';
import Icon from '../../components/icons';
import { CodeGate, SupportForm } from './portal-ui';

// The customer's own page for one deal: what they bought, payments, receipts, quotes and invoices, documents,
// appointments and support. No sign-in: the long random link is the key (optionally plus an emailed code).
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { token } = await params;
  const portal = await portalByToken(token);
  return { title: portal ? `Your account · ${portal.companyName}` : 'Link not found', robots: { index: false, follow: false } };
}

const waNumber = phone => { let d = String(phone).replace(/\D/g, ''); if (d.length === 10) d = '91' + d; return d; };
const STATE = { paid: ['Paid', 'paid'], part: ['Part paid', 'part'], due: ['Upcoming', 'due'], overdue: ['Overdue', 'overdue'] };
const TICKET = { open: 'Received', in_progress: 'Being worked on', waiting: 'Waiting for you', closed: 'Done' };
const DOC = { sent: 'Waiting for your reply', accepted: 'Accepted', rejected: 'Declined', issued: 'Issued' };
const VISIT = { scheduled: 'Booked', done: 'Done', no_show: 'Missed' };

export default async function Portal({ params }) {
  const { token } = await params;
  const portal = await portalByToken(token);
  if (!portal) {
    return (
      <main className="pp pp-ended"><div className="pp-card"><h1>This link isn’t active</h1>
        <p>It may have been switched off or replaced. Please ask your contact for a new link.</p></div></main>
    );
  }
  const brand = <span className="pp-brand">{portal.companyName}</span>;
  if (!(await portalUnlocked(portal))) {
    return (
      <main className="pp">
        <header className="pp-top">{brand}</header>
        <div className="pp-wrap"><CodeGate token={token} name={portal.leadName?.split(' ')[0]} emailHint={portalEmailHint(portal)} /></div>
      </main>
    );
  }
  // The company's own team opening the link isn't counted as the customer.
  const viewer = await currentUser().catch(() => null);
  if (viewer?.companyId !== portal.companyId) await logPortal(portal, 'open');
  const data = await portalData(portal);
  const zone = portal.zone || 'Asia/Kolkata';
  const day = iso => new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...(iso.length === 10 ? {} : { timeZone: zone }) });
  const when = iso => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone });
  const { schedule: s, terms } = data;
  const balance = Math.max(0, (s.planned || data.booking?.total || 0) - s.received);
  const first = data.customer.name?.split(' ')[0];
  const contact = data.contact;
  const upcoming = data.visits.filter(v => v.status === 'scheduled' && new Date(v.scheduledAt) > new Date());
  const past = data.visits.filter(v => !upcoming.includes(v)).slice(0, 3);

  return (
    <main className="pp portal">
      <header className="pp-top">
        <span className="pp-brand">{data.company.hasLogo && <img src={`/portal/${token}/logo`} alt="" />}{data.company.name}</span>
        {contact?.phone && <a className="pp-top-call" href={`tel:${contact.phone}`}><Icon name="phone" size={16} />Call</a>}
      </header>
      <div className="pp-wrap">
        <section className="portal-hello">
          <span className="pp-for">Your account</span>
          <h1>Hello{first ? `, ${first}` : ''}</h1>
          <p>{data.booking ? `${data.booking.projectName ?? ''} ${data.booking.unit?.name ?? ''}`.trim() || data.deal.title : data.deal.title}</p>
        </section>

        <div className="pp-facts">
          <div><small>{data.booking ? 'Booking value' : 'Total'}</small><strong>{money(data.booking?.total || s.planned || data.deal.value)}</strong></div>
          <div><small>Paid so far</small><strong>{money(s.received)}</strong></div>
          <div><small>{s.overdue > 0 ? 'Overdue now' : 'Balance'}</small><strong className={s.overdue > 0 ? 'portal-red' : ''}>{money(s.overdue > 0 ? s.overdue : balance)}</strong></div>
        </div>

        {data.booking && (
          <section className="pp-sec">
            <h2>Your booking</h2>
            <div className="pp-file">
              <span className="pp-file-ic"><Icon name="building" /></span>
              <span className="grow"><strong>{[data.booking.projectName, data.booking.unit?.name].filter(Boolean).join(' · ')}</strong>
                <small>{[data.booking.unit?.kind, data.booking.unit?.carpet && `${data.booking.unit.carpet} sq ft carpet`, `Booking ${data.booking.number}`, `booked ${day(data.booking.bookingDate)}`].filter(Boolean).join(' · ')}</small></span>
              <a className="pp-btn ghost" href={`/portal/${token}/booking`}><Icon name="file" />Booking form</a>
            </div>
          </section>
        )}

        {s.instalments.length > 0 && (
          <section className="pp-sec">
            <h2>Payment schedule</h2>
            <ul className="portal-list">
              {s.instalments.map(i => (
                <li key={i.id}>
                  <span className="grow"><strong>{i.name}</strong><small>Due {day(i.dueDate)}{i.paid > 0 && i.state !== 'paid' ? ` · ${money(i.paid)} paid` : ''}</small></span>
                  <span className="portal-amt">{money(i.amount)}</span>
                  <span className={'portal-pill ' + STATE[i.state][1]}>{STATE[i.state][0]}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {s.payments.length > 0 && (
          <section className="pp-sec">
            <h2>Payments and receipts</h2>
            <ul className="portal-list">
              {s.payments.map(p => (
                <li key={p.id}>
                  <span className="grow"><strong>{money(p.amount)}</strong><small>{[day(p.paidOn), p.mode, p.instalmentName].filter(Boolean).join(' · ')}</small></span>
                  <a className="pp-btn ghost" href={`/portal/${token}/receipt/${p.id}`}><Icon name="download" />Receipt{p.receiptNumber ? ` ${p.receiptNumber.split('/').pop()}` : ''}</a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data.documents.length > 0 && (
          <section className="pp-sec">
            <h2>Quotations and invoices</h2>
            <ul className="portal-list">
              {data.documents.map(d => (
                <li key={d.id}>
                  <span className="grow"><strong>{d.kind === 'quote' ? 'Quotation' : 'Invoice'} {d.number}</strong>
                    <small>{[day(d.issueDate), money(d.total), d.dueDate && d.kind === 'invoice' && `due ${day(d.dueDate)}`].filter(Boolean).join(' · ')}</small></span>
                  <span className={'portal-pill ' + (d.status === 'sent' ? 'due' : d.status === 'rejected' ? 'overdue' : 'paid')}>{DOC[d.status] ?? d.status}</span>
                  <a className="pp-btn ghost" href={`/d/${d.token}`}>{d.kind === 'quote' && d.status === 'sent' ? 'Review' : 'Open'}</a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data.files.length > 0 && (
          <section className="pp-sec">
            <h2>Documents</h2>
            <div className="pp-files">
              {data.files.map(f => (
                <div key={f.id} className="pp-file">
                  <span className="pp-file-ic"><Icon name={f.mime?.startsWith('image/') ? 'image' : 'file'} /></span>
                  <span className="grow"><strong>{f.name}</strong><small>{f.kind} · {Math.ceil(f.size / 1024)} KB</small></span>
                  <a className="pp-btn ghost" href={`/portal/${token}/file/${f.id}`} target="_blank" rel="noopener noreferrer">Open</a>
                </div>
              ))}
            </div>
          </section>
        )}

        {(upcoming.length > 0 || past.length > 0) && (
          <section className="pp-sec">
            <h2>{terms.Meetings}</h2>
            <ul className="portal-list">
              {[...upcoming, ...past].map(v => (
                <li key={v.id}>
                  <span className="grow"><strong>{when(v.scheduledAt)}</strong>
                    <small>{[v.projectName, v.hostName && `with ${v.hostName}`, v.pickup && v.status === 'scheduled' && `pickup from ${v.pickupAddress}`].filter(Boolean).join(' · ')}</small></span>
                  <span className={'portal-pill ' + (v.status === 'done' ? 'paid' : v.status === 'no_show' ? 'overdue' : 'due')}>{VISIT[v.status] ?? v.status}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="pp-sec">
          <h2>Need help?</h2>
          {data.tickets.length > 0 && (
            <ul className="portal-list" style={{ marginBottom: 12 }}>
              {data.tickets.map(t => (
                <li key={t.id}>
                  <span className="grow"><strong>#{t.number} {t.subject}</strong><small>Sent {day(t.createdAt)}{t.closedAt ? ` · done ${day(t.closedAt)}` : ''}</small></span>
                  <span className={'portal-pill ' + (t.status === 'closed' ? 'paid' : t.status === 'waiting' ? 'overdue' : 'due')}>{TICKET[t.status] ?? t.status}</span>
                </li>
              ))}
            </ul>
          )}
          <SupportForm token={token} />
        </section>

        {contact && (
          <section className="pp-sec">
            <div className="pp-agent portal-contact">
              <div><small>Your contact</small><strong>{contact.name}</strong><span>{data.company.name}</span></div>
              <div className="row-gap">
                {contact.phone && <a className="pp-btn wa" href={`https://wa.me/${waNumber(contact.phone)}?text=${encodeURIComponent(`Hi ${contact.name.split(' ')[0]}, this is ${data.customer.name}.`)}`}><Icon name="whatsapp" />WhatsApp</a>}
                {contact.phone && <a className="pp-btn ghost" href={`tel:${contact.phone}`}><Icon name="phone" />Call</a>}
              </div>
            </div>
          </section>
        )}
        <p className="portal-foot">This page is private to you. Don’t forward the link. · {data.company.name}</p>
      </div>
    </main>
  );
}
