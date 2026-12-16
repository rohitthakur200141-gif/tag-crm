import Inventory, { RealEstateOnly } from './inventory';

export const metadata = { title: 'Inventory · TAG CRM' };
export default function Page() { return <RealEstateOnly><Inventory /></RealEstateOnly>; }
