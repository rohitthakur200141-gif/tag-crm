import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { billingOf, findDoc } from '@/lib/after-sale';
import { DocSheet } from '../../../components/doc-sheet';
import PrintBar from '../../../components/print-bar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Print · TAG CRM', robots: { index: false } };

export default async function PrintDoc({ params }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  const { id } = await params;
  const doc = await findDoc(user, id);
  if (!doc) notFound();
  const billing = await billingOf(user.companyId);
  return (
    <main className="print-page">
      <PrintBar back={`/deals/${doc.dealId}`}>{doc.kind === 'quote' ? 'Quotation' : 'Invoice'} {doc.number ?? '(draft)'} · choose “Save as PDF” in the print window to get a PDF.</PrintBar>
      <DocSheet doc={doc} billing={billing} logoUrl={billing.hasLogo ? `/api/company/logo?v=${new Date(billing.logoAt).getTime()}` : null} />
    </main>
  );
}
