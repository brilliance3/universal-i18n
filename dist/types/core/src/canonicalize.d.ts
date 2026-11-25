/**
 * BCP 47 language tags are the only locale identifiers used (UI, API, storage).
 * This parser does not depend on `Intl.Locale`, which Hermes (React Native) does not provide;
 * it covers language, script, region and variants.
 */
export type LocaleTag = string;
export type ParsedLocale = {
    language: string;
    script?: string;
    region?: string;
    variants: string[];
};
/**
 * Parses a device or user supplied tag (`en_US`, `zh-TW`, `sr-Latn-RS`, `pt-br`). Returns null for
 * anything that is not a usable language tag. Extensions (`-u-…`, `-x-…`) and POSIX suffixes
 * (`.UTF-8`, `@euro`) are dropped: they never change which translation is shown.
 */
export declare function parseLocale(input: string | null | undefined): ParsedLocale | null;
export declare function formatLocale(p: ParsedLocale): LocaleTag;
/**
 * Canonical form: `en_US` → `en-US`, `zh_CN` → `zh-Hans-CN`, `zh-TW` → `zh-Hant-TW`, `iw` → `he`.
 * Returns null when the input is not a language tag.
 */
export declare function canonicalizeLocale(input: string | null | undefined): LocaleTag | null;
export declare function isLocaleTag(input: unknown): input is LocaleTag;
/** The language subtag only (`pt-BR` → `pt`). */
export declare function languageOf(tag: LocaleTag): string;
