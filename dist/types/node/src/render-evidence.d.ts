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
    /** registered: matched a registry language; gating: that language is active, so its findings are check errors. */
    locales: Array<{
        locale: string;
        registered: boolean;
        gating: boolean;
        screens: number;
        findings: number;
    }>;
    /** Rendered locales that match no registered language (pseudo locales excluded): their findings gate nothing. */
    unmatched: string[];
    /** Shipped languages with no rendered screen. */
    notRendered: string[];
    findings: RenderFinding[];
};
export declare class RenderEvidenceError extends Error {
}
export declare function readRenderEvidence(app: LoadedApp, file: string): RenderEvidence;
/**
 * check errors for the layout findings of active registry languages, named by language (`ar: …`) like the other
 * per-language errors. Findings of unregistered locales (pseudo en-XA) are in the evidence, not errors.
 */
export declare function renderErrors(e: RenderEvidence): string[];
/** Active registry languages with a layout finding: not release-ready (by the finding's locale, never by message text). */
export declare function renderBlocked(e: RenderEvidence): string[];
