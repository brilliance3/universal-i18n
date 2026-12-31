import type { LoadedApp } from './config.js';
/**
 * Layout results of a real render by design-system (`bds render --locales … --json`), read into check.
 * Only the rules where translated text breaks a screen count here; contrast, target size and names stay
 * with design-system.
 */
export declare const LAYOUT_RULES: readonly ["render/overflow-x", "render/text-clipped", "render/load-failed", "render/page-error"];
export type RenderFinding = {
    locale: string;
    route: string | null;
    viewport: string;
    rule: string;
    severity: string;
    selector: string | null;
    detail: string | null;
};
export type RenderEvidence = {
    tool: string;
    toolVersion: string | null;
    report: string;
    reportSha256: string;
    status: 'pass' | 'fail' | 'not-run';
    browser: string | null;
    /** Per rendered locale: screens and layout findings (high or medium severity). */
    locales: Array<{
        locale: string;
        registered: boolean;
        screens: number;
        findings: number;
    }>;
    /** Shipped languages with no rendered screen. */
    notRendered: string[];
    findings: RenderFinding[];
};
export declare class RenderEvidenceError extends Error {
}
export declare function readRenderEvidence(app: LoadedApp, file: string): RenderEvidence;
/**
 * check errors for the layout findings of registered languages, named by language (`ar: …`) like the other
 * per-language errors. Findings of unregistered locales (pseudo en-XA) are in the evidence, not errors.
 */
export declare function renderErrors(e: RenderEvidence): string[];
