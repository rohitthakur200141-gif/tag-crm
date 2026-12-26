// Names used in the admin panel, shared by server and browser.

// How a company stands. plan: on Solitaire, Imperial or Premium. waiting: joined, trial not started (auto-pay). blocked: by us.
export const STATES = { trial: 'Free trial', plan: 'On a plan', ended: 'Ended', waiting: 'Not started', blocked: 'Blocked' };

export const PEOPLE_SHOWS = { all: 'Everyone', today: 'Active today', nottoday: 'Not active today', week: 'Last 7 days', away: 'Away 7+ days', never: 'Never used', off: 'Switched off' };
export const COMPANY_SHOWS = { all: 'All', plan: 'On a plan', trial: 'Free trial', ended: 'Ended', quiet: 'Gone quiet', waiting: 'Not started', blocked: 'Blocked' };
export const COMPANY_SORTS = { new: 'Newest first', active: 'Last active', ends: 'Ending soonest', leads: 'Most leads', calls: 'Most calls', name: 'Name' };

export const ENQUIRY_STATES = { new: 'New', contacted: 'Contacted', customer: 'Became a customer', closed: 'Closed' };
export const ENQUIRY_FROM = { website: 'Website', crm: 'Inside the CRM', manual: 'Added by you' };

// [name, which actions (a pattern for the action's id, see AUDIT_ACTIONS in lib/audit.js)]
export const LOG_GROUPS = {
  auth: ['Signing in', '^auth\\.'],
  billing: ['Plans and payments', '^billing\\.'],
  team: ['Team', '^teams?\\.'],
  leads: ['Leads and deals', '^(leads?|deal|inventory|booking|partner|portal)\\.'],
  export: ['Downloads', '^export\\.|^privacy\\.export$'],
  settings: ['Settings and safety', '^(settings|security|privacy|dnd)\\.'],
  support: ['Done by us', '^support\\.'],
};

// A real day written YYYY-MM-DD (so not 2026-02-31).
export const isDay = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(v + 'T00:00Z').toJSON()?.slice(0, 10) === v;

export const PAID_BY = ['UPI', 'Bank transfer', 'Cash', 'Cheque', 'Other'];
export const ROLES = { owner: 'Owner', admin: 'Admin', manager: 'Manager', agent: 'Caller' };

// What was done in the panel (admin_log.action).
export const PANEL_ACTIONS = {
  'company.extend': 'Added days', 'company.plan': 'Changed a plan', 'company.end': 'Ended a plan', 'company.payment': 'Saved a payment', 'company.automation': 'Switched automation',
  'company.autopay_off': 'Cancelled auto-pay', 'company.note': 'Changed a note', 'company.block': 'Blocked a company', 'company.unblock': 'Opened a company again', 'company.delete': 'Deleted a company',
  'person.signout': 'Signed someone out', 'person.devices': 'Cleared device changes', 'person.twofactor': 'Switched off two-step sign-in', 'person.reset': 'Sent a password reset',
  'person.verify': 'Sent an email confirmation', 'person.off': 'Switched a login off', 'person.on': 'Switched a login on', 'person.edit': 'Corrected details', 'person.helper': 'Changed who opens this panel',
  'export.contacts': 'Downloaded contacts', 'export.companies': 'Downloaded companies', 'export.payments': 'Downloaded payments', 'export.enquiries': 'Downloaded enquiries',
  'contact.add': 'Saved a contact', 'contact.change': 'Changed a contact', 'contact.status': 'Moved an enquiry', 'contact.delete': 'Deleted a contact',
  'panel.open': 'Opened this panel', 'panel.password': 'Chose a new admin password',
  'notice.on': 'Message to all customers', 'notice.off': 'Message taken down',
};
