import type { LoadedApp } from './config.js';
export declare const CHECK_REPORT_SCHEMA_VERSION = "1.0";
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
    locales: {
        registered: number;
        shipped: string[];
        remoteActive: string[];
        planned: string[];
        disabled: string[];
    } | null;
    coverage: LocaleCoverage[];
    critical: string[];
    runtime: {
        screens: 'not-run';
        devices: 'not-run';
    };
    limitations: string[];
    generatedAt: string;
    contentDigest: string;
};
/** The version of this installed package: the nearest package.json named universal-i18n above this module. */
export declare function toolVersion(): string;
/** Per-language counts against the key source. The source language counts as fully translated. */
export declare function localeCoverage(app: LoadedApp): LocaleCoverage[];
/** The machine-readable result of `check`: the same errors and exit decision, plus coverage and provenance. */
export declare function checkReport(app: LoadedApp, opts?: {
    release?: boolean;
    now?: Date;
}): CheckReport;
/** The report for a config that could not be read (exit 2). */
export declare function checkErrorReport(message: string, opts?: {
    release?: boolean;
    now?: Date;
}): CheckReport;
