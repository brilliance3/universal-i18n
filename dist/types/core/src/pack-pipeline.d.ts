/**
 * Language-pack pipeline: source text → translation provider (placeholders protected) → integrity
 * checks → pack file. Business logic never depends on a specific provider, and no provider key ever
 * reaches an app: real providers run on a server or in a CLI.
 */
import type { PackTools } from './pack.js';
export interface TranslationProvider {
    readonly id: string;
    /** Translates English strings into `target` (BCP 47). Must return one string per input, in order. */
    translate(texts: string[], target: string): Promise<string[]>;
}
export declare class ProviderUnavailableError extends Error {
}
/** Marks text instead of translating it: for testing the pipeline and layouts, never for real users. */
export declare class MockTranslationProvider implements TranslationProvider {
    readonly id = "mock";
    translate(texts: string[]): Promise<string[]>;
}
/**
 * Real providers need a contract and server-side credentials (never in the app). They are
 * not wired until a provider is chosen and integrated against its official documentation.
 */
export declare class UnavailableTranslationProvider implements TranslationProvider {
    readonly id: 'google-cloud-translation' | 'llm';
    constructor(id: 'google-cloud-translation' | 'llm');
    translate(): Promise<string[]>;
}
export declare function providerFor(id: string): TranslationProvider;
/** `Hello {name}` → `Hello ⟦0⟧`, so a provider cannot translate or drop the placeholder name. */
export declare function protectPlaceholders(text: string): {
    text: string;
    names: string[];
};
export declare function restorePlaceholders(text: string, names: string[]): string;
export type GeneratedPack = {
    format: 1;
    locale: string;
    provider: string;
    generatedAt: string;
    namespaces: Record<string, unknown>;
};
export declare function generatePack(locale: string, provider: TranslationProvider, tools: Pick<PackTools<unknown>, 'analyzePack' | 'buildPackNamespaces'>, now?: () => Date): Promise<GeneratedPack>;
