import { notFound } from 'next/navigation';
import { formForToken } from '@/lib/form-source';
import FormClient from './form-client';

// The enquiry form a company links to or puts on its website.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { token } = await params;
  const form = await formForToken(token);
  return form ? { title: form.title, description: form.intro || `Leave your number and ${form.companyName} will call you.`, robots: { index: false } } : { title: 'Form not found' };
}

export default async function EnquiryForm({ params, searchParams }) {
  const { token } = await params;
  const form = await formForToken(token);
  if (!form) notFound();
  const embed = (await searchParams)?.embed === '1';
  return (
    <main className={'ef-page' + (embed ? ' embed' : '')}>
      <div className="ef-card">
        <div className="ef-head">
          {form.hasLogo ? <img className="ef-logo" src={`/f/${token}/logo`} alt="" /> : <span className="ef-mark">{form.companyName.slice(0, 1)}</span>}
          <span className="ef-company">{form.companyName}</span>
        </div>
        <h1>{form.title}</h1>
        {form.intro && <p className="ef-intro">{form.intro}</p>}
        {form.enabled
          ? <FormClient token={token} fields={form.fields} button={form.button} notice={form.notice} />
          : <p className="ef-closed">This form is not taking enquiries right now. Please contact {form.companyName} directly.</p>}
        {!embed && <p className="ef-foot">Your details go only to {form.companyName}.</p>}
      </div>
    </main>
  );
}
