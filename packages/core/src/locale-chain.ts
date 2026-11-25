import { formatLocale, parseLocale, type LocaleTag } from './canonicalize';

/** The last language of every chain unless an app configures otherwise. */
export const ULTIMATE_FALLBACK: LocaleTag = 'en';

/**
 * Parent locales that are not simply "drop the last subtag" (CLDR parent locales, simplified):
 * Portuguese outside Brazil follows European Portuguese.
 */
function regionalParent(language: string, region: string | undefined): LocaleTag | null {
  if (language === 'pt' && region && region !== 'BR' && region !== 'PT') return 'pt-PT';
  return null;
}

export type ChainOptions = {
  /**
   * Languages appended after the tag's own parents, in order. Default `['en']`.
   * An app whose source text is Korean uses `['ko', 'en']`: missing text is looked up in the source
   * language first and in English last.
   */
  fallbacks?: readonly LocaleTag[];
};

/**
 * Fallback chain for one tag, most specific first and always ending in the last fallback:
 * `es-AR` → es-AR, es, en · `fr-BE` → fr-BE, fr, en · `pt-AO` → pt-AO, pt-PT, pt, en ·
 * `zh-Hant-HK` → zh-Hant-HK, zh-Hant, en. With `fallbacks: ['ko', 'en']`: `ja` → ja, ko, en.
 */
export function fallbackChain(tag: LocaleTag, options: ChainOptions = {}): LocaleTag[] {
  const tail = options.fallbacks?.length ? options.fallbacks : [ULTIMATE_FALLBACK];
  const p = parseLocale(tag);
  if (!p) return [tail[tail.length - 1]!];
  const chain: LocaleTag[] = [];
  const push = (t: LocaleTag | null) => {
    if (t && !chain.includes(t)) chain.push(t);
  };
  push(formatLocale(p));
  if (p.variants.length) push(formatLocale({ ...p, variants: [] }));
  push(regionalParent(p.language, p.region));
  if (p.script) {
    // A script is never dropped: `sr-Latn` text is not `sr` (Cyrillic), `zh-Hant` is not `zh`.
    push(`${p.language}-${p.script}`);
  } else {
    push(p.language);
  }
  for (const t of tail) push(t);
  return chain;
}

/** The language every chain ends with. */
export function lastFallback(options: ChainOptions = {}): LocaleTag {
  const tail = options.fallbacks?.length ? options.fallbacks : [ULTIMATE_FALLBACK];
  return tail[tail.length - 1]!;
}
