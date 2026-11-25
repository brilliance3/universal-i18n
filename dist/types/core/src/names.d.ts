import type { LocaleTag } from './canonicalize.js';
type Named = {
    nativeName?: string;
    englishName?: string;
} | undefined;
/**
 * Language names are always shown in their own language, never as flags, so anyone can find their
 * language whatever the current UI language is. Order: app registry entry → platform facts →
 * Intl.DisplayNames → the tag.
 */
export declare function nativeName(tag: LocaleTag, entry?: Named): string;
/** English name, for search ("Portuguese" finds Português). */
export declare function englishName(tag: LocaleTag, entry?: Named): string;
export {};
