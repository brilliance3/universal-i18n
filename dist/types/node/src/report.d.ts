import type { LoadedApp } from './config.js';
import { type RenderEvidence } from './render-evidence.js';
export declare const CHECK_REPORT_SCHEMA_VERSION = "1.1";
/** Why a registered language cannot be released yet (see localeCoverage). */
export type ReleaseBlocker = 'not-active' | 'unreviewed' | 'missing-keys' | 'critical-missing' | 'broken-text' | 'review-outdated' | 'catalog-files' | 'release-check-failed';
export type LocaleCoverage = {
    tag: string;
    tier: string;
    status: string;
    reviewStatus: string;
    /** bundled and active: offered by the app. */
    shipped: boolean;
    keys: number;
    translated: number;
    missing: number;
    /** Missing keys in critical namespaces, which never fall back at runtime. */
    criticalMissing: number;
    /** Broken texts: placeholders, plural forms, empty values, foreign script. */
    problems: number;
    /** Translations identical to the source text that has words in it (loanwords and brand names are often fine: see `universal-i18n report <lang>`). */
    sameAsSource: number;
    /** Source texts used by several keys and translated differently between them. */
    inconsistent: number;
    /** Active, reviewed (or the source), complete, without broken text and, with a review lock, not changed since review. */
    releaseReady: boolean;
    /** Empty when releaseReady. */
    releaseBlockers: ReleaseBlocker[];
};
/** `universal-i18n check --json`. Described by `schemas/check-report.schema.json`. */
export type CheckReport = {
    schemaVersion: typeof CHECK_REPORT_SCHEMA_VERSION;
    kind: 'universal-i18n.check';
    /** version is "unknown" only when the installed files have no package.json (also in limitations). */
    producer: {
        toolId: 'universal-i18n';
        version: string;
    };
    targetCommit: string | null;
    worktreeDirty: boolean | null;
    mode: 'actual';
    release: boolean;
    status: 'pass' | 'fail' | 'error';
    errors: string[];
    notes: string[];
    /** registered is every language in the registry; releaseReady the ones verified for release (coverage[].releaseBlockers says why the others are not). */
    locales: {
        registered: number;
        shipped: string[];
        remoteActive: string[];
        planned: string[];
        disabled: string[];
        releaseReady: string[];
    } | null;
    /** Source texts used by more than one key (each may need the same translation). */
    sourceDuplicates: number;
    coverage: LocaleCoverage[];
    critical: string[];
    /** screens: not-run, or with `--render` the layout result of a design-system render (devices are never run here). */
    runtime: {
        screens: 'not-run' | 'pass' | 'fail';
        devices: 'not-run';
        render?: RenderEvidence;
    };
    limitations: string[];
    generatedAt: string;
    contentDigest: string;
};
/** The version of this installed package: the nearest package.json named universal-i18n above this module. */
export declare function toolVersion(): string;
/**
 * Source texts used by more than one key, as text → `ns:key` list. The plural forms of one key are one
 * key, compared by their `_other` form (`x_one` and `x_other` sharing a text is not a duplicate).
 */
export declare function sourceDuplicates(app: LoadedApp): Map<string, string[]>;
/** Findings that need a person to judge: translations equal to the source, and one source text translated differently. */
export declare function translationQuality(app: LoadedApp, tag: string, duplicates?: Map<string, string[]>): {
    sameAsSource: string[];
    inconsistent: Array<{
        source: string;
        translations: Record<string, string>;
    }>;
};
/**
 * Per-language counts against the key source. The source language counts as fully translated.
 * releaseReady separates a registered language from one verified for release: it must be active, its
 * text the source or reviewed (machine and draft never are), complete, without broken text, and with a
 * review lock, unchanged since a person approved it.
 */
export declare function localeCoverage(app: LoadedApp, opts?: {
    releaseErrors?: string[];
    duplicates?: Map<string, string[]>;
    extraErrors?: string[];
}): LocaleCoverage[];
/** The machine-readable result of `check`: the same errors and exit decision, plus coverage and provenance. */
export declare function checkReport(app: LoadedApp, opts?: {
    release?: boolean;
    now?: Date;
    render?: RenderEvidence;
}): CheckReport;
/** The report for a config that could not be read (exit 2). */
export declare function checkErrorReport(message: string, opts?: {
    release?: boolean;
    now?: Date;
}): CheckReport;
/** The per-language completeness table of `universal-i18n report` (Markdown). */
export declare function formatLocaleReport(r: CheckReport): string;
/** `universal-i18n report <language>`: the texts behind the counts, for a reviewer. */
export declare function formatLocaleDetail(app: LoadedApp, tag: string): string;
