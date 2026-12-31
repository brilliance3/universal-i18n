import { type TextDirection } from '../../core/src/index.js';
/** The browser's preferred languages in order (`navigator.languages`), never empty when known. */
export declare function browserLocales(): string[];
/** The region of the first browser language that names one (`en-GB` → GB), for formatting; null when none does. */
export declare function browserRegion(): string | null;
/** Browser languages, re-read when the user changes them (`languagechange`). */
export declare function useBrowserLocales(): string[];
/** Sets `<html lang dir>` so screen readers, fonts and CSS logical properties follow the language. */
export declare function applyToDocument(locale: string, direction: TextDirection): void;
