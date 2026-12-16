import BookingForm from './booking-form';
import { RealEstateOnly } from '../inventory';

export const metadata = { title: 'Book a unit · TAG CRM' };
export default function Page() { return <RealEstateOnly><BookingForm /></RealEstateOnly>; }
