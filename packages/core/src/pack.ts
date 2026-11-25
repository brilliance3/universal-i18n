/**
 * Remote language packs: the same integrity rules when a pack is published and in the app before a
 * downloaded pack is used. A pack holds one language's namespaces; its checksum is SHA-256 over
 * canonical JSON, so formatting in transit does not matter.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { canonicalizeLocale } from './canonicalize';
import { analyzeNamespace, pluralCategories, type Tree, type ValidateOptions } from './validate';

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value as object)
      .sort()
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function packChecksum(namespaces: unknown): string {
  return bytesToHex(sha256(utf8ToBytes(canonicalJson(namespaces))));
}

export type PackAnalysis = {
  /** Problems that block publishing or using the pack. */
  errors: string[];
  missingKeys: number;
  /** Present source keys / all source keys, 0–1. */
  uiCoverage: number;
  /** Every key of the critical namespaces (e.g. sign-in, payment, consent) is present. */
  criticalComplete: boolean;
};

export type PackExpectation = { locale: string; packVersion: number; checksum: string };

export type PackFile = { format: 1; locale: string; packVersion: number; namespaces: Record<string, unknown> };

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
  verifyPackFile(file: unknown, expected: PackExpectation): { ok: true; messages: M } | { ok: false; reason: string };
  buildPackNamespaces(locale: string, translate: (text: string, key: string) => string): Record<string, Tree>;
};

/** Pack integrity tools for one app (its source text, namespaces and critical namespaces). */
export function createPackTools<M = Record<string, Tree>>(config: PackToolsConfig): PackTools<M> {
  const SOURCE = config.source;
  const NAMESPACES = config.namespaces ?? Object.keys(SOURCE);
  const CRITICAL = config.critical ?? [];

  /**
   * Checks a pack against the source. Broken text (placeholders, plurals, extra keys, unknown
   * namespaces) is always an error. Missing keys are allowed outside the critical namespaces (they
   * fall back along the chain) but are counted; critical namespaces must be complete.
   */
  function analyzePack(locale: string, namespaces: unknown): PackAnalysis {
    const errors: string[] = [];
    if (!namespaces || typeof namespaces !== 'object' || Array.isArray(namespaces)) return { errors: ['pack: namespaces missing'], missingKeys: 0, uiCoverage: 0, criticalComplete: false };
    const ns = namespaces as Record<string, unknown>;
    for (const k of Object.keys(ns)) if (!NAMESPACES.includes(k)) errors.push(`pack: unknown namespace ${k}`);
    let total = 0;
    let missing = 0;
    let criticalComplete = true;
    for (const name of NAMESPACES) {
      const target = ns[name] ?? {};
      const a = analyzeNamespace(locale, name, SOURCE[name]!, target, config);
      errors.push(...a.errors);
      total += a.total;
      missing += a.missing.length;
      if (a.missing.length && CRITICAL.includes(name)) {
        criticalComplete = false;
        errors.push(...a.missing.slice(0, 5), ...(a.missing.length > 5 ? [`${locale}/${name}: ${a.missing.length - 5} more missing`] : []));
      }
    }
    return { errors, missingKeys: missing, uiCoverage: total ? Math.max(0, (total - missing) / total) : 0, criticalComplete };
  }

  /** Verifies a downloaded pack file before it replaces anything (a corrupt pack is rejected). */
  function verifyPackFile(file: unknown, expected: PackExpectation): { ok: true; messages: M } | { ok: false; reason: string } {
    if (!file || typeof file !== 'object') return { ok: false, reason: 'not an object' };
    const f = file as { format?: unknown; locale?: unknown; packVersion?: unknown; namespaces?: unknown };
    if (f.format !== 1) return { ok: false, reason: 'unknown format' };
    if (typeof f.locale !== 'string' || canonicalizeLocale(f.locale) !== expected.locale) return { ok: false, reason: 'locale mismatch' };
    if (f.packVersion !== expected.packVersion) return { ok: false, reason: 'version mismatch' };
    if (packChecksum(f.namespaces) !== expected.checksum) return { ok: false, reason: 'checksum mismatch' };
    const a = analyzePack(expected.locale, f.namespaces);
    if (a.errors.length) return { ok: false, reason: a.errors[0]! };
    const ns = f.namespaces as Record<string, unknown>;
    // Missing namespaces become empty so lookups fall back instead of failing.
    const messages = Object.fromEntries(NAMESPACES.map((n) => [n, ns[n] ?? {}])) as unknown as M;
    return { ok: true, messages };
  }

  /**
   * Builds a pack tree for `locale` from the source with `translate` applied to every string.
   * Plural groups get exactly the categories the language needs (`_one` from the source's one form,
   * every other category from its other form).
   */
  function buildPackNamespaces(locale: string, translate: (text: string, key: string) => string): Record<string, Tree> {
    const categories = pluralCategories(locale);
    const walk = (node: Tree, prefix: string): Tree => {
      const out: Record<string, string | Tree> = {};
      const plurals = new Map<string, { one?: string; other?: string }>();
      for (const [k, v] of Object.entries(node)) {
        const key = prefix ? `${prefix}.${k}` : k;
        if (typeof v !== 'string') {
          out[k] = walk(v, key);
          continue;
        }
        const m = /^(.*)_(zero|one|two|few|many|other)$/.exec(k);
        if (m) {
          const group = plurals.get(m[1]!) ?? {};
          if (m[2] === 'one') group.one = v;
          if (m[2] === 'other') group.other = v;
          plurals.set(m[1]!, group);
        } else out[k] = translate(v, key);
      }
      for (const [base, forms] of plurals) {
        for (const c of categories) {
          const src = c === 'one' ? (forms.one ?? forms.other) : (forms.other ?? forms.one);
          if (src !== undefined) out[`${base}_${c}`] = translate(src, `${prefix ? `${prefix}.` : ''}${base}_${c}`);
        }
      }
      return out;
    };
    return Object.fromEntries(NAMESPACES.map((ns) => [ns, walk(SOURCE[ns]!, '')]));
  }

  return { namespaces: NAMESPACES, analyzePack, verifyPackFile, buildPackNamespaces };
}
