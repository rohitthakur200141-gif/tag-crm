import Companies from './companies';
import { titled } from '../title';

export const generateMetadata = titled('Companies');
export default function Page() { return <Companies />; }
