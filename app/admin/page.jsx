import Overview from './overview';
import { titled } from './title';

export const generateMetadata = titled('Overview');
export default function Page() { return <Overview />; }
