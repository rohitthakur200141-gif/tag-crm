import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { dictFor, pageLang, serverT } from '@/lib/i18n/server';
import { googleReady } from '@/lib/google';
import { autopayOn } from '@/lib/cashfree';
import AuthForm from '../auth-form';
import { INDUSTRIES } from '@/lib/industries';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Create account · TAG CRM' };

// The marketing website links here with ?industry=real_estate&lang=hi, so the business type and language are already chosen.
export default async function Signup({ searchParams }) {
  if (await currentUser()) redirect('/');
  const asked = await searchParams;
  const lang = await pageLang(null, asked?.lang);
  const industry = Object.hasOwn(INDUSTRIES, asked?.industry ?? '') ? asked.industry : undefined;
  const t = serverT(lang);
  return <AuthForm lang={lang} dict={dictFor(lang)} title={t('Start your free trial')} subtitle={t(autopayOn() ? '5 days free. Set up auto-pay and pay nothing today. Cancel anytime, and we’ll remind you before the trial ends.' : '5 days free with all Team features. No card needed.')} after={autopayOn() ? '/billing' : '/'} endpoint="/api/auth/signup" submit={t('Create my account')}
    hidden={{ language: lang }}
    google={googleReady() ? `/api/auth/google?lang=${lang}${industry ? `&industry=${industry}` : ''}` : null}
    fields={[
      { name: 'company', label: t('Company name'), autoComplete: 'organization', placeholder: t('e.g. Sharma Dental Clinic') },
      { name: 'industry', label: t('What do you sell?'), value: industry, options: Object.entries(INDUSTRIES).map(([value, x]) => ({ value, label: `${t(x.label)} · ${t(x.blurb)}` })) },
      { name: 'name', label: t('Your name'), autoComplete: 'name' },
      { name: 'email', label: t('Work email'), type: 'email', autoComplete: 'email' },
      { name: 'password', label: t('Password (8+ characters)'), type: 'password', autoComplete: 'new-password' },
    ]}
    footer={<>{t('Already have an account?')} <a href="/login">{t('Sign in')}</a></>} />;
}
