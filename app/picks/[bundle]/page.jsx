import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { bundleForToken, countListOpen } from '@/lib/properties';
import { setupOf } from '@/lib/industries';
import Icon from '../../components/icons';

// The page a buyer sees when several properties were sent in one link. Each card opens that property's own page (/p/<token>).
export const dynamic = 'force-dynamic';

async function origin() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  return `${h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https')}://${host}`;
}

const countText = (n, T) => `${n} ${n === 1 ? T.item : T.items}`;

export async function generateMetadata({ params }) {
  const found = await bundleForToken((await params).bundle);
  if (!found) return { title: 'Not found' };
  const { share, items } = found;
  const live = items.filter(i => !i.property.expired);
  const title = `${countText(live.length, setupOf({ industry: share.industry }).terms)} for you · ${share.companyName}`;
  const description = live.slice(0, 5).map(i => i.property.name).join(', ');
  const cover = live.find(i => i.property.coverId);
  return {
    title, description, robots: { index: false, follow: false },
    openGraph: { title, description, type: 'website', siteName: share.companyName, ...(cover ? { images: [{ url: `${await origin()}/p/${cover.token}/f/${cover.property.coverId}` }] } : {}) },
  };
}

const waNumber = phone => {
  const d = String(phone).replace(/\D/g, '');
  return d.length === 10 ? '91' + d : d;
};

export default async function PicksPage({ params }) {
  const { bundle } = await params;
  const found = await bundleForToken(bundle);
  if (!found) notFound();
  const { share, items } = found;
  const T = setupOf({ industry: share.industry }).terms;

  const viewer = await currentUser().catch(() => null);
  if (viewer?.companyId !== share.companyId) await countListOpen(bundle, (await headers()).get('user-agent'));

  const agent = share.agentName ?? share.companyName;
  const first = share.leadName?.split(' ')[0];
  const starred = items.filter(i => i.recommended && !i.property.expired).length;
  const hello = `Hi${share.agentName ? ' ' + share.agentName.split(' ')[0] : ''}, I saw the ${T.items} you sent. I'd like to know more about `;

  return (
    <main className="pp">
      <header className="pp-top">
        <span className="pp-brand">{share.hasLogo && <img src={`/p/${items[0].token}/logo`} alt="" />}{share.companyName}</span>
        {share.agentPhone && <a className="pp-top-call" href={`tel:${share.agentPhone}`}><Icon name="phone" size={16} />Call</a>}
      </header>

      <div className="pp-wrap picks">
        <div className="picks-head">
          <h1>{countText(items.length, T)} chosen for {first ?? 'you'}</h1>
          <p>{starred ? `${agent.split(' ')[0]} recommends the ${starred === 1 ? 'one' : 'ones'} with a star. ` : ''}Tap any to see its details.</p>
        </div>

        <ul className="picks-list">
          {items.map(({ token, recommended, property: p }) => {
            const inside = (
              <>
                <span className="picks-img">
                  {p.coverId && !p.expired ? <img src={`/p/${token}/f/${p.coverId}`} alt="" loading="lazy" /> : <Icon name={T.places ? 'building' : 'file'} />}
                </span>
                <span className="picks-text">
                  {recommended && !p.expired && <span className="pp-rec"><Icon name="star" size={14} />Recommended</span>}
                  <strong>{p.name}</strong>
                  {p.kind && <span>{p.kind}</span>}
                  {p.location && <span className="picks-place"><Icon name="pin" size={14} />{p.location}</span>}
                  {p.expired ? <em>No longer available</em> : p.price && <b>{p.price}</b>}
                </span>
                {!p.expired && <Icon name="arrow" size={18} />}
              </>
            );
            return <li key={token}>{p.expired ? <div className="picks-card off">{inside}</div> : <a className={'picks-card' + (recommended ? ' rec' : '')} href={`/p/${token}`}>{inside}</a>}</li>;
          })}
        </ul>

        <section className="pp-agent">
          <div className="pp-avatar">{agent.split(' ').map(w => w[0]).slice(0, 2).join('')}</div>
          <div className="grow"><small>Your contact</small><strong>{agent}</strong><span>{share.companyName}</span></div>
        </section>
        <p className="pp-note">Prices and details are as shared by {share.companyName} and may change. Please confirm before booking.</p>
      </div>

      {share.agentPhone && (
        <nav className="pp-bar" aria-label="Contact">
          <a className="pp-btn ghost" href={`tel:${share.agentPhone}`}><Icon name="phone" />Call</a>
          <a className="pp-btn wa" href={`https://wa.me/${waNumber(share.agentPhone)}?text=${encodeURIComponent(hello)}`}><Icon name="whatsapp" />WhatsApp {agent.split(' ')[0]}</a>
        </nav>
      )}
    </main>
  );
}
