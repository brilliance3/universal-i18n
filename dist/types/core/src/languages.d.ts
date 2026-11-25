import type { TextDirection } from './direction.js';
/** Facts about a language, the same for every app: tag, names and writing direction. */
export type LanguageFacts = {
    /** Canonical BCP 47 tag. */
    tag: string;
    englishName: string;
    /** The language's name in that language (never a flag). */
    nativeName: string;
    direction: TextDirection;
};
/**
 * The 39 languages of the platform, in a fixed order.
 * This list says nothing about whether an app is translated into a language: that is each app's
 * registry (`status`, `reviewStatus`, `features`). `pnpm check` verifies tags and directions.
 */
export declare const LANGUAGES: readonly LanguageFacts[];
export declare function languageFacts(tag: string): LanguageFacts | undefined;
