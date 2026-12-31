import { type Tree } from '../../core/src/index.js';
/** Forms of each key, grouped by key (plural forms under their base key), in key order. */
export declare function groups(tree: Tree): Map<string, Record<string, string>>;
export declare const digest: (forms: Record<string, string>) => string;
export declare const usableTree: (t: unknown) => Tree;
/**
 * Keys of the source group that `tag` lacks, or lacks a plural form of (the forms its own language needs).
 * Decided from the keys themselves: keys may contain spaces (sentence keys), so messages are never parsed.
 */
export declare function missingKeys(tag: string, src: Map<string, Record<string, string>>, tgt: Map<string, Record<string, string>>): Set<string>;
export declare const bare: <T>() => Record<string, T>;
