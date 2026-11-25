import { type LanguagePreference, type NormalizeOptions } from '../../core/src/index.js';
/** Where the language choice is kept so it survives restarts. Any failure means "follow the device". */
export type PreferenceStore = {
    load(): LanguagePreference | null;
    /** Read-only stores (a value owned by someone else) have no save. */
    save?(preference: LanguagePreference): void;
};
export declare function memoryStore(initial?: LanguagePreference | null): Required<PreferenceStore> & {
    value: LanguagePreference | null;
};
/**
 * Browser local storage. `json` (default) stores `{ version: 1, language: { mode, locale } }`;
 * `plain` stores a bare tag and removes the key for "follow the device" — the format many apps
 * already use, so existing choices are read without migration. Null where storage is blocked.
 */
export declare function localStorageStore(key: string, options?: NormalizeOptions & {
    format?: 'json' | 'plain';
    /** Plain format only: the value written for a chosen tag, when the key's other readers use their own codes (a portal expecting `zh` for `zh-Hans`). */
    encode?: (tag: string) => string;
}): PreferenceStore | null;
/**
 * A choice owned by someone else (e.g. a portal header writing its own key): read, never written.
 * Re-read with `subscribeStorageKey` to follow changes.
 */
export declare function readOnlyStore(key: string, options?: NormalizeOptions): PreferenceStore | null;
/** Calls `onChange` when another tab (storage event) or this page (custom event) changes the key. */
export declare function subscribeStorageKey(key: string, onChange: () => void, sameTabEvent?: string): () => void;
