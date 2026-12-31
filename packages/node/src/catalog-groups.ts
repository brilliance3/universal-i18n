import { createHash } from 'node:crypto';
import { flattenTree, PLURAL_SUFFIX, pluralCategories, type Tree } from '@universal-i18n/core';

// Shared by review and delta; not part of the public API.

const base = (k: string) => k.replace(PLURAL_SUFFIX, '');

/** Forms of each key, grouped by key (plural forms under their base key), in key order. */
export function groups(tree: Tree): Map<string, Record<string, string>> {
  const out = new Map<string, Record<string, string>>();
  for (const [k, v] of [...flattenTree(tree)].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const g = out.get(base(k)) ?? bare<string>();
    g[k] = v;
    out.set(base(k), g);
  }
  return out;
}
export const digest = (forms: Record<string, string>) => `sha256:${createHash('sha256').update(JSON.stringify(Object.entries(forms).sort(([a], [b]) => (a < b ? -1 : 1)))).digest('hex')}`;

export const usableTree = (t: unknown): Tree => (t && typeof t === 'object' && !Array.isArray(t) ? (t as Tree) : {});

/**
 * Keys of the source group that `tag` lacks, or lacks a plural form of (the forms its own language needs).
 * Decided from the keys themselves: keys may contain spaces (sentence keys), so messages are never parsed.
 */
export function missingKeys(tag: string, src: Map<string, Record<string, string>>, tgt: Map<string, Record<string, string>>): Set<string> {
  const categories = pluralCategories(tag);
  const out = new Set<string>();
  for (const [key, forms] of src) {
    const have = tgt.get(key);
    const plural = Object.keys(forms).some((k) => PLURAL_SUFFIX.test(k));
    const complete = !!have && (plural ? categories.every((c) => Object.hasOwn(have, `${key}_${c}`)) : Object.hasOwn(have, key));
    if (!complete) out.add(key);
  }
  return out;
}

export const bare = <T>(): Record<string, T> => Object.create(null) as Record<string, T>;
