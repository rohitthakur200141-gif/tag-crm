import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import AuthForm from '../auth-form';
import { INDUSTRIES } from '@/lib/industries';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Create account · TAG CRM' };

export default async function Signup() {
  if (await currentUser()) redirect('/');
  return <AuthForm title="Start your free trial" subtitle="14 days free with every feature. No card needed." endpoint="/api/auth/signup" submit="Create my account"
    fields={[
      { name: 'company', label: 'Company name', autoComplete: 'organization', placeholder: 'e.g. Sharma Dental Clinic' },
      { name: 'industry', label: 'What do you sell?', options: Object.entries(INDUSTRIES).map(([value, t]) => ({ value, label: `${t.label} · ${t.blurb}` })) },
      { name: 'name', label: 'Your name', autoComplete: 'name' },
      { name: 'email', label: 'Work email', type: 'email', autoComplete: 'email' },
      { name: 'password', label: 'Password (8+ characters)', type: 'password', autoComplete: 'new-password' },
    ]}
    footer={<>Already have an account? <a href="/login">Sign in</a></>} />;
}
