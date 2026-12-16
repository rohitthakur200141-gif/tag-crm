// Roles and permission switches, shared by the server and the browser.
// owner and admin: everything. manager: the teams they lead. agent: their own leads.

export const ROLES = [
  { id: 'owner', label: 'Owner', hint: 'Runs the account, billing and everything else.' },
  { id: 'admin', label: 'Admin', hint: 'Sees every lead and manages the team and settings.' },
  { id: 'manager', label: 'Manager', hint: 'Sees and assigns the leads of the teams they lead.' },
  { id: 'agent', label: 'Caller', hint: 'Sees only the leads given to them.' },
];
export const roleLabel = id => ROLES.find(r => r.id === id)?.label ?? id;

export const PERMISSIONS = [
  { key: 'export', label: 'Can download to Excel', hint: 'Leads, deals and reports they can see.' },
  { key: 'delete', label: 'Can delete', hint: 'Leads and deals they can see.' },
  { key: 'seePhones', label: 'Can see full phone numbers', hint: 'Off: numbers show as 98•••••210. Calling still works, and each reveal is logged.' },
  { key: 'editOthersDeals', label: 'Can edit other people’s deals', hint: 'Deals on their leads that someone else owns.' },
];

const DEFAULTS = {
  manager: { export: true, delete: false, seePhones: true, editOthersDeals: true },
  agent: { export: true, delete: false, seePhones: true, editOthersDeals: false },
};
const ALL = { export: true, delete: true, seePhones: true, editOthersDeals: true };

// The switches that apply to a person: owners and admins always have all of them.
export function permissionsFor(role, saved = {}) {
  if (role === 'owner' || role === 'admin') return { ...ALL };
  const base = DEFAULTS[role] ?? DEFAULTS.agent;
  const out = {};
  for (const k of Object.keys(ALL)) out[k] = typeof saved?.[k] === 'boolean' ? saved[k] : base[k];
  return out;
}

export const isAdminRole = role => role === 'owner' || role === 'admin';
// Owners, admins and managers: people who look after others.
export const isLead = user => isAdminRole(user?.role) || user?.role === 'manager';

// "98•••••210": enough to recognise, not enough to copy.
export function maskPhone(phone) {
  const s = String(phone ?? '');
  const digits = s.replace(/\D/g, '');
  if (digits.length < 6) return '•'.repeat(digits.length);
  return (s.startsWith('+') ? '+' : '') + digits.slice(0, 2) + '•'.repeat(digits.length - 5) + digits.slice(-3);
}
