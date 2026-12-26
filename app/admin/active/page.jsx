import Active from './active';
import { titled } from '../title';

export const generateMetadata = titled('Who is active');
export default async function Page({ searchParams }) { return <Active start={(await searchParams).show === 'away' ? 'away' : 'active'} />; }
