import Payments from './payments';
import { titled } from '../title';

export const generateMetadata = titled('Payments');
export default function Page() { return <Payments />; }
