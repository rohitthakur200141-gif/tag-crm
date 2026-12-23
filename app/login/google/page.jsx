import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { googlePerson } from '@/lib/google';
import { dictFor, pageLang, serverT } from '@/lib/i18n/server';
import { INDUSTRIES } from '@/lib/industries';
import AuthForm from '../../auth-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Continue with Google · TAG CRM' };

// Back from Google: signs them in, or asks the one thing that is still missing.
export default async function GoogleStep() {
  if (await currentUser()) redirect('/');
  const person = await googlePerson();
  if (!person) redirect('/login?google=failed');
  if (person.step === 'other') redirect('/login?google=other');
  const lang = await pageLang(null, person.language);
  const t = serverT(lang);
  const shared = { lang, dict: dictFor(lang), endpoint: '/api/auth/google/finish', footer: <a href="/login">{t('Use another account')}</a> };
  if (person.step === 'signup') {
    return <AuthForm {...shared} title={t('Start your free trial')} subtitle={t('You’re using {email}. Tell us about your company.', { email: person.email })} submit={t('Create my account')}
      note={t('Is your team already on TAG CRM? Don’t create a company here. Ask your admin to add this email on the Team page.')}
      fields={[
        { name: 'company', label: t('Company name'), autoComplete: 'organization', placeholder: t('e.g. Sharma Dental Clinic') },
        { name: 'industry', label: t('What do you sell?'), value: person.industry ?? undefined, options: Object.entries(INDUSTRIES).map(([value, x]) => ({ value, label: `${t(x.label)} · ${t(x.blurb)}` })) },
        { name: 'name', label: t('Your name'), autoComplete: 'name', value: person.name },
      ]} />;
  }
  if (person.step === 'link') {
    return <AuthForm {...shared} title={t('Connect Google')} subtitle={t('Type your TAG CRM password for {email} one time. After this, Google is enough.', { email: person.email })} submit={t('Connect and sign in')}
      fields={[{ name: 'password', label: t('Password'), type: 'password', autoComplete: 'current-password' }]}
      other={person.googleMail ? { label: t('I don’t remember my password'), body: { forgot: true } } : null} />;
  }
  return <AuthForm {...shared} auto title={t('Signing you in…')} subtitle={person.email} submit={t('Sign in')} fields={[]} />;
}
