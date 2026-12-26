import Company from './company';
import { titled } from '../../title';

export const generateMetadata = titled('Company');
export default async function Page({ params, searchParams }) { return <Company id={(await params).id} start={(await searchParams).do === 'payment' ? 'payment' : null} />; }
