/**
 * Language-pack pipeline: source text → translation provider (placeholders protected) → integrity
 * checks → pack file. Business logic never depends on a specific provider, and no provider key ever
 * reaches an app: real providers run on a server or in a CLI.
 */
import type { PackTools } from './pack';
import { pseudoLocalize } from './pseudo';
import { canonicalizeLocale } from './canonicalize';

export interface TranslationProvider {
  readonly id: string;
  /** Translates English strings into `target` (BCP 47). Must return one string per input, in order. */
  translate(texts: string[], target: string): Promise<string[]>;
}

export class ProviderUnavailableError extends Error {}

/** Marks text instead of translating it: for testing the pipeline and layouts, never for real users. */
export class MockTranslationProvider implements TranslationProvider {
  readonly id = 'mock';
  async translate(texts: string[]): Promise<string[]> {
    return texts.map((t) => pseudoLocalize(t));
  }
}

/**
 * Real providers need a contract and server-side credentials (never in the app). They are
 * not wired until a provider is chosen and integrated against its official documentation.
 */
export class UnavailableTranslationProvider implements TranslationProvider {
  constructor(readonly id: 'google-cloud-translation' | 'llm') {}
  async translate(): Promise<string[]> {
    throw new ProviderUnavailableError(`${this.id} translation is not configured: it needs a provider contract and server-side credentials`);
  }
}

export function providerFor(id: string): TranslationProvider {
  if (id === 'mock') return new MockTranslationProvider();
  if (id === 'google-cloud-translation' || id === 'llm') return new UnavailableTranslationProvider(id);
  throw new Error(`unknown translation provider ${id}`);
}

const PLACEHOLDER = /\{(\w+)\}/g;

/** `Hello {name}` → `Hello ⟦0⟧`, so a provider cannot translate or drop the placeholder name. */
export function protectPlaceholders(text: string): { text: string; names: string[] } {
  const names: string[] = [];
  return { text: text.replace(PLACEHOLDER, (_, n: string) => `⟦${names.push(n) - 1}⟧`), names };
}

export function restorePlaceholders(text: string, names: string[]): string {
  const restored = text.replace(/⟦(\d+)⟧/g, (m, i: string) => (names[Number(i)] !== undefined ? `{${names[Number(i)]}}` : m));
  if (/⟦\d+⟧/.test(restored)) throw new Error('translation returned an unknown placeholder token');
  return restored;
}

export type GeneratedPack = { format: 1; locale: string; provider: string; generatedAt: string; namespaces: Record<string, unknown> };

export async function generatePack(locale: string, provider: TranslationProvider, tools: Pick<PackTools<unknown>, 'analyzePack' | 'buildPackNamespaces'>, now: () => Date = () => new Date()): Promise<GeneratedPack> {
  const { analyzePack, buildPackNamespaces } = tools;
  const tag = canonicalizeLocale(locale);
  if (!tag) throw new Error(`not a BCP 47 tag: ${locale}`);
  const sources = new Set<string>();
  buildPackNamespaces(tag, (text) => (sources.add(text), text));
  const list = [...sources];
  const protectedTexts = list.map(protectPlaceholders);
  const out = await provider.translate(
    protectedTexts.map((p) => p.text),
    tag,
  );
  if (out.length !== list.length) throw new Error(`provider returned ${out.length} strings for ${list.length}`);
  const translated = new Map(list.map((src, i) => [src, restorePlaceholders(out[i]!, protectedTexts[i]!.names)]));
  const namespaces = buildPackNamespaces(tag, (text) => translated.get(text)!);
  const analysis = analyzePack(tag, namespaces);
  if (analysis.errors.length) throw new Error(`generated pack failed checks: ${analysis.errors.slice(0, 5).join('; ')}`);
  return { format: 1, locale: tag, provider: provider.id, generatedAt: now().toISOString(), namespaces };
}
