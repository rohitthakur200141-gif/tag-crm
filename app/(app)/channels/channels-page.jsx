'use client';
import Link from 'next/link';
import Icon from '../../components/icons';
import { Empty, isAdmin, useSession } from '../../components/ui';
import Channels from '../settings/channels';

// Menu: Connect apps → WhatsApp, email & SMS. The company's own accounts for messages and calls.
export default function ChannelsPage() {
  const user = useSession();
  if (!isAdmin(user)) return <Empty icon="lock" title="Only for owners and admins">Ask your account owner to connect WhatsApp, email or SMS.</Empty>;
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Connect apps</div>
          <h1>WhatsApp, email &amp; SMS</h1>
          <p>Connect your own accounts, so messages and calls go out from TAG CRM and replies come back to the lead.</p>
        </div>
        <Link href="/sources" className="btn"><Icon name="bolt" />Bring in leads instead</Link>
      </div>
      <Channels />
    </>
  );
}
