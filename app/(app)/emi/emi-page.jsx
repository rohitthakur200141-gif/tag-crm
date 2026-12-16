'use client';
import { useSearchParams } from 'next/navigation';
import EmiCalculator from '../../components/emi';
import { parseMoney } from '@/lib/deals';

// The EMI calculator on its own page (/emi?price=8500000), for any buyer on a call.
export default function EmiPage() {
  const price = parseMoney(useSearchParams().get('price') ?? '') || undefined;
  return (
    <>
      <div className="page-head">
        <div><div className="eyebrow">Tools</div><h1>EMI calculator</h1><p>What a home loan will cost a buyer each month, and what they can afford. Send the numbers to them on WhatsApp.</p></div>
      </div>
      <div className="card card-pad"><EmiCalculator price={price} /></div>
    </>
  );
}
