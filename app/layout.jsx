import { Plus_Jakarta_Sans, Sora } from 'next/font/google';
import './globals.css';

// Fonts are downloaded at build time and served from this site (no requests to Google from browsers).
// Plus Jakarta Sans for everything you read; Sora (modern geometric) for page titles and big numbers.
const ui = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-ui', display: 'swap' });
const head = Sora({ subsets: ['latin'], variable: '--font-head', display: 'swap' });

export const metadata = {
  title: 'TAG CRM · Calling workspace', description: 'TAG CRM by Taskaura Global: AI calling CRM for sales teams.',
  appleWebApp: { capable: true, title: 'TAG CRM', statusBarStyle: 'black-translucent' },
};
export const viewport = { themeColor: '#4a0819' };
export default function Layout({ children }) {
  return <html lang="en" className={`${ui.variable} ${head.variable}`}><body>{children}</body></html>;
}
