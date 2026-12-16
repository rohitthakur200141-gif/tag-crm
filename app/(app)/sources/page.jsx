import { Suspense } from 'react';
import Sources from './sources';

export const metadata = { title: 'Lead sources · TAG CRM' };
export default function Page() { return <Suspense><Sources /></Suspense>; }
