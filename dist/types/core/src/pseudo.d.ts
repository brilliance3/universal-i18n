import type { ResourceTree } from './validate.js';
/** Target expansion: test layouts with 40%+ longer text. */
export declare const PSEUDO_EXPANSION = 0.4;
/**
 * Accents letters, pads the string by ~40% and wraps it in ⟦ ⟧ so truncation,
 * hard-coded strings and broken placeholders are visible. {placeholders} are kept intact.
 */
export type PseudoOptions = {
    /**
     * Pseudo-RTL: wraps the text in right-to-left embedding marks so screens can be checked in an RTL
     * layout (with direction 'rtl') before real Arabic or Hebrew text exists.
     */
    rtl?: boolean;
};
export declare function pseudoLocalize(input: string, options?: PseudoOptions): string;
/** Builds a full pseudo catalog (pseudo-LTR, or pseudo-RTL with `{ rtl: true }`) from a source catalog (English recommended). */
export declare function pseudoCatalog<T extends Record<string, ResourceTree | string>>(source: T, options?: PseudoOptions): T;
