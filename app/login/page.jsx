import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { dictFor, pageLang, serverT } from '@/lib/i18n/server';
import AuthForm from '../auth-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in · TAG CRM' };

export default async function Login({ searchParams }) {
  if (await currentUser()) redirect('/');
  const asked = await searchParams;
  const reset = asked?.reset === '1';
  const lang = await pageLang(null, asked?.lang);
  const t = serverT(lang);
  return <AuthForm lang={lang} dict={dictFor(lang)} title={t('Welcome back')} subtitle={t(reset ? 'Password changed. Sign in with your new password and your authenticator code.' : 'Sign in to your calling workspace.')} endpoint="/api/auth/login" submit={t('Sign in')}
    fields={[{ name: 'email', label: t('Email'), type: 'email', autoComplete: 'email' }, { name: 'password', label: t('Password'), type: 'password', autoComplete: 'current-password' }]}
    aside={<p className="forgot-link"><a href="/forgot">{t('Forgot password?')}</a></p>}
    footer={<>{t('New to TAG CRM?')} <a href="/signup">{t('Create your company account')}</a></>} />;
}
