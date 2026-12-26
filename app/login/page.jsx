import { authPages } from '../auth-pages';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in · TAG CRM' };

export default async function Login({ searchParams }) {
  return authPages('login', await searchParams);
}
