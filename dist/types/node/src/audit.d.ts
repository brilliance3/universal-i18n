import type { LoadedApp } from './config.js';
export type AuditKind = 'hardcoded' | 'dynamic-key' | 'unused-key' | 'rtl-css';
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
export declare function auditApp(app: LoadedApp): AuditResult;
export declare function formatAudit(r: AuditResult, app?: string): string;
