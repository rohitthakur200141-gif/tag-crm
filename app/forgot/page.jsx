import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { dictFor, pageLang, serverT } from '@/lib/i18n/server';
import AuthForm from '../auth-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Forgot password · TAG CRM' };

export default async function Forgot() {
  if (await currentUser()) redirect('/');
  const lang = await pageLang();
  const t = serverT(lang);
  return <AuthForm lang={lang} dict={dictFor(lang)} title={t('Forgot your password?')} subtitle={t('Enter your account email and we’ll send you a link to choose a new password.')}
    endpoint="/api/auth/forgot" submit={t('Send reset link')} message
    fields={[{ name: 'email', label: t('Email'), type: 'email', autoComplete: 'email' }]}
    footer={<>{t('Remembered it?')} <a href="/login">{t('Back to sign in')}</a></>} />;
}
