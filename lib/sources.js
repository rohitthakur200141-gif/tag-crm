// Kinds of lead source, shared by server and browser.
// `source` is the label new leads get; `secrets` are values kept on the server (shown: true means safe to show back).
export const SOURCE_KINDS = {
  website: { label: 'Website form', icon: 'globe', blurb: 'A ready form page to link or put on your site', source: 'Website', group: 'Your website' },
  facebook: { label: 'Facebook & Instagram ads', icon: 'meta', blurb: 'Leads from Meta lead ads, the moment they come in', source: 'Facebook ad', group: 'Ads',
    secrets: { verifyToken: { auto: true, shown: true }, pageToken: { label: 'Page access token' }, appSecret: { label: 'App secret (optional, recommended)' } } },
  google: { label: 'Google Ads lead forms', icon: 'search', blurb: 'Leads from lead form assets in Google Ads', source: 'Google ad', group: 'Ads',
    secrets: { googleKey: { auto: true, shown: true } } },
  indiamart: { label: 'IndiaMART', icon: 'briefcase', blurb: 'Buyer enquiries from your IndiaMART seller account', source: 'IndiaMART', group: 'Portals',
    secrets: { crmKey: { label: 'CRM key (for “Fetch now”)' } } },
  justdial: { label: 'JustDial', icon: 'phone', blurb: 'Enquiries pushed from your JustDial listing', source: 'JustDial', group: 'Portals' },
  portal: { label: '99acres, MagicBricks, Housing…', icon: 'building', blurb: 'Any portal or CRM partner that can send leads to a web address', source: 'Portal', group: 'Portals' },
  zapier: { label: 'Zapier, Make or Pabbly', icon: 'bolt', blurb: 'Connect 5,000+ apps without code', source: 'Zapier', group: 'Apps' },
  sheets: { label: 'Google Sheets & Forms', icon: 'table', blurb: 'New rows in a sheet become leads every few minutes', source: 'Google Sheets', group: 'Apps' },
  api: { label: 'API for your developer', icon: 'key', blurb: 'Send leads from your own app or website code', source: 'API', group: 'Apps' },
};
export const SOURCE_IDS = Object.keys(SOURCE_KINDS);
export const PORTALS = ['99acres', 'MagicBricks', 'Housing.com', 'NoBroker', 'Square Yards', 'CommonFloor', 'Shiksha', 'PolicyBazaar', 'Other portal'];

// Extra questions a website form can ask, besides name and phone.
export const FORM_BASICS = ['Email', 'City', 'Message'];
