import { parseLocale, type LocaleTag } from './canonicalize';

export type TextDirection = 'ltr' | 'rtl';

/** Scripts written right to left. A script subtag decides first (`az-Arab` is RTL, `ku-Latn` is not). */
const RTL_SCRIPTS = new Set(['Arab', 'Hebr', 'Thaa', 'Syrc', 'Nkoo', 'Adlm', 'Rohg', 'Mand', 'Samr']);

/** Languages whose default script is right to left. */
const RTL_LANGUAGES = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'dv', 'yi', 'ckb', 'sd', 'ug', 'syr', 'arc', 'nqo']);

export function directionOf(tag: LocaleTag): TextDirection {
  const p = parseLocale(tag);
  if (!p) return 'ltr';
  if (p.script) return RTL_SCRIPTS.has(p.script) ? 'rtl' : 'ltr';
  return RTL_LANGUAGES.has(p.language) ? 'rtl' : 'ltr';
}
