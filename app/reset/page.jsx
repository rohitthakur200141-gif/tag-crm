import { tokenIsLive } from '@/lib/tokens';
import AuthForm from '../auth-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Choose a new password · TAG CRM', robots: { index: false } };

export default async function Reset({ searchParams }) {
  const { token } = await searchParams;
  const live = typeof token === 'string' && await tokenIsLive(token, 'reset');
  if (!live) {
    return <AuthForm title="This link has expired" subtitle="Reset links work for 1 hour and only once. Ask for a new one below."
      endpoint="/api/auth/forgot" submit="Send a new link" message
      fields={[{ name: 'email', label: 'Email', type: 'email', autoComplete: 'email' }]}
      footer={<><a href="/login">Back to sign in</a></>} />;
  }
  return <AuthForm title="Choose a new password" subtitle="You’ll be signed in right after. Other devices will be signed out."
    endpoint="/api/auth/reset" submit="Save new password" hidden={{ token }}
    fields={[{ name: 'password', label: 'New password (8+ characters)', type: 'password', autoComplete: 'new-password' }]}
    footer={<><a href="/login">Back to sign in</a></>} />;
}
