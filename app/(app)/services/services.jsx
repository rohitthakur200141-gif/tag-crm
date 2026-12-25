'use client';
import ExpertServices from '../../components/expert-services';
import { useSession } from '../../components/ui';

export default function Services() {
  const user = useSession();
  return (
    <>
      <div className="page-head"><div>
        <div className="eyebrow">Expert services</div>
        <h1>What you need, we will create</h1>
        <p>Automation, apps, websites, software and Meta ads, made by our team for your business.</p>
      </div></div>
      <ExpertServices company={user.companyName} person={user} />
    </>
  );
}
