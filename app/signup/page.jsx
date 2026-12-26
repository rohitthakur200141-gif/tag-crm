import { authPages } from '../auth-pages';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Create account · TAG CRM' };

export default async function Signup({ searchParams }) {
  return authPages('signup', await searchParams);
}
