import { type LocaleTag } from './canonicalize.js';
import { type TextDirection } from './direction.js';
import { type ChainOptions } from './locale-chain.js';
import { type LanguagePreference } from './preference.js';
/** Where the shown text comes from. */
export type PackOrigin = 'bundled' | 'remote' | 'fallback';
export type LocaleResolution = {
    /** What the person asked for: their explicit choice, or the device language that matched (else the first one). */
    requestedLocale: LocaleTag | null;
    /** The text actually shown. */
    resolvedLocale: LocaleTag;
    source: 'explicit' | 'device' | 'fallback';
    /** Where missing text is looked up next, ending in the last fallback (English by default). */
    fallbackChain: LocaleTag[];
    direction: TextDirection;
    packSource: PackOrigin;
};
export type ResolveInput = ChainOptions & {
    preference: LanguagePreference;
    /** Device preferred languages in OS order (the per-app language, when set, comes first). */
    deviceLocales: readonly string[];
    /** Locales with text in the app (registry: active, bundled). */
    bundledLocales: readonly LocaleTag[];
    /** Locales with a downloadable pack (remote manifest) or one already cached on the device. */
    remoteLocales?: readonly LocaleTag[];
};
/**
 * Order: explicit choice in the app → OS app language / device languages in order → the last
 * fallback (English). Each candidate is canonicalized and tried with its fallback chain
 * (es-BO → es, zh-TW → zh-Hant-TW → zh-Hant, pt-AO → pt-PT).
 */
export declare function resolveLocale(input: ResolveInput): LocaleResolution;
