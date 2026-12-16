import { Suspense } from 'react';
import Accounts from './accounts';

export const metadata = { title: 'Accounts · TAG CRM' };
export default function Page() { return <Suspense><Accounts /></Suspense>; }
