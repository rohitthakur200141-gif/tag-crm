// The languages TAG CRM speaks: shared by the server and the browser.
// speech: the voice language for Ask TAG's spoken plan and reminders (browser text-to-speech).
export const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English', speech: 'en-IN' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', speech: 'hi-IN' },
  { code: 'mr', name: 'Marathi', native: 'मराठी', speech: 'mr-IN' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', speech: 'gu-IN' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', speech: 'ta-IN' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', speech: 'te-IN' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', speech: 'kn-IN' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', speech: 'bn-IN' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം', speech: 'ml-IN' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', speech: 'pa-IN' },
];
export const LANG_CODES = LANGUAGES.map(l => l.code);
export const isLang = code => LANG_CODES.includes(code);
export const langInfo = code => LANGUAGES.find(l => l.code === code) ?? LANGUAGES[0];
export const LANG_COOKIE = 'tag_lang';

// For Claude: "Reply in Hindi …" so Ask TAG answers in the person's language. Nothing for English.
export function replyLanguageRule(code) {
  const l = langInfo(code);
  if (l.code === 'en') return '';
  return `\n- Language: always reply in ${l.name} (${l.native}), written in its own script, in simple everyday words a salesperson uses. Keep names of people, companies and places, phone numbers, amounts and times as they are. Common English sales words (lead, callback, site visit, follow-up) may stay in English if that is how people say them.`;
}
