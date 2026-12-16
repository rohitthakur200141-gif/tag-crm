import { query } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { findDoc, mayChange, readDoc } from '@/lib/after-sale';
import { mayEdit } from '@/lib/sales';
import { audit } from '@/lib/audit';

export const GET = route(async ({ user, params }) => {
  const doc = await findDoc(user, params.id);
  return doc ? json({ document: doc }) : fail('Not found.', 404);
}, { anyPlan: true });

// PATCH: change a quote (until accepted or rejected) or a draft invoice. Issued invoices can't change; cancel instead.
export const PATCH = route(async ({ request, user, params }) => {
  const doc = await findDoc(user, params.id);
  if (!doc) return fail('Not found.', 404);
  if (!mayEdit(user, doc.deal)) return fail('You don’t have permission to change this deal.', 403);
  const why = mayChange(doc);
  if (why) return fail(why, 409);
  const r = await readDoc(user, { ...doc, ...(await readBody(request) ?? {}) });
  if (r.error) return fail(r.error);
  const v = r.values;
  await query(`UPDATE documents SET customer = $3::jsonb, items = $4::jsonb, totals = $5::jsonb, issue_date = $6, due_date = $7, notes = $8, terms = $9, updated_at = now()
                WHERE id = $1 AND company_id = $2`,
    [doc.id, user.companyId, JSON.stringify(v.customer), JSON.stringify(v.items), JSON.stringify(v.totals), v.issueDate, v.dueDate, v.notes, v.terms]);
  return json({ document: await findDoc(user, doc.id) });
}, { requires: 'active' });

// DELETE: quotes and draft invoices only. Issued invoices stay on record (cancel them instead), as GST rules expect.
export const DELETE = route(async ({ user, params }) => {
  const doc = await findDoc(user, params.id);
  if (!doc) return fail('Not found.', 404);
  if (!mayEdit(user, doc.deal)) return fail('You don’t have permission to change this deal.', 403);
  if (doc.kind === 'invoice' && doc.status !== 'draft') return fail('An issued invoice can’t be deleted. Cancel it instead.', 409);
  await query('DELETE FROM documents WHERE id = $1 AND company_id = $2', [doc.id, user.companyId]);
  audit(user, 'deal.delete', `${doc.kind === 'quote' ? 'Quotation' : 'Draft invoice'} ${doc.number ?? ''} on ${doc.deal.title}`, doc.id);
  return json({ ok: true });
}, { requires: 'active' });
