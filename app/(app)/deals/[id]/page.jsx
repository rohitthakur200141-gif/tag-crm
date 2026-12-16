import DealPage from './deal-page';

export const metadata = { title: 'Deal · TAG CRM' };
export default async function Page({ params }) {
  const { id } = await params;
  return <DealPage id={id} />;
}
