import { notFound, redirect } from 'next/navigation';
import { query } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { billingOf, dealFor } from '@/lib/after-sale';
import { isId } from '@/lib/sales';
import { ReceiptSheet } from '../../../components/doc-sheet';
import PrintBar from '../../../components/print-bar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Receipt · TAG CRM', robots: { index: false } };

export default async function PrintReceipt({ params }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  const { id } = await params;
  if (!isId(id)) notFound();
  const { rows: [p] } = await query(
    `SELECT p.id, p.deal_id AS "dealId", p.amount::float8 AS amount, to_char(p.paid_on, 'YYYY-MM-DD') AS "paidOn", p.mode, p.reference, p.note,
            p.receipt_number AS "receiptNumber", i.name AS "instalmentName", d.number AS "invoiceNumber"
       FROM payments_in p LEFT JOIN instalments i ON i.id = p.instalment_id LEFT JOIN documents d ON d.id = p.invoice_id
      WHERE p.id = $1 AND p.company_id = $2`, [id, user.companyId]);
  if (!p) notFound();
  const { deal } = await dealFor(user, p.dealId);
  if (!deal) notFound();
  const billing = await billingOf(user.companyId);
  const customerName = deal.accountName || deal.leadName || deal.title;
  return (
    <main className="print-page">
      <PrintBar back={`/deals/${deal.id}?tab=payments`}>Receipt {p.receiptNumber}</PrintBar>
      <ReceiptSheet payment={{ ...p, customerName }} deal={deal} billing={billing} logoUrl={billing.hasLogo ? `/api/company/logo?v=${new Date(billing.logoAt).getTime()}` : null} />
    </main>
  );
}
