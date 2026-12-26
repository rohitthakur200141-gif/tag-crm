import Link from 'next/link';
import PlanCards from '../components/plan-cards';
import { BrandMark, CrmWord } from '../components/brand';
import { TRIAL_DAYS } from '@/lib/plans';
import { autopayOn } from '@/lib/cashfree';
import Robot from '../components/robot';
import BlueBall from '../components/blue-ball';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pricing · TAG CRM' };

export default function Pricing() {
  return (
    <>
      <header className="site-nav">
        <Link href="/pricing" className="brand"><BrandMark /><span><CrmWord /><small>by Taskaura Global</small></span></Link>
        <nav>
          <Link href="/login" className="btn btn-ghost">Sign in</Link>
          <Link href="/signup" className="btn btn-primary">Start free trial</Link>
        </nav>
      </header>
      <section className="hero hero-ai">
        <div className="hero-copy">
          <div className="eyebrow"><span className="ai-dot" />AI calling CRM · Simple pricing</div>
          <h1>Turn any lead list into <em>calls</em> in seconds</h1>
          <p>Upload Excel, PDF or a photo, or paste a list. Ask TAG, your AI robot, ranks who to call first, briefs you before each call and writes the follow-up. Every plan starts with {TRIAL_DAYS} days free.</p>
        </div>
        <div className="hero-robot"><BlueBall className="ball-hero" points={5000} /><Robot /></div>
      </section>
      <div className="pricing-wrap"><PlanCards autopay={autopayOn()} /></div>
    </>
  );
}
