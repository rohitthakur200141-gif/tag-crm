import { query, transaction } from '@/lib/db';
import { route, json, fail, readBody } from '@/lib/api';
import { DOC_COLUMNS, customerFromDeal, dealFor, findDoc, nextNumber, readDoc } from '@/lib/after-sale';

// GET: the deal's quotes and invoices, plus a starting customer (from its lead or account).
export const GET = route(async ({ user, params }) => {
  const { deal, error, status } = await dealFor(user, params.id);
  if (error) return fail(error, status);
  const { rows } = await query(`SELECT ${DOC_COLUMNS} FROM documents d LEFT JOIN users u ON u.id = d.created_by WHERE d.deal_id = $1 AND d.company_id = $2 ORDER BY d.created_at DESC`, [deal.id, user.companyId]);
  return json({ documents: rows, customer: await customerFromDeal(user, deal) });
}, { anyPlan: true });

// POST { kind: 'quote' | 'invoice', customer, items, issueDate?, dueDate?, notes?, terms?, fromQuoteId? }
// A quote gets its number now; an invoice stays a numberless draft until it is issued (so numbers have no gaps).
export const POST = route(async ({ request, user, params }) => {
  const { deal, error, status } = await dealFor(user, params.id, { edit: true });
  if (error) return fail(error, status);
  const body = await readBody(request) ?? {};
  const kind = body.kind === 'invoice' ? 'invoice' : 'quote';
  let src = body;
  if (body.fromQuoteId) {
    const q = await findDoc(user, body.fromQuoteId);
    if (!q || q.kind !== 'quote' || q.dealId !== deal.id) return fail('That quotation was not found.');
    src = { customer: q.customer, items: q.items, notes: q.notes, terms: q.terms };
  }
  const r = await readDoc(user, src);
  if (r.error) return fail(r.error);
  const v = r.values;
  const id = await transaction(async q => {
    const number = kind === 'quote' ? await nextNumber(q, user.companyId, 'quote', r.billing.quotePrefix, v.issueDate) : null;
    const { rows: [d] } = await q(
      `INSERT INTO documents (company_id, kind, deal_id, quote_id, number, issue_date, due_date, customer, items, totals, notes, terms, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11, $12, $13) RETURNING id`,
      [user.companyId, kind, deal.id, body.fromQuoteId || null, number, v.issueDate, v.dueDate, JSON.stringify(v.customer), JSON.stringify(v.items), JSON.stringify(v.totals), v.notes, v.terms, user.id]);
    return d.id;
  });
  return json({ document: await findDoc(user, id) }, 201);
}, { requires: 'active' });
