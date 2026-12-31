import type { LoadedApp } from './config.js';
export declare const DELTA_SCHEMA_VERSION = "1.0";
/**
 * What a language needs for one changed source key.
 * - `translate`: the language lacks the key (a new key, or a plural form) or its text predates the source change
 * - `review`: source and translation both changed since the ref: someone translated it, a person should check it
 */
export type DeltaAction = 'translate' | 'review';
export type DeltaTask = {
    ns: string;
    key: string;
    /** added: the key is new since the ref; changed: its source text changed. */
    change: 'added' | 'changed';
    action: DeltaAction;
    critical: boolean;
    /** The source forms now (a plural key has several) and at the ref (null for an added key). */
    source: Record<string, string>;
    sourceBefore: Record<string, string> | null;
    /** The language's forms now, or null when it has none. */
    current: Record<string, string> | null;
    placeholders: string[];
};
export type DeltaLanguage = {
    tag: string;
    status: string;
    reviewStatus: string;
    tasks: DeltaTask[];
    /** Characters of source text to send for translation (the translate tasks), and of the whole source catalog. */
    translateChars: number;
    fullChars: number;
};
/** `universal-i18n delta --since <ref> --json`. Described by `schemas/delta.schema.json`. */
export type DeltaReport = {
    schemaVersion: typeof DELTA_SCHEMA_VERSION;
    kind: 'universal-i18n.delta';
    /** The ref as given and the commit it named. The other side is the working tree (uncommitted changes included). */
    since: {
        ref: string;
        commit: string;
    };
    keySource: string;
    source: {
        added: string[];
        changed: string[];
        removed: string[];
    };
    languages: DeltaLanguage[];
};
export declare class DeltaSetupError extends Error {
}
/**
 * Source keys added, changed and removed since `ref`, and per language what each needs: only the changed
 * text goes to translation (`translate`), translations made in the same change go to a person (`review`).
 * Compares with the working tree. Plural forms count as one key. Disabled languages are left out.
 */
export declare function sourceDelta(app: LoadedApp, ref: string): DeltaReport;
/** Plain-text summary of a delta. */
export declare function formatDelta(d: DeltaReport): string;
