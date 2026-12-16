import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import AuthForm from '../auth-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Forgot password · TAG CRM' };

export default async function Forgot() {
  if (await currentUser()) redirect('/');
  return <AuthForm title="Forgot your password?" subtitle="Enter your account email and we’ll send you a link to choose a new password."
    endpoint="/api/auth/forgot" submit="Send reset link" message
    fields={[{ name: 'email', label: 'Email', type: 'email', autoComplete: 'email' }]}
    footer={<>Remembered it? <a href="/login">Back to sign in</a></>} />;
}
