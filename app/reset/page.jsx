import { tokenIsLive } from '@/lib/tokens';
import { dictFor, pageLang, serverT } from '@/lib/i18n/server';
import AuthForm from '../auth-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Choose a new password · TAG CRM', robots: { index: false } };

export default async function Reset({ searchParams }) {
  const { token } = await searchParams;
  const live = typeof token === 'string' && await tokenIsLive(token, 'reset');
  const lang = await pageLang();
  const t = serverT(lang);
  if (!live) {
    return <AuthForm lang={lang} dict={dictFor(lang)} title={t('This link has expired')} subtitle={t('Reset links work for 1 hour and only once. Ask for a new one below.')}
      endpoint="/api/auth/forgot" submit={t('Send a new link')} message
      fields={[{ name: 'email', label: t('Email'), type: 'email', autoComplete: 'email' }]}
      footer={<><a href="/login">{t('Back to sign in')}</a></>} />;
  }
  return <AuthForm lang={lang} dict={dictFor(lang)} title={t('Choose a new password')} subtitle={t('You’ll be signed in right after. Other devices will be signed out.')}
    endpoint="/api/auth/reset" submit={t('Save new password')} hidden={{ token }}
    fields={[{ name: 'password', label: t('New password (8+ characters)'), type: 'password', autoComplete: 'new-password' }]}
    footer={<><a href="/login">{t('Back to sign in')}</a></>} />;
}
