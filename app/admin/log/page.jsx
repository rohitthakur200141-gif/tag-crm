import Log from './log';
import { titled } from '../title';

export const generateMetadata = titled('Activity log');
export default function Page() { return <Log />; }
