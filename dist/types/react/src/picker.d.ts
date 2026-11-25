import { type LanguagePreference } from '../../core/src/index.js';
/**
 * Headless language-picker model (the platform's picker rules; each app draws it in its own design):
 * - language names in their own language, English name as subtitle, never flags;
 * - the English word "Language" (+ a globe icon in the UI) stays readable whatever the UI language;
 * - a "use device language" option first; accent-insensitive search on native name, English name, tag;
 * - only languages the app ships (registry `active`) are listed.
 */
export declare const UNIVERSAL_LANGUAGE_LABEL = "Language";
export declare function withUniversalLabel(localized: string): string;
export type AvailableLanguage = {
    tag: string;
    nativeName: string;
    englishName: string;
    remote?: boolean;
};
export type LanguageOption = {
    id: string;
    preference: LanguagePreference;
    /** Shown in the option's own language: set `lang={tag}` on the element. */
    title: string;
    subtitle: string;
    tag: string;
    selected: boolean;
    search: string;
};
/** Lower-cases and strips accents so "portugues" finds "Português". */
export declare const fold: (v: string) => string;
export declare function buildLanguageOptions(input: {
    languages: readonly AvailableLanguage[];
    preference: LanguagePreference;
    /** The language the device would get (shown in the "use device" subtitle). */
    deviceLocale: string;
    /** Current UI locale (the "use device" row is read in it). */
    locale: string;
    /** Localized "Use device language" and "Device: {language}" texts. */
    useDeviceLabel: string;
    deviceCurrentLabel: (language: string) => string;
}): {
    system: LanguageOption;
    languages: LanguageOption[];
};
/** Options to show for a search query: the device row only when not searching. */
export declare function filterLanguageOptions(model: {
    system: LanguageOption;
    languages: LanguageOption[];
}, query: string): LanguageOption[];
