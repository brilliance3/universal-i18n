import { canonicalizeLocale, type LocaleTag } from './canonicalize';

/**
 * 'system' follows the device language list; 'explicit' always wins.
 * Stored as `{ mode, locale }`; legacy values ('system' or a bare tag) are read by normalizePreference.
 */
export type LanguagePreference = { mode: 'system'; locale?: null } | { mode: 'explicit'; locale: LocaleTag };

export const SYSTEM_PREFERENCE: LanguagePreference = { mode: 'system', locale: null };

export function explicitPreference(locale: LocaleTag): LanguagePreference {
  return { mode: 'explicit', locale };
}

export type NormalizeOptions = {
  /**
   * Stored strings that mean "follow the device" besides `'system'`, e.g. `'auto'`
   * or `''`. Defaults to none.
   */
  systemValues?: readonly string[];
};

/** Reads a stored preference, including the bare forms `'system'` and `'ko'`. Unknown input → system. */
export function normalizePreference(value: unknown, options: NormalizeOptions = {}): LanguagePreference {
  if (value === 'system' || value == null) return SYSTEM_PREFERENCE;
  if (typeof value === 'string') {
    if (options.systemValues?.includes(value)) return SYSTEM_PREFERENCE;
    const tag = canonicalizeLocale(value);
    return tag ? explicitPreference(tag) : SYSTEM_PREFERENCE;
  }
  if (typeof value === 'object') {
    const v = value as { mode?: unknown; locale?: unknown };
    if (v.mode === 'explicit' && typeof v.locale === 'string') {
      const tag = canonicalizeLocale(v.locale);
      if (tag) return explicitPreference(tag);
    }
  }
  return SYSTEM_PREFERENCE;
}
