import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { billingOf, scheduleFor } from '@/lib/after-sale';
import { findBooking } from '@/lib/realty';
import { BookingSheet } from '../../../components/booking-sheet';
import PrintBar from '../../../components/print-bar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Booking form · TAG CRM', robots: { index: false } };

export default async function PrintBooking({ params }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  const { id } = await params;
  const booking = await findBooking(user, id);
  if (!booking) notFound();
  const [billing, schedule, { rows: [p] }] = await Promise.all([
    billingOf(user.companyId), scheduleFor(user, booking.dealId),
    query('SELECT rera FROM projects WHERE id = $1', [booking.projectId]),
  ]);
  return (
    <main className="print-page">
      <PrintBar back={`/deals/${booking.dealId}`}>Booking form {booking.number} · choose “Save as PDF” in the print window to get a PDF.</PrintBar>
      <BookingSheet booking={booking} billing={billing} schedule={schedule} rera={p?.rera}
        logoUrl={billing.hasLogo ? `/api/company/logo?v=${new Date(billing.logoAt).getTime()}` : null} />
    </main>
  );
}
