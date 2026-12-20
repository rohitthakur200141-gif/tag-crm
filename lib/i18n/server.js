import 'server-only';
import { cookies } from 'next/headers';
import { LANG_COOKIE, isLang } from './languages';
import { makeT } from './translate';
import hi from './dicts/hi.json';
import mr from './dicts/mr.json';
import gu from './dicts/gu.json';
import ta from './dicts/ta.json';
import te from './dicts/te.json';
import kn from './dicts/kn.json';
import bn from './dicts/bn.json';
import ml from './dicts/ml.json';
import pa from './dicts/pa.json';

const DICTS = { hi, mr, gu, ta, te, kn, bn, ml, pa };

// The words for one language (English needs none). Only this one is sent to the browser.
export const dictFor = code => DICTS[code] ?? {};

// The language for a page: the signed-in person's choice, else the one picked on the sign-in page (cookie), else English.
// asked: ?lang=hi in the address, when someone arrives from the marketing website.
export async function pageLang(user = null, asked = null) {
  if (user?.language && isLang(user.language)) return user.language;
  if (isLang(asked)) return asked;
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(c) ? c : 'en';
}
export const serverT = code => makeT(dictFor(code));
