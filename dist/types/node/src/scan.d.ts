import { type InterpolationStyle } from '../../core/src/index.js';
import { type AuditResult } from './audit.js';
export declare const SCAN_REPORT_SCHEMA_VERSION = "1.0";
export type Confidence = 'high' | 'medium' | 'low';
export type ScanLayout = 'file-per-language' | 'folders' | 'flat';
export type ScanFindingKind = 'missing' | 'empty' | 'extra-key' | 'placeholder' | 'plural' | 'script' | 'broken-text' | 'long-text' | 'plural-candidate';
export type ScanFinding = {
    kind: ScanFindingKind;
    locale: string | null;
    file: string | null;
    key: string | null;
    message: string;
    severity: 'error' | 'warning' | 'info';
    confidence: Confidence;
};
export type ScanLanguage = {
    tag: string;
    /** Folder part the files came from (`bundled`, `remote`), or null for a one-part catalog. */
    part: string | null;
    direction: 'ltr' | 'rtl';
    /** From a registry next to the catalogs; `unknown` without one. */
    status: string;
    shipped: boolean;
    reviewStatus: string;
    files: number;
    keys: number;
    translated: number;
    missing: number;
    /** Percent of the base keys present; null when the base has no keys (never 100 by default). */
    completion: number | null;
    problems: number;
    broken: number;
    sameAsBase: number;
    longer: number;
    criticalMissing: null;
};
export type ScanReport = {
    schemaVersion: string;
    kind: 'universal-i18n.scan';
    producer: {
        toolId: 'universal-i18n';
        version: string;
    };
    mode: 'zero-config';
    readOnly: true;
    targetCommit: string | null;
    status: 'pass' | 'fail' | 'unknown';
    errors: string[];
    catalogs: Array<{
        dir: string;
        parts: string[];
        layout: ScanLayout;
        languages: string[];
        namespaces: string[];
        keys: number;
        confidence: Confidence;
        evidence: string[];
        analysed: boolean;
    }>;
    baseLanguage: {
        tag: string | null;
        confidence: Confidence;
        evidence: string[];
        alternatives: string[];
    };
    interpolation: {
        style: InterpolationStyle;
        icu: number;
        confidence: Confidence;
    };
    plurals: {
        style: 'suffix' | 'icu' | 'mixed' | 'none';
        keys: number;
        candidates: number;
    };
    coverage: ScanLanguage[];
    findings: ScanFinding[];
    audit: AuditResult & {
        sources: string[];
        unusedConfidence: Confidence;
        dataText: {
            count: number;
            files: Array<{
                file: string;
                count: number;
            }>;
            confidence: Confidence;
        };
    };
    rtl: {
        languages: string[];
        handlesDirection: boolean | null;
        evidence: string[];
        physicalCss: number;
        confidence: Confidence;
    };
    otherResources: string[];
    thresholds: {
        longText: {
            ratio: number;
            minExtra: number;
        };
    };
    limitations: string[];
    generatedAt: string;
    contentDigest: string;
};
export type ScanOptions = {
    root: string;
    catalogs?: string;
    source?: string;
    sources?: string[];
    now?: Date;
};
/** A language tag Intl knows (`en`, `pt-BR`, `zh-Hans`, `pt_BR`), canonical form; null otherwise (`ui`, `common`). */
export declare function languageTag(s: string): string | null;
export declare function scanApp(opts: ScanOptions): ScanReport;
export declare function formatScan(r: ScanReport): string;
