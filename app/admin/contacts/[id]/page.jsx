import Person from './person';
import { titled } from '../../title';

export const generateMetadata = titled('Contact');
export default async function Page({ params }) { return <Person id={(await params).id} />; }
