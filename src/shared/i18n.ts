import type { Locale } from './types';
import fr, { type TranslationKey } from './locales/fr';
import en from './locales/en';

export type { TranslationKey };
export type TFunction = (key: TranslationKey, vars?: Record<string, string | number>) => string;

const dictionaries: Record<Locale, Record<string, string>> = { fr, en };

export function translate(locale: Locale, key: TranslationKey, vars?: Record<string, string | number>): string {
  const dict = dictionaries[locale] ?? fr;
  let text = dict[key] ?? fr[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.split(`{${k}}`).join(String(v));
    }
  }
  return text;
}

export function makeT(locale: Locale): TFunction {
  return (key, vars) => translate(locale, key, vars);
}
