import { type Tree, type ValidateOptions } from './validate.js';
export declare function canonicalJson(value: unknown): string;
export declare function packChecksum(namespaces: unknown): string;
export type PackAnalysis = {
    /** Problems that block publishing or using the pack. */
    errors: string[];
    missingKeys: number;
    /** Present source keys / all source keys, 0–1. */
    uiCoverage: number;
    /** Every key of the critical namespaces (e.g. sign-in, payment, consent) is present. */
    criticalComplete: boolean;
};
export type PackExpectation = {
    locale: string;
    packVersion: number;
    checksum: string;
};
export type PackFile = {
    format: 1;
    locale: string;
    packVersion: number;
    namespaces: Record<string, unknown>;
};
export type PackToolsConfig = ValidateOptions & {
    /** The key source text (one locale's namespaces), e.g. English. */
    source: Readonly<Record<string, Tree>>;
    /** Namespaces a pack may contain, in order. Default: every namespace of the source. */
    namespaces?: readonly string[];
    /** Namespaces whose text never falls back to another language: a pack must have every key. */
    critical?: readonly string[];
};
export type PackTools<M = Record<string, Tree>> = {
    namespaces: readonly string[];
    analyzePack(locale: string, namespaces: unknown): PackAnalysis;
    verifyPackFile(file: unknown, expected: PackExpectation): {
        ok: true;
        messages: M;
    } | {
        ok: false;
        reason: string;
    };
    buildPackNamespaces(locale: string, translate: (text: string, key: string) => string): Record<string, Tree>;
};
/** Pack integrity tools for one app (its source text, namespaces and critical namespaces). */
export declare function createPackTools<M = Record<string, Tree>>(config: PackToolsConfig): PackTools<M>;
