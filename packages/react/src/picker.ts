import { explicitPreference, nativeName, SYSTEM_PREFERENCE, type LanguagePreference } from '@universal-i18n/core';

/**
 * Headless language-picker model (the platform's picker rules; each app draws it in its own design):
 * - language names in their own language, English name as subtitle, never flags;
 * - the English word "Language" (+ a globe icon in the UI) stays readable whatever the UI language;
 * - a "use device language" option first; accent-insensitive search on native name, English name, tag;
 * - only languages the app ships (registry `active`) are listed.
 */
export const UNIVERSAL_LANGUAGE_LABEL = 'Language';

export function withUniversalLabel(localized: string): string {
  return localized === UNIVERSAL_LANGUAGE_LABEL ? localized : `${localized} · ${UNIVERSAL_LANGUAGE_LABEL}`;
}

export type AvailableLanguage = { tag: string; nativeName: string; englishName: string; remote?: boolean };

export type LanguageOption = {
  id: string;
  preference: LanguagePreference;
  /** Shown in the option's own language: set `lang={tag}` on the element. */
  title: string;
  subtitle: string;
  tag: string;
  selected: boolean;
  search: string;
};

/** Lower-cases and strips accents so "portugues" finds "Português". */
export const fold = (v: string): string => {
  let out = v;
  try {
    out = v.normalize('NFD').replace(/[̀-ͯ]/g, '');
  } catch {
    // normalize is unavailable on some engines; plain lower-case matching still works.
  }
  return out.toLowerCase();
};

export function buildLanguageOptions(input: {
  languages: readonly AvailableLanguage[];
  preference: LanguagePreference;
  /** The language the device would get (shown in the "use device" subtitle). */
  deviceLocale: string;
  /** Current UI locale (the "use device" row is read in it). */
  locale: string;
  /** Localized "Use device language" and "Device: {language}" texts. */
  useDeviceLabel: string;
  deviceCurrentLabel: (language: string) => string;
}): { system: LanguageOption; languages: LanguageOption[] } {
  const { preference } = input;
  const languages = input.languages
    .map((l) => ({
      id: l.tag,
      preference: explicitPreference(l.tag),
      title: l.nativeName,
      subtitle: l.englishName,
      tag: l.tag,
      selected: preference.mode === 'explicit' && preference.locale === l.tag,
      search: fold(`${l.nativeName} ${l.englishName} ${l.tag}`),
    }))
    .sort((a, b) => a.subtitle.localeCompare(b.subtitle, 'en'));
  const deviceName = input.languages.find((l) => l.tag === input.deviceLocale)?.nativeName ?? nativeName(input.deviceLocale);
  const system: LanguageOption = {
    id: 'system',
    preference: SYSTEM_PREFERENCE,
    title: input.useDeviceLabel,
    subtitle: input.deviceCurrentLabel(deviceName),
    tag: input.locale,
    selected: preference.mode === 'system',
    search: '',
  };
  return { system, languages };
}

/** Options to show for a search query: the device row only when not searching. */
export function filterLanguageOptions(model: { system: LanguageOption; languages: LanguageOption[] }, query: string): LanguageOption[] {
  const q = fold(query.trim());
  return q ? model.languages.filter((o) => o.search.includes(q)) : [model.system, ...model.languages];
}
