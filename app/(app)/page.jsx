import Calling from './calling';

export const metadata = { title: 'Call queue · TAG CRM' };

export default async function Page({ searchParams }) {
  const { view } = await searchParams;
  return <Calling view={view === 'due' ? 'due' : 'queue'} />;
}
