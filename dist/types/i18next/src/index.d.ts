/**
 * @universal-i18n/i18next — the translator, on i18next, configured per app: resources, namespaces,
 * critical namespaces and the fallback chain are the app's.
 *
 * Missing text policy: a non-critical key missing in the chosen locale falls back along its chain
 * (pt-AO → pt-PT → [source] → en) and is reported; a key missing in a critical namespace (payment,
 * consent, sign-in…), or missing everywhere, renders a visible ⟦key⟧ marker and is reported — never
 * silently replaced.
 */
import { type i18n as I18nInstance } from 'i18next';
import { type Interpolation, type Params, type ResourceTree } from '../../core/src/index.js';
export type LocaleResources = Readonly<Record<string, ResourceTree>>;
export type MissingReport = {
    locale: string;
    key: string;
    /** `fallback`: shown from the fallback chain because the locale lacked a non-critical key. */
    reason: 'key' | 'param' | 'fallback';
    param?: string;
};
export type Translator<K extends string = string> = {
    locale: string;
    /** The underlying i18next instance, for react-i18next's <I18nextProvider> / <Trans>. */
    instance: I18nInstance;
    t: (key: K, params?: Params) => string;
};
export type I18nConfig = {
    /** Bundled resources by locale tag: `{ en: { common: {...}, auth: {...} }, ko: {...} }`. */
    resources: Readonly<Record<string, LocaleResources>>;
    /** Locale whose text defines the keys (registry `keySource`). */
    keySource: string;
    /** Namespaces the app loads. Default: every namespace of the key source. */
    namespaces?: readonly string[];
    /** Namespaces that never fall back to another language. Default none. */
    critical?: readonly string[];
    defaultNS?: string;
    /** End of every chain (registry `fallbacks`). Default `['en']`. */
    fallbacks?: readonly string[];
    /** `single` `{name}` (default) or i18next's `double` `{{name}}`. */
    interpolation?: Interpolation;
    /** `.` by default. `false` for apps whose keys are sentences (e.g. Korean sentences as keys). */
    keySeparator?: string | false;
    nsSeparator?: string | false;
};
export declare function createI18n<K extends string = string>(config: I18nConfig): {
    namespaces: readonly string[];
    critical: readonly string[];
    namespaceOf: (key: string) => string | undefined;
    createI18nInstance: (locale: string, messages?: Partial<Record<string, LocaleResources>>) => I18nInstance;
    createTranslator: (locale: string, options?: {
        messages?: LocaleResources;
        onMissing?: (report: MissingReport) => void;
    }) => Translator<K>;
};
export type AppI18n<K extends string = string> = ReturnType<typeof createI18n<K>>;
