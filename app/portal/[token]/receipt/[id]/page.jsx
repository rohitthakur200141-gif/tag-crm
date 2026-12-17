import { notFound } from 'next/navigation';
import { query } from '@/lib/db';
import { billingOf } from '@/lib/after-sale';
import { logPortal, portalByToken, portalUnlocked } from '@/lib/portal';
import { isId } from '@/lib/sales';
import { ReceiptSheet } from '../../../../components/doc-sheet';
import PrintBar from '../../../../components/print-bar';

// A payment receipt from the customer's portal (only payments on the portal's own deal).
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Receipt', robots: { index: false, follow: false } };

export default async function PortalReceipt({ params }) {
  const { token, id } = await params;
  const portal = await portalByToken(token);
  if (!portal || !isId(id) || !(await portalUnlocked(portal))) notFound();
  const { rows: [p] } = await query(
    `SELECT p.id, p.amount::float8 AS amount, to_char(p.paid_on, 'YYYY-MM-DD') AS "paidOn", p.mode, p.reference, p.note,
            p.receipt_number AS "receiptNumber", i.name AS "instalmentName", d.number AS "invoiceNumber"
       FROM payments_in p LEFT JOIN instalments i ON i.id = p.instalment_id LEFT JOIN documents d ON d.id = p.invoice_id
      WHERE p.id = $1 AND p.deal_id = $2 AND p.company_id = $3`, [id, portal.dealId, portal.companyId]);
  if (!p) notFound();
  await logPortal(portal, 'receipt', p.receiptNumber);
  const billing = await billingOf(portal.companyId);
  const deal = { id: portal.dealId, title: portal.title };
  return (
    <main className="print-page public">
      <PrintBar back={`/portal/${token}`}>Receipt {p.receiptNumber}</PrintBar>
      <ReceiptSheet payment={{ ...p, customerName: portal.accountName || portal.leadName || portal.title }} deal={deal} billing={billing}
        logoUrl={billing.hasLogo ? `/portal/${token}/logo` : null} />
    </main>
  );
}
