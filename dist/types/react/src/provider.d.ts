import { type ReactNode } from 'react';
import { type LanguagePreference, type LocaleFeatures, type LocaleResolution, type NormalizeOptions, type PackSource, type Registry, type TextDirection } from '../../core/src/index.js';
import type { AppI18n, LocaleResources, MissingReport, Translator } from '../../i18next/src/index.js';
import type { AvailableLanguage } from './picker.js';
import type { PreferenceStore } from './stores.js';
export type I18nContextValue<K extends string = string> = Translator<K> & {
    preference: LanguagePreference;
    /** Accepts a preference or a stored legacy form ('system', 'ko', 'auto' with `normalize`). */
    setPreference: (preference: LanguagePreference | string) => void;
    resolution: LocaleResolution;
    /** What "follow the device" would show. */
    deviceLocale: string;
    direction: TextDirection;
    /** What the shown language's translation is trusted for (payment/legal need reviewed text). */
    features: LocaleFeatures;
    /** Languages to offer: shipped ones plus downloadable packs. Never planned languages. */
    languages: AvailableLanguage[];
    /** A downloadable language: 'loading' while its pack is fetched (the fallback shows meanwhile). */
    packStatus: 'ready' | 'loading' | 'unavailable';
};
export declare function useI18n<K extends string = string>(): I18nContextValue<K>;
export type I18nProviderProps<K extends string = string> = {
    /** The app's translator factory (typed keys pass through to useI18n<K>()). */
    app: AppI18n<K>;
    registry: Registry;
    /** Device languages in OS order (see useBrowserLocales / the Expo adapter). */
    deviceLocales: readonly string[];
    store?: PreferenceStore | null;
    /** Preference to start with instead of the stored one (tests, embeds). */
    initialPreference?: LanguagePreference | string;
    normalize?: NormalizeOptions;
    /** Downloadable language packs (optional). */
    packSource?: PackSource<LocaleResources> | null;
    /** Calls back when the app returns to the foreground (manifest refresh at most hourly). */
    subscribeForeground?: (onForeground: () => void) => () => void;
    onMissing?: (report: MissingReport) => void;
    /** Called with the shown locale and direction (e.g. applyToDocument on the web). */
    onApply?: (locale: string, direction: TextDirection) => void;
    /** Re-reads the store when it changes outside the app (e.g. a portal writing its key). */
    subscribeStore?: (onChange: () => void) => () => void;
    children: ReactNode;
};
/**
 * Resolves the language (explicit choice → device languages in order → fallback), builds the
 * translator, keeps the choice in the store, and swaps in downloaded packs once verified.
 * Drafts and screen state survive a language change.
 */
export declare function I18nProvider<K extends string = string>(props: I18nProviderProps<K>): import("react/jsx-runtime").JSX.Element;
