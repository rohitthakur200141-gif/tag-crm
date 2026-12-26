// The logo, TAG | CRM: one picture, the same everywhere in the CRM and on the website. The supplied letters have a dark body and a
// shadow behind them, so they stand out on the pale pages. scripts/logo.html makes the picture; --mark in the CSS gives its size.
export default function Logo({ className = '' }) {
  return <img className={`logo ${className}`.trim()} src="/brand/tag-crm.webp" alt="TAG CRM · Taskaura Global" width={817} height={306} />;
}
