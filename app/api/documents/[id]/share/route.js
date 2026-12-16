import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { siteUrl } from '@/lib/site';
import { findDoc, newDocToken } from '@/lib/after-sale';
import { leadForSending, sendToLead } from '@/lib/messaging';
import { mayEdit } from '@/lib/sales';
import { inr } from '@/lib/invoicing';
import { audit } from '@/lib/audit';

// POST { channel: 'whatsapp' | 'email' }: send the customer a link to the quotation or invoice.
// WhatsApp opens your own WhatsApp with the message ready (or goes through WhatsApp Business when connected and inside 24 hours).
// A draft quote becomes "sent". Draft invoices must be issued first.
export const POST = route(async ({ request, user, params }) => {
  const doc = await findDoc(user, params.id);
  if (!doc) return fail('Not found.', 404);
  if (!mayEdit(user, doc.deal)) return fail('You don’t have permission to change this deal.', 403);
  if (doc.kind === 'invoice' && doc.status !== 'issued') return fail('Issue the invoice before sending it.', 409);
  if (!doc.deal.leadId) return fail('Link this deal to a lead first, so TAG CRM knows where to send it.');
  const { channel } = await readBody(request) ?? {};
  if (!['whatsapp', 'email'].includes(channel)) return fail('Choose WhatsApp or email.');
  const token = doc.token ?? newDocToken();
  await query(`UPDATE documents SET token = $3, status = CASE WHEN kind = 'quote' AND status = 'draft' THEN 'sent' ELSE status END,
                 sent_at = COALESCE(sent_at, now()) WHERE id = $1 AND company_id = $2`, [doc.id, user.companyId, token]);
  const link = `${siteUrl(request)}/d/${token}`;
  const what = doc.kind === 'quote' ? 'quotation' : 'invoice';
  const body = `Hi {first_name}, here is your ${what}${doc.number ? ` ${doc.number}` : ''} from {company} for ${inr(doc.totals.total)}:\n${link}\n\n{agent}`;
  const lead = await leadForSending(user.companyId, doc.deal.leadId);
  const r = await sendToLead(user.companyId, lead, { channel, body, subject: `Your ${what}${doc.number ? ` ${doc.number}` : ''} from ${lead.companyName}`,
    userId: user.id, agentName: user.name, agentPhone: user.phone, manual: channel === 'whatsapp', confirmed: true }); // they asked for this quote/invoice
  if (!r.ok) return fail(r.error);
  if (r.link && !user.perms.seePhones) audit(user, 'lead.reveal_phone', `${lead.name} (${what})`, lead.id);
  return json({ ok: true, link: r.link, url: link, status: r.message.status, document: await findDoc(user, doc.id) });
}, { requires: 'active' });
