import Icon from './icons';
import { AUTOMATION, SUPPORT_EMAIL } from '@/lib/plans';

// Automation is a separate, paid set-up (not part of Calling, Team or the trial). Shown on Pricing, Plan & billing,
// and in place of the Automations page until it's switched on for the company (companies.automations_on, see DEPLOY.md).
export default function AutomationAddon({ company = '', heading = 'Automation, set up for you' }) {
  const mail = (kind) => `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`${kind}: quote request`)}&body=${encodeURIComponent(
    `Hi TAG CRM team,\n\nPlease send me a quote for: ${kind}\n\nCompany: ${company}\nMy phone number: \nWhat I want it to do: \n`)}`;
  return (
    <section className="card addon" aria-labelledby="addon-title">
      <div className="card-head"><div className="head-ico"><Icon name="bolt" /></div>
        <div className="grow"><h2 id="addon-title">{heading}</h2><span className="hint">Paid separately. Not included in Calling, Team or the free trial.</span></div></div>
      <div className="addon-grid">
        {AUTOMATION.options.map(o => (
          <div key={o.id} className="addon-item">
            <h3>{o.name}</h3>
            <div className="addon-price">{o.from ? <><small>Starts from</small><b>₹{o.from.toLocaleString('en-IN')}</b> <small className="once">one-time</small></> : <><small>Depends on what you want</small><b>Custom quote</b></>}</div>
            <p>{o.blurb}</p>
            <a className="btn btn-block" href={mail(o.name)}><Icon name="mail" />Get a quote</a>
          </div>
        ))}
      </div>
      <p className="hint addon-note">Your final price depends on what you need. Or write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    </section>
  );
}
