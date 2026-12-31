/**
 * Translation integrity rules shared by CI (`check`), the language-pack builder and the app when it
 * receives a downloaded pack: same keys as the source, the same placeholders, every plural category
 * the language needs, no empty values, no foreign interpolation syntax and no source-script text
 * leaking into other languages (Korean outside Korean by default).
 */
export type Tree = {
    readonly [k: string]: string | Tree;
};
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
    scriptGuard?: {
        pattern: RegExp;
        allowedLanguages: readonly string[];
    } | false;
};
export declare const PLURAL_SUFFIX: RegExp;
export declare function flattenTree(node: Tree, prefix?: string, out?: Map<string, string>): Map<string, string>;
/** Placeholder names in a string (`{name}`, or `{{name}}` with `style: 'double'`). */
export declare const placeholdersOf: (s: string, style?: InterpolationStyle) => string[];
export declare function pluralCategories(locale: string): string[];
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
export declare function validateNamespace(locale: string, ns: string, source: Tree, target: unknown, options?: ValidateOptions): string[];
export declare function analyzeNamespace(locale: string, ns: string, source: Tree, target: unknown, options?: ValidateOptions): NamespaceAnalysis;
