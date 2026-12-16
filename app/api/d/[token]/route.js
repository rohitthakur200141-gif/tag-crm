import { query } from '@/lib/db';
import { docByToken } from '@/lib/after-sale';
import { limited } from '@/lib/tokens';
import { clientIp } from '@/lib/client-ip';
import { fireWebhooks } from '@/lib/webhooks';

// POST { decision: 'accepted' | 'rejected' }: the customer accepts or declines a quotation from its link.
// No sign-in: the long random link is the key. Only a quote that was sent and not decided yet can change.
export async function POST(request, { params }) {
  const { token } = await params;
  if (limited('decide:' + clientIp(request), 20, 60)) return Response.json({ error: 'Too many tries. Please wait a while.' }, { status: 429 });
  const doc = await docByToken(token);
  if (!doc || doc.kind !== 'quote') return Response.json({ error: 'Not found.' }, { status: 404 });
  let body = {};
  try { body = await request.json(); } catch { /* empty */ }
  const decision = body?.decision;
  if (!['accepted', 'rejected'].includes(decision)) return Response.json({ error: 'Choose accept or decline.' }, { status: 400 });
  const { rowCount } = await query(`UPDATE documents SET status = $2, decided_at = now(), updated_at = now() WHERE id = $1 AND status = 'sent'`, [doc.id, decision]);
  if (!rowCount) return Response.json({ error: 'This quotation was already answered.' }, { status: 409 });
  // The deal owner hears about it right away.
  const { rows: [deal] } = await query('SELECT owner_id AS "ownerId", lead_id AS "leadId", title FROM deals WHERE id = $1', [doc.dealId]);
  if (deal?.ownerId) await query('INSERT INTO reminders (company_id, user_id, lead_id, text, due_at) VALUES ($1, $2, $3, $4, now())',
    [doc.companyId, deal.ownerId, deal.leadId, `${doc.customer.name} ${decision === 'accepted' ? 'accepted' : 'declined'} quotation ${doc.number} (${deal.title})`]);
  fireWebhooks(doc.companyId, decision === 'accepted' ? 'quote.accepted' : 'quote.rejected', { id: doc.id, number: doc.number, customer: doc.customer.name, total: doc.totals.total });
  return Response.json({ ok: true, status: decision });
}
