// Company sign-in rules and privacy settings. Used on the server and in the browser.

export const TWO_FACTOR_RULES = [
  { id: 'off', label: 'Optional', hint: 'Anyone can switch it on for themselves.' },
  { id: 'admins', label: 'Owner and admins must use it', hint: 'They are asked to set it up the next time they open TAG CRM.' },
  { id: 'everyone', label: 'Everyone must use it', hint: 'Every teammate is asked to set it up the next time they open TAG CRM.' },
];
export const PASSWORD_MINS = [8, 10, 12, 14];

// A company's sign-in rules with defaults filled in.
export function securityOf(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    require2fa: TWO_FACTOR_RULES.some(r => r.id === s.require2fa) ? s.require2fa : 'off',
    passwordMin: PASSWORD_MINS.includes(Number(s.passwordMin)) ? Number(s.passwordMin) : 8,
    passwordMix: s.passwordMix === true,
  };
}

export const mustUse2fa = (rules, role) =>
  rules.require2fa === 'everyone' || (rules.require2fa === 'admins' && (role === 'owner' || role === 'admin'));

// Passwords people pick most; refused whatever the rules.
const COMMON = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'qwertyuiop', 'iloveyou', '11111111',
  '00000000', 'abcd1234', 'abc12345', 'admin123', 'welcome1', 'welcome123', 'india123', 'letmein1', 'sunshine', 'princess', 'football', 'baseball']);

// What is wrong with a new password under these rules, or null.
export function passwordProblem(password, rules = securityOf(null)) {
  const min = rules.passwordMin ?? 8;
  if (typeof password !== 'string' || password.length < min) return `Use a password of at least ${min} characters.`;
  if (password.length > 200) return 'That password is too long (200 characters at most).';
  if (rules.passwordMix && !(/[a-z]/i.test(password) && /\d/.test(password))) return 'Use both letters and numbers in the password.';
  if (COMMON.has(password.toLowerCase())) return 'That password is too easy to guess. Pick another.';
  return null;
}

export const passwordHint = rules => `${rules.passwordMin}+ characters${rules.passwordMix ? ', letters and numbers' : ''}`;

// ---------- privacy ----------
export const RETENTION_ACTIONS = [
  { id: 'off', label: 'Keep them' },
  { id: 'anonymise', label: 'Remove personal details, keep the counts' },
  { id: 'delete', label: 'Delete them completely' },
];
export const RETENTION_MONTHS = [6, 12, 18, 24, 36];
export const DEFAULT_NOTICE = 'I agree that {company} may call, WhatsApp, SMS or email me about my enquiry. I can ask them to stop or to delete my details at any time.';

export function privacyOf(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    notice: typeof p.notice === 'string' && p.notice.trim() ? p.notice.trim().slice(0, 600) : DEFAULT_NOTICE,
    retentionAction: RETENTION_ACTIONS.some(a => a.id === p.retentionAction) ? p.retentionAction : 'off',
    retentionMonths: RETENTION_MONTHS.includes(Number(p.retentionMonths)) ? Number(p.retentionMonths) : 12,
    retentionRanOn: typeof p.retentionRanOn === 'string' ? p.retentionRanOn : null,
  };
}

export const noticeText = (privacy, company) => privacy.notice.replaceAll('{company}', company);

export const CONSENT_SOURCES = ['Website form', 'Told us on a call', 'WhatsApp message', 'Email', 'Signed form', 'Walk-in', 'Ad form (Facebook/Google)', 'Other'];

// Why contacting a lead needs a second thought, or null. Email is outside the DND rules (they cover calls and SMS/WhatsApp).
export function contactWarning(lead, channel = 'call') {
  if (lead?.consent === 'withdrawn') return 'This person asked not to be contacted. Only contact them about something they asked for.';
  if (lead?.dnd && channel !== 'email') return 'This number is on Do Not Disturb (DND). Don’t call or message them to sell. Only contact them if they asked you to.';
  return null;
}
