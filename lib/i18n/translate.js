// Translation: the English text is the key. t('Call queue') gives the chosen language's words, or the English
// when there's no translation yet, so screens can be translated a batch at a time.
// Values go in with {name}: t('Hello, {name}', { name }). Counts use separate keys (e.g. '1 day left' / '{n} days left').
export function makeT(dict) {
  const d = dict ?? {};
  return function t(text, vars) {
    if (typeof text !== 'string') return text;
    let out = d[text] ?? text;
    if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
    return out;
  };
}
// "1 day left" / "3 days left": picks the key by count, then fills in {n}.
export const plural = (t, n, one, many) => t(n === 1 ? one : many, { n });
