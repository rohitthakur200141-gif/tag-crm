// A mobile number someone can be called on, as +<country code><number>: "98765 43210" and "098765 43210" both become
// +919876543210. Numbers outside India need their country code. Null when it can't be a mobile number.
export function mobileNumber(value) {
  const raw = String(value ?? '').trim(), digits = raw.replace(/\D/g, '');
  const indian = digits.replace(/^(?:0|91)(?=\d{10}$)/, '');
  if (/^[6-9]\d{9}$/.test(indian)) return '+91' + indian;
  return raw.startsWith('+') && !digits.startsWith('91') && digits.length >= 8 && digits.length <= 15 ? '+' + digits : null;
}
