import { type ValidateOptions } from '../../core/src/index.js';
import type { LoadedApp } from './config.js';
export type CheckResult = {
    errors: string[];
    notes: string[];
};
export declare function validateOptions(app: LoadedApp): ValidateOptions;
/** Relative import path from a generated module to the catalog folder. */
export declare function catalogImportPath(app: LoadedApp, generatedFile: string): string;
/** Every generated file with its expected content. */
export declare function generatedFiles(app: LoadedApp): Array<{
    path: string;
    content: string;
}>;
/**
 * The CI gate. Errors fail the build:
 * - registry and critical-text rules (release: payment/legal need source or reviewed text)
 * - every active bundled language has every namespace and key of the key source, the same
 *   placeholders, every plural category it needs, no empty values, no foreign script
 * - catalog folders belong to registered languages; a planned language's folder (work in progress)
 *   is checked for broken text only and reported with its coverage, never offered as supported
 * - generated files are up to date (they are never edited by hand)
 * - native strings exist for every shipped language
 * - release, native iOS: every user-visible Info.plist key has text in every shipped language, the
 *   texts are generated as InfoPlist.strings, and the Xcode project includes them for every language
 * - release, Android: every shipped language has its user-visible values in values-<locale>/strings.xml
 * - with `reviewLock`: a `reviewed` language's text still matches what a person approved
 */
export declare function runCheck(app: LoadedApp, opts?: {
    release?: boolean;
}): CheckResult;
/** Resource folders Android reads for a BCP 47 tag, the recommended one first. */
export declare function androidValuesDirs(tag: string): string[];
