import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import AuthForm from '../auth-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in · TAG CRM' };

export default async function Login({ searchParams }) {
  if (await currentUser()) redirect('/');
  const reset = (await searchParams)?.reset === '1';
  return <AuthForm title="Welcome back" subtitle={reset ? 'Password changed. Sign in with your new password and your authenticator code.' : 'Sign in to your calling workspace.'} endpoint="/api/auth/login" submit="Sign in"
    fields={[{ name: 'email', label: 'Email', type: 'email', autoComplete: 'email' }, { name: 'password', label: 'Password', type: 'password', autoComplete: 'current-password' }]}
    aside={<p className="forgot-link"><a href="/forgot">Forgot password?</a></p>}
    footer={<>New to TAG CRM? <a href="/signup">Create your company account</a></>} />;
}
