import { type LocaleTag } from './canonicalize.js';
/**
 * 'system' follows the device language list; 'explicit' always wins.
 * Stored as `{ mode, locale }`; legacy values ('system' or a bare tag) are read by normalizePreference.
 */
export type LanguagePreference = {
    mode: 'system';
    locale?: null;
} | {
    mode: 'explicit';
    locale: LocaleTag;
};
export declare const SYSTEM_PREFERENCE: LanguagePreference;
export declare function explicitPreference(locale: LocaleTag): LanguagePreference;
export type NormalizeOptions = {
    /**
     * Stored strings that mean "follow the device" besides `'system'`, e.g. `'auto'`
     * or `''`. Defaults to none.
     */
    systemValues?: readonly string[];
};
/** Reads a stored preference, including the bare forms `'system'` and `'ko'`. Unknown input → system. */
export declare function normalizePreference(value: unknown, options?: NormalizeOptions): LanguagePreference;
