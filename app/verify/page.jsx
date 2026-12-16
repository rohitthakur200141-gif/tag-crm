import Verify from './verify';

export const metadata = { title: 'Verify email · TAG CRM', robots: { index: false } };

export default async function Page({ searchParams }) {
  const { token } = await searchParams;
  return <Verify token={typeof token === 'string' ? token : ''} />;
}
