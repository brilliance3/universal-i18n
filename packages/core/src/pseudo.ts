import type { ResourceTree } from './validate';

const ACCENTS: Record<string, string> = {
  a: 'á', b: 'ƀ', c: 'ç', d: 'ď', e: 'é', f: 'ƒ', g: 'ğ', h: 'ĥ', i: 'í', j: 'ĵ', k: 'ķ', l: 'ľ', m: 'ɱ',
  n: 'ñ', o: 'ö', p: 'þ', q: 'ǫ', r: 'ř', s: 'š', t: 'ŧ', u: 'ü', v: 'ṽ', w: 'ŵ', x: 'ẋ', y: 'ý', z: 'ž',
  A: 'Á', B: 'Ɓ', C: 'Ç', D: 'Ď', E: 'É', F: 'Ƒ', G: 'Ğ', H: 'Ĥ', I: 'Í', J: 'Ĵ', K: 'Ķ', L: 'Ľ', M: 'Ṁ',
  N: 'Ñ', O: 'Ö', P: 'Þ', Q: 'Ǫ', R: 'Ř', S: 'Š', T: 'Ŧ', U: 'Ü', V: 'Ṽ', W: 'Ŵ', X: 'Ẋ', Y: 'Ý', Z: 'Ž',
};

/** Target expansion: test layouts with 40%+ longer text. */
export const PSEUDO_EXPANSION = 0.4;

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

const RLE = '\u202B';
const PDF = '\u202C';

export function pseudoLocalize(input: string, options: PseudoOptions = {}): string {
  const parts = input.split(/(\{\w+\})/g);
  const body = parts.map((p) => (/^\{\w+\}$/.test(p) ? p : p.replace(/[A-Za-z]/g, (ch) => ACCENTS[ch] ?? ch))).join('');
  const visible = input.replace(/\{\w+\}/g, '').length;
  const pad = '~'.repeat(Math.max(1, Math.ceil(visible * PSEUDO_EXPANSION)));
  const out = `⟦${body} ${pad}⟧`;
  return options.rtl ? `${RLE}${out}${PDF}` : out;
}

function mapLeaves(node: unknown, options: PseudoOptions): unknown {
  if (typeof node === 'string') return pseudoLocalize(node, options);
  if (typeof node === 'object' && node !== null) {
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, mapLeaves(v, options)]));
  }
  return node;
}

/** Builds a full pseudo catalog (pseudo-LTR, or pseudo-RTL with `{ rtl: true }`) from a source catalog (English recommended). */
export function pseudoCatalog<T extends Record<string, ResourceTree | string>>(source: T, options: PseudoOptions = {}): T {
  return mapLeaves(source, options) as T;
}
