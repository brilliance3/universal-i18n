/**
 * Translation integrity rules shared by CI (`check`), the language-pack builder and the app when it
 * receives a downloaded pack: same keys as the source, the same placeholders, every plural category
 * the language needs, no empty values, no foreign interpolation syntax and no source-script text
 * leaking into other languages (Korean outside Korean by default).
 */
export type Tree = { readonly [k: string]: string | Tree };
export type ResourceTree = Tree;

export type InterpolationStyle = 'single' | 'double';

export type ValidateOptions = {
  /**
   * `single` (default): `{name}`, and `{{ }}` is an error. `double`: i18next's default
   * `{{name}}` (apps that already use it), and single braces are left alone.
   */
  interpolation?: InterpolationStyle;
  /**
   * Text in this script must not appear in other languages (untranslated copy-paste). Default:
   * Hangul outside `ko`. `false` turns the check off.
   */
  scriptGuard?: { pattern: RegExp; allowedLanguages: readonly string[] } | false;
};

export const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const HANGUL = /[가-힣ᄀ-ᇿ㄰-㆏]/;

export function flattenTree(node: Tree, prefix = '', out = new Map<string, string>()): Map<string, string> {
  for (const [k, v] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.set(path, v);
    else if (v && typeof v === 'object') flattenTree(v, path, out);
  }
  return out;
}

const SINGLE = /\{(\w+)\}/g;
const DOUBLE = /\{\{\s*(\w+)(?:\s*,[^}]*)?\s*\}\}/g;

/** Placeholder names in a string (`{name}`, or `{{name}}` with `style: 'double'`). */
export const placeholdersOf = (s: string, style: InterpolationStyle = 'single'): string[] => {
  const src = style === 'double' ? s : s.replace(DOUBLE, '');
  return [...new Set(Array.from(src.matchAll(style === 'double' ? DOUBLE : SINGLE), (m) => m[1]!))].sort();
};

export function pluralCategories(locale: string): string[] {
  try {
    return new Intl.PluralRules(locale).resolvedOptions().pluralCategories as string[];
  } catch {
    return ['one', 'other'];
  }
}

export type NamespaceAnalysis = {
  /** Broken text: wrong placeholders, bad plurals, extra keys, empty values, wrong script. */
  errors: string[];
  /** Source keys (or plural forms) the target lacks. */
  missing: string[];
  /** Source keys the target lacks at least one form of, counting each plural group once (compare with total). */
  missingKeys: number;
  /** Keys in the source, counting each plural group once. */
  total: number;
};

export function validateNamespace(locale: string, ns: string, source: Tree, target: unknown, options: ValidateOptions = {}): string[] {
  const a = analyzeNamespace(locale, ns, source, target, options);
  return [...a.errors, ...a.missing];
}

export function analyzeNamespace(locale: string, ns: string, source: Tree, target: unknown, options: ValidateOptions = {}): NamespaceAnalysis {
  const style = options.interpolation ?? 'single';
  const guard = options.scriptGuard === undefined ? { pattern: HANGUL, allowedLanguages: ['ko'] } : options.scriptGuard;
  const language = locale.split('-')[0]!.toLowerCase();
  const errors: string[] = [];
  const missing: string[] = [];
  if (!target || typeof target !== 'object' || Array.isArray(target)) return { errors: [`${locale}/${ns}: missing or not an object`], missing: [], missingKeys: 0, total: 0 };
  const s = flattenTree(source);
  const t = flattenTree(target as Tree);
  const base = (k: string) => k.replace(PLURAL_SUFFIX, '');
  const srcBases = new Map<string, string>();
  for (const [k, v] of s) if (!srcBases.has(base(k)) || k.endsWith('_other')) srcBases.set(base(k), v);
  const pluralBases = new Set([...s.keys()].filter((k) => PLURAL_SUFFIX.test(k)).map(base));
  const categories = pluralCategories(locale);

  for (const [k, v] of t) {
    const b = base(k);
    if (!srcBases.has(b)) { errors.push(`${locale}/${ns}: extra key ${k}`); continue; }
    if (!v.trim()) errors.push(`${locale}/${ns}: empty ${k}`);
    if (style === 'single' && v.includes('{{')) errors.push(`${locale}/${ns}: double-brace interpolation in ${k}`);
    if (guard && !guard.allowedLanguages.includes(language) && guard.pattern.test(v)) errors.push(`${locale}/${ns}: ${guard.allowedLanguages[0] === 'ko' ? 'Korean' : 'source-script'} text in ${k}`);
    const want = placeholdersOf(srcBases.get(b)!, style).filter((p) => p !== 'count');
    const got = placeholdersOf(v, style).filter((p) => p !== 'count');
    if (want.join() !== got.join()) errors.push(`${locale}/${ns}: placeholders ${k} [${got}] ≠ [${want}]`);
    if (PLURAL_SUFFIX.test(k) && !pluralBases.has(b)) errors.push(`${locale}/${ns}: ${k} is plural but source is not`);
  }
  let missingKeys = 0;
  for (const b of srcBases.keys()) {
    const before = missing.length;
    if (pluralBases.has(b)) {
      for (const c of categories) if (!t.has(`${b}_${c}`)) missing.push(`${locale}/${ns}: missing plural ${b}_${c}`);
    } else if (!t.has(b)) missing.push(`${locale}/${ns}: missing key ${b}`);
    if (missing.length > before) missingKeys++;
  }
  return { errors, missing, missingKeys, total: srcBases.size };
}
