// Template placeholders, shared by the browser (previews) and the server (sending).
// {name}, {first_name}… come from the lead and the person sending; any lead detail works too,
// by its label: {project}, {budget}, {city} (any case, spaces as _ or left in).

export const CHANNELS = {
  whatsapp: { label: 'WhatsApp', icon: 'whatsapp' },
  email: { label: 'Email', icon: 'mail' },
  sms: { label: 'SMS', icon: 'chat' },
};

export const PLACEHOLDERS = [
  ['{first_name}', 'Lead’s first name'],
  ['{name}', 'Lead’s full name'],
  ['{phone}', 'Lead’s phone'],
  ['{email}', 'Lead’s email'],
  ['{stage}', 'Lead’s stage'],
  ['{source}', 'Where the lead came from'],
  ['{agent}', 'Your name'],
  ['{agent_phone}', 'Your phone'],
  ['{company}', 'Your company'],
];

const key = s => String(s).toLowerCase().replace(/[\s_-]+/g, '');

// Fills {placeholders}. Unknown ones become empty, so a lead never sees "{project}".
export function fillTemplate(text, { lead = {}, agent = {}, company = '' } = {}) {
  const details = Object.fromEntries(Object.entries(lead.details ?? {}).map(([k, v]) => [key(k), v]));
  const values = {
    firstname: String(lead.name ?? '').trim().split(/\s+/)[0] ?? '',
    name: lead.name ?? '', phone: lead.phone ?? '', email: lead.email ?? '', stage: lead.status ?? lead.stage ?? '',
    source: lead.source ?? '', agent: agent.name ?? '', agentphone: agent.phone ?? '', company: company ?? '',
  };
  return String(text ?? '').replace(/\{([^{}\n]{1,40})\}/g, (_, raw) => {
    const k = key(raw);
    const v = k in values ? values[k] : details[k];
    return v === undefined || v === null ? '' : String(v);
  });
}

// The placeholders a text uses, in order, without repeats: "{first_name}, …{project}" → ['{first_name}', '{project}'].
export const usedPlaceholders = text => [...new Set(String(text ?? '').match(/\{[^{}\n]{1,40}\}/g) ?? [])];

// "9876543210" → "919876543210": the number in international form, without "+", for WhatsApp and SMS.
export function intlNumber(phone) {
  let digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length === 10) digits = '91' + digits;
  if (digits.length === 11 && digits.startsWith('0')) digits = '91' + digits.slice(1);
  return digits;
}
