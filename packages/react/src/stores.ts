import { normalizePreference, type LanguagePreference, type NormalizeOptions } from '@universal-i18n/core';

/** Where the language choice is kept so it survives restarts. Any failure means "follow the device". */
export type PreferenceStore = {
  load(): LanguagePreference | null;
  /** Read-only stores (a value owned by someone else) have no save. */
  save?(preference: LanguagePreference): void;
};

export function memoryStore(initial: LanguagePreference | null = null): Required<PreferenceStore> & { value: LanguagePreference | null } {
  const store = {
    value: initial,
    load: () => store.value,
    save: (p: LanguagePreference) => {
      store.value = p;
    },
  };
  return store;
}

type KeyValue = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

function storage(): KeyValue | null {
  try {
    return (globalThis as { localStorage?: KeyValue }).localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Browser local storage. `json` (default) stores `{ version: 1, language: { mode, locale } }`;
 * `plain` stores a bare tag and removes the key for "follow the device" — the format many apps
 * already use, so existing choices are read without migration. Null where storage is blocked.
 */
export function localStorageStore(
  key: string,
  options: NormalizeOptions & {
    format?: 'json' | 'plain';
    /** Plain format only: the value written for a chosen tag, when the key's other readers use their own codes (a portal expecting `zh` for `zh-Hans`). */
    encode?: (tag: string) => string;
  } = {},
): PreferenceStore | null {
  const s = storage();
  if (!s) return null;
  const plain = options.format === 'plain';
  return {
    load() {
      try {
        const raw = s.getItem(key);
        if (raw == null) return null;
        if (plain) return normalizePreference(raw, options);
        return normalizePreference((JSON.parse(raw) as { language?: unknown })?.language, options);
      } catch {
        return null;
      }
    },
    save(preference) {
      try {
        if (!plain) s.setItem(key, JSON.stringify({ version: 1, language: preference }));
        else if (preference.mode === 'explicit') s.setItem(key, options.encode ? options.encode(preference.locale) : preference.locale);
        else s.removeItem(key);
      } catch {
        // Not fatal: the choice still applies for this session.
      }
    },
  };
}

/**
 * A choice owned by someone else (e.g. a portal header writing its own key): read, never written.
 * Re-read with `subscribeStorageKey` to follow changes.
 */
export function readOnlyStore(key: string, options: NormalizeOptions = {}): PreferenceStore | null {
  const s = storage();
  if (!s) return null;
  return {
    load() {
      try {
        const raw = s.getItem(key);
        return raw == null || raw === '' ? null : normalizePreference(raw, options);
      } catch {
        return null;
      }
    },
  };
}

/** Calls `onChange` when another tab (storage event) or this page (custom event) changes the key. */
export function subscribeStorageKey(key: string, onChange: () => void, sameTabEvent?: string): () => void {
  const w = globalThis as unknown as { addEventListener?: Window['addEventListener']; removeEventListener?: Window['removeEventListener'] };
  if (!w.addEventListener || !w.removeEventListener) return () => undefined;
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === key) onChange();
  };
  w.addEventListener('storage', onStorage as EventListener);
  if (sameTabEvent) w.addEventListener(sameTabEvent, onChange);
  return () => {
    w.removeEventListener!('storage', onStorage as EventListener);
    if (sameTabEvent) w.removeEventListener!(sameTabEvent, onChange);
  };
}
