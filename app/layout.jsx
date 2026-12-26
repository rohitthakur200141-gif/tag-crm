import './globals.css';
import './soft.css';
import GlassLight from './components/glass-light';

export const metadata = {
  title: 'TAG CRM · Calling workspace', description: 'TAG CRM by Taskaura Global: AI calling CRM for sales teams.',
  appleWebApp: { capable: true, title: 'TAG CRM', statusBarStyle: 'default' },
};
export const viewport = { themeColor: '#eef5fd' };
export default function Layout({ children }) {
  return <html lang="en"><body>{children}<GlassLight /></body></html>;
}
