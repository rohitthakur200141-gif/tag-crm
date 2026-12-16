import { notFound } from 'next/navigation';
import { billingOf, docByToken } from '@/lib/after-sale';
import { DocSheet } from '../../components/doc-sheet';
import PrintBar from '../../components/print-bar';
import Decide from './decide';

// The page a customer opens from a quotation or invoice link (no sign-in; the long random link is the key).
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { token } = await params;
  const doc = await docByToken(token);
  if (!doc) return { title: 'Not found' };
  const billing = await billingOf(doc.companyId);
  return { title: `${doc.kind === 'quote' ? 'Quotation' : 'Invoice'} ${doc.number ?? ''} · ${billing.legalName}`, robots: { index: false, follow: false } };
}

export default async function SharedDoc({ params }) {
  const { token } = await params;
  const doc = await docByToken(token);
  if (!doc) notFound();
  const billing = await billingOf(doc.companyId);
  const answered = doc.kind === 'quote' && ['accepted', 'rejected'].includes(doc.status);
  return (
    <main className="print-page public">
      <PrintBar>{billing.legalName}</PrintBar>
      {doc.kind === 'quote' && doc.status === 'sent' && <Decide token={token} />}
      {answered && <div className="decide-done">You {doc.status} this quotation. Thank you.</div>}
      <DocSheet doc={doc} billing={billing} logoUrl={billing.hasLogo ? `/d/${token}/logo` : null} />
    </main>
  );
}
