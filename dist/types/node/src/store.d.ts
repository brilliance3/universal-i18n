import type { LoadedApp } from './config.js';
export type StorePlatform = 'appStore' | 'googlePlay';
export type StoreListing = {
    appStore?: {
        name?: string;
        subtitle?: string;
        keywords?: string;
        promotionalText?: string;
        description?: string;
        releaseNotes?: string;
    };
    googlePlay?: {
        title?: string;
        shortDescription?: string;
        fullDescription?: string;
        releaseNotes?: string;
    };
};
/** Character limits (App Store Connect product page; Google Play store listing) and the required fields. */
export declare const STORE_FIELDS: Record<StorePlatform, Array<{
    field: string;
    max: number;
    required: boolean;
    file: string;
}>>;
/**
 * Store locale codes of the 39 languages (App Store Connect locale shortcodes, including the Bangla, Tamil,
 * Telugu and Urdu pages added in 2026; Google Play listing languages as fastlane supply names them).
 * null: App Store Connect has no Persian, Filipino, Swahili or Afrikaans product page. Override any entry in
 * the config; an override of null leaves that language off that store on purpose.
 */
export declare const STORE_LOCALES: Record<string, {
    appStore: string | null;
    googlePlay: string | null;
}>;
export declare function storeLocale(app: LoadedApp, tag: string, platform: StorePlatform): string | null;
export declare function readListing(app: LoadedApp, tag: string): StoreListing | null;
/** Errors for the listing files: limits and required fields always; a shipped language without one with --release. */
export declare function checkStoreListings(app: LoadedApp, release: boolean): {
    errors: string[];
    notes: string[];
};
/** Writes the listings of the shipped languages in the fastlane layout. Nothing is written when any listing has an error. */
export declare function exportStoreListings(app: LoadedApp, out: string): {
    files: string[];
    errors: string[];
};
/**
 * What to write per shipped language for a translator or translation tool: the key-source listing, the
 * store codes and the limits, for languages with no listing or one with errors.
 */
export declare function storeBrief(app: LoadedApp): {
    source: string;
    sourceListing: StoreListing | null;
    limits: typeof STORE_FIELDS;
    languages: Array<{
        tag: string;
        appStore: string | null;
        googlePlay: string | null;
        missing: boolean;
        errors: string[];
    }>;
};
