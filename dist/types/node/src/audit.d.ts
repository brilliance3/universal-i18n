import type { AppConfig, LoadedApp } from './config.js';
export type AuditKind = 'hardcoded' | 'dynamic-key' | 'unused-key' | 'rtl-css' | 'locale-format';
export type AuditFinding = {
    kind: AuditKind;
    file: string;
    line: number;
    text: string;
    suggest?: string;
};
export type AuditResult = {
    findings: AuditFinding[];
    files: number;
    blocking: number;
};
/** Blanks out comments, keeping line numbers and string contents. `css` has no line comments. */
export declare function stripComments(text: string, css?: boolean): string;
/** What an audit needs. `auditApp` fills it from a loaded app; without a config, give only `root`. */
export type AuditInput = {
    root: string;
    /** Folders, extensions, ignored paths, translate functions. */
    audit?: AppConfig['audit'];
    /** Paths skipped besides `audit.ignore` (catalog folder, generated files). */
    skip?: string[];
    /** Language the app is written in; picks the script for string literals. Default `ko`. */
    keySource?: string;
    /** A right-to-left language is registered: report physical CSS directions. */
    rtl?: boolean;
    /** Source catalog keys, for `unused-key`. */
    keys?: Array<{
        ns: string;
        key: string;
    }>;
};
export declare function auditApp(app: LoadedApp): AuditResult;
export declare function auditSources(input: AuditInput): AuditResult;
export declare function formatAudit(r: AuditResult, app?: string): string;
