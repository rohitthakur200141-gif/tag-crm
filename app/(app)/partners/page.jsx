import Partners from './partners';
import { RealEstateOnly } from '../inventory/inventory';

export const metadata = { title: 'Channel partners · TAG CRM' };
export default function Page() { return <RealEstateOnly><Partners /></RealEstateOnly>; }
