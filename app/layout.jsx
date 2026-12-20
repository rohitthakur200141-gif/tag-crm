import './globals.css';

export const metadata = {
  title: 'TAG CRM · Calling workspace', description: 'TAG CRM by Taskaura Global: AI calling CRM for sales teams.',
  appleWebApp: { capable: true, title: 'TAG CRM', statusBarStyle: 'default' },
};
export const viewport = { themeColor: '#ffffff' };
export default function Layout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
