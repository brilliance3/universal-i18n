import { type TextDirection } from './direction.js';
export type LocaleStatus = 'active' | 'planned' | 'disabled';
export type LocaleTier = 'bundled' | 'remote';
/** source: written by the team · reviewed: native-speaker reviewed · draft: team draft pending review · machine: machine translated. */
export type ReviewStatus = 'source' | 'reviewed' | 'draft' | 'machine';
/**
 * What a language's translation is trusted for. `ui` is ordinary text; `payment` and `legal` need
 * reviewed text (never machine translation). Apps may add their own boolean features.
 */
export type LocaleFeatures = {
    ui: boolean;
    payment: boolean;
    legal: boolean;
} & Record<string, boolean>;
/** One language as an app ships it. Names and direction default to the platform's language facts. */
export type RegistryLocale = {
    tag: string;
    englishName?: string;
    nativeName?: string;
    direction?: TextDirection;
    tier: LocaleTier;
    status: LocaleStatus;
    reviewStatus: ReviewStatus;
    packVersion: number;
    features: LocaleFeatures;
};
/** An app's registry file (`locales/registry.json`). */
export type LocaleRegistry = {
    /** Language whose text defines the keys (the source of the key types). */
    keySource: string;
    /** Language translators translate from. */
    translationSource: string;
    /**
     * The end of every fallback chain, in order. `fallback: 'en'` is the same as `fallbacks: ['en']`.
     * An app written in Korean uses `['ko', 'en']`: source language first, English last.
     */
    fallback?: string;
    fallbacks?: string[];
    locales: RegistryLocale[];
};
export type ResolvedRegistryLocale = Required<Pick<RegistryLocale, 'englishName' | 'nativeName' | 'direction'>> & RegistryLocale;
export type Registry = {
    raw: LocaleRegistry;
    fallbacks: string[];
    locales: ResolvedRegistryLocale[];
    /** Languages whose text ships inside the app: `active` and `bundled`. Only these are offered as supported. */
    bundledLocales: string[];
    /** `active` languages delivered as remote packs. */
    remoteLocales: string[];
    entry(tag: string): ResolvedRegistryLocale | undefined;
};
/** Reads an app registry; names and direction come from the platform facts when the app omits them. */
export declare function createRegistry(raw: LocaleRegistry): Registry;
/**
 * Registry gate: canonical unique tags, directions that match the
 * script, names, known statuses, payment/legal never on machine translation, an active remote
 * language has a published pack, and the key source and fallbacks are active bundled languages.
 */
export declare function checkRegistry(raw: LocaleRegistry): string[];
/**
 * Critical translation gate: payment and legal text only in a language
 * whose translation is trusted for it. Always: never on machine translation. With `release`:
 * only `source` or `reviewed` text (drafts must pass native review first).
 */
export declare function checkCritical(raw: LocaleRegistry, release: boolean): string[];
