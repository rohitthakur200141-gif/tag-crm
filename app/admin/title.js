import { currentAdmin } from '@/lib/admin-door';

// The name on the browser's tab.
export const titled = name => async () => ({ title: (await currentAdmin()) ? `${name} · Admin panel` : 'Admin panel · TAG CRM' });
