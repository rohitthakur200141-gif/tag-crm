import Contacts from './contacts';
import { titled } from '../title';

export const generateMetadata = titled('Contacts');
export default function Page() { return <Contacts />; }
