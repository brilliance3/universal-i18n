import { type LocaleTag } from './canonicalize.js';
/** The last language of every chain unless an app configures otherwise. */
export declare const ULTIMATE_FALLBACK: LocaleTag;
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
export declare function fallbackChain(tag: LocaleTag, options?: ChainOptions): LocaleTag[];
/** The language every chain ends with. */
export declare function lastFallback(options?: ChainOptions): LocaleTag;
