/**
 * The four language settings an app keeps apart:
 * - UI language: menus and buttons (the person's choice, else the device languages; `resolveLocale`)
 * - device languages: what the OS reports, only an input to the UI language
 * - content language: what AI summaries, drafts and translations are written in (`resolveContentLanguage`)
 * - region: how dates, times, numbers and units are formatted, independent of the UI language
 *   (English UI in Korea: `en-KR`, 2026. 12. 31. style dates stay English words with Korean conventions)
 * Currency is never derived from the region: it is the currency of the price (store, server), see formatMoney.
 */
import { type LocaleTag } from './canonicalize.js';
import { type ContentLanguage, type ContentLanguageInput } from './content-language.js';
import { type LocaleResolution, type ResolveInput } from './resolve.js';
export type RegionPreference = {
    mode: 'device';
} | {
    mode: 'explicit';
    region: string;
};
export declare const DEVICE_REGION: RegionPreference;
/** An ISO 3166 region (KR) or UN M49 area (419), upper-cased; null when it is neither. */
export declare function normalizeRegion(region: string | null | undefined): string | null;
/** The region of a tag (`pt-BR` → BR, `zh-Hant-TW` → TW), or null. */
export declare function regionOf(tag: string | null | undefined): string | null;
/**
 * The locale to format with: the UI language with the region's conventions (`en` + KR → `en-KR`,
 * `zh-Hant` + HK → `zh-Hant-HK`, `pt-BR` + PT → `pt-PT`). Without a region, the UI locale itself.
 * Falls back to the UI locale when Intl does not accept the combination.
 */
export declare function formattingLocale(uiLocale: LocaleTag, region: string | null | undefined): LocaleTag;
export type LocaleSettingsInput = ResolveInput & {
    /** Region for formatting: the person's choice, else the device region, else the UI locale's own region. */
    regionPreference?: RegionPreference;
    /** The device's region (expo `readDeviceRegion`, browser `browserRegion`). */
    deviceRegion?: string | null;
    /** Content language settings; omitted, content follows the UI language. */
    content?: Omit<ContentLanguageInput, 'uiLocale'>;
};
export type LocaleSettings = {
    ui: LocaleResolution;
    content: ContentLanguage;
    region: string | null;
    regionSource: 'explicit' | 'device' | 'ui' | 'none';
    /** Pass to Intl / formatDateTime / formatMoney for dates, times and numbers. */
    formatLocale: LocaleTag;
};
/** Resolves UI language, content language and formatting region separately, so one never silently changes another. */
export declare function resolveLocaleSettings(input: LocaleSettingsInput): LocaleSettings;
