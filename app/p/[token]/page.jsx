import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { countOpen, mapLink, propertyForToken } from '@/lib/properties';
import { setupOf } from '@/lib/industries';
import Icon from '../../components/icons';

// The page a buyer sees when they open a property link from WhatsApp.
export const dynamic = 'force-dynamic';

async function origin() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  return `${h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https')}://${host}`;
}

export async function generateMetadata({ params }) {
  const { token } = await params;
  const found = await propertyForToken(token);
  if (!found) return { title: 'Property not found' };
  const { property: p, share } = found;
  const title = `${p.name}${p.location ? ' · ' + p.location : ''}`;
  const description = [p.kind, p.price, `Shared by ${share.agentName ?? share.companyName}, ${share.companyName}`].filter(Boolean).join(' · ');
  const image = p.coverId && !p.expired ? `${await origin()}/p/${token}/f/${p.coverId}` : undefined;
  return {
    title, description, robots: { index: false, follow: false },
    openGraph: { title, description, type: 'website', siteName: share.companyName, ...(image ? { images: [{ url: image }] } : {}) },
  };
}

const waNumber = phone => {
  let d = String(phone).replace(/\D/g, '');
  if (d.length === 10) d = '91' + d;
  return d;
};

export default async function PropertyPage({ params }) {
  const { token } = await params;
  const found = await propertyForToken(token);
  if (!found) notFound();
  const { property: p, share } = found;

  const viewer = await currentUser().catch(() => null);
  if (viewer?.companyId !== share.companyId) await countOpen(share.shareId, (await headers()).get('user-agent'));

  const agent = share.agentName ?? share.companyName;
  const first = share.leadName?.split(' ')[0];
  const file = id => `/p/${token}/f/${id}`;
  const map = mapLink(p);
  const hello = `Hi${share.agentName ? ' ' + share.agentName.split(' ')[0] : ''}, I saw ${p.name} and I'm interested. Please share more details.`;

  if (p.expired) {
    return (
      <main className="pp pp-ended">
        <div className="pp-card">
          <div className="pp-brand">{share.companyName}</div>
          <h1>{p.name}</h1>
          <p>This listing is no longer available. {agent} can tell you about similar {setupOf({ industry: share.industry }).terms.items}.</p>
          {share.agentPhone && <a className="pp-btn wa" href={`https://wa.me/${waNumber(share.agentPhone)}`}><Icon name="whatsapp" />Message {agent.split(' ')[0]}</a>}
        </div>
      </main>
    );
  }

  const [hero, ...rest] = p.images.slice().sort((a, b) => (a.id === p.coverId ? -1 : b.id === p.coverId ? 1 : 0));

  return (
    <main className="pp">
      <header className="pp-top">
        <span className="pp-brand">{share.hasLogo && <img src={`/p/${token}/logo`} alt="" />}{share.companyName}</span>
        {share.agentPhone && <a className="pp-top-call" href={`tel:${share.agentPhone}`}><Icon name="phone" size={16} />Call</a>}
      </header>

      {share.bundle && <a className="pp-back" href={`/picks/${share.bundle}`}><Icon name="arrow" size={16} />See all {setupOf({ industry: share.industry }).terms.items} shared with you</a>}

      <section className="pp-hero">
        {hero ? <img src={file(hero.id)} alt={p.name} /> : <div className="pp-hero-ph"><Icon name="building" /></div>}
        <div className="pp-hero-text">
          {share.recommended && <span className="pp-rec"><Icon name="star" size={14} />Recommended for you</span>}
          {first && <span className="pp-for">Specially shared for {first}</span>}
          <h1>{p.name}</h1>
          {p.kind && <p>{p.kind}</p>}
        </div>
      </section>

      <div className="pp-wrap">
        <section className="pp-facts">
          {p.price && <div><small>Price</small><strong>{p.price}</strong></div>}
          {p.location && <div><small>Location</small><strong>{p.location}</strong></div>}
          {p.kind && <div><small>Type</small><strong>{p.kind}</strong></div>}
        </section>

        {p.brochures.length > 0 && (
          <section className="pp-sec">
            <h2>Brochure</h2>
            <div className="pp-files">
              {p.brochures.map(b => (
                <div key={b.id} className="pp-file">
                  <span className="pp-file-ic"><Icon name="file" /></span>
                  <span className="grow"><strong>{b.name.replace(/\.pdf$/i, '')}</strong><small>PDF · {b.size < 1024 * 1024 ? `${Math.max(1, Math.round(b.size / 1024))} KB` : `${(b.size / 1024 / 1024).toFixed(1)} MB`}</small></span>
                  <a className="pp-btn ghost" href={file(b.id)} target="_blank" rel="noopener noreferrer"><Icon name="eye" />View</a>
                  <a className="pp-btn gold" href={file(b.id) + '?download=1'}><Icon name="download" />Download</a>
                </div>
              ))}
            </div>
          </section>
        )}

        {p.features.length > 0 && (
          <section className="pp-sec">
            <h2>Highlights</h2>
            <ul className="pp-feats">{p.features.map(f => <li key={f}><Icon name="check" size={16} />{f}</li>)}</ul>
          </section>
        )}

        {p.description && <section className="pp-sec"><h2>About {p.name}</h2><p className="pp-desc">{p.description}</p></section>}

        {rest.length > 0 && (
          <section className="pp-sec">
            <h2>Photos</h2>
            <div className="pp-gallery">{rest.map(img => <a key={img.id} href={file(img.id)} target="_blank" rel="noopener noreferrer"><img src={file(img.id)} alt={`${p.name} photo`} loading="lazy" /></a>)}</div>
          </section>
        )}

        {map && (
          <section className="pp-sec">
            <h2>Location</h2>
            <a className="pp-map" href={map} target="_blank" rel="noopener noreferrer">
              <span className="pp-file-ic"><Icon name="pin" /></span>
              <span className="grow"><strong>{p.location || 'See on map'}</strong><small>Open in Google Maps for directions</small></span>
              <Icon name="arrow" />
            </a>
          </section>
        )}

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
