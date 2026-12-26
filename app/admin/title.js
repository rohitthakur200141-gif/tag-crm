import { currentUser } from '@/lib/auth';

// The name on the browser's tab. Someone who may not open the panel gets the tab of an ordinary missing page.
export const titled = name => async () => ({ title: (await currentUser())?.platform ? `${name} · Admin panel` : 'Page not found · TAG CRM' });
