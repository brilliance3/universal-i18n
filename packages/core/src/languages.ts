import type { TextDirection } from './direction';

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
export const LANGUAGES: readonly LanguageFacts[] = [
  { tag: "ko", englishName: "Korean", nativeName: "한국어", direction: 'ltr' },
  { tag: "en", englishName: "English", nativeName: "English", direction: 'ltr' },
  { tag: "ja", englishName: "Japanese", nativeName: "日本語", direction: 'ltr' },
  { tag: "zh-Hans", englishName: "Chinese (Simplified)", nativeName: "简体中文", direction: 'ltr' },
  { tag: "zh-Hant", englishName: "Chinese (Traditional)", nativeName: "繁體中文", direction: 'ltr' },
  { tag: "es", englishName: "Spanish", nativeName: "Español", direction: 'ltr' },
  { tag: "fr", englishName: "French", nativeName: "Français", direction: 'ltr' },
  { tag: "de", englishName: "German", nativeName: "Deutsch", direction: 'ltr' },
  { tag: "pt-BR", englishName: "Portuguese (Brazil)", nativeName: "Português (Brasil)", direction: 'ltr' },
  { tag: "pt-PT", englishName: "Portuguese (Portugal)", nativeName: "Português (Portugal)", direction: 'ltr' },
  { tag: "it", englishName: "Italian", nativeName: "Italiano", direction: 'ltr' },
  { tag: "nl", englishName: "Dutch", nativeName: "Nederlands", direction: 'ltr' },
  { tag: "pl", englishName: "Polish", nativeName: "Polski", direction: 'ltr' },
  { tag: "ru", englishName: "Russian", nativeName: "Русский", direction: 'ltr' },
  { tag: "tr", englishName: "Turkish", nativeName: "Türkçe", direction: 'ltr' },
  { tag: "ar", englishName: "Arabic", nativeName: "العربية", direction: 'rtl' },
  { tag: "hi", englishName: "Hindi", nativeName: "हिन्दी", direction: 'ltr' },
  { tag: "id", englishName: "Indonesian", nativeName: "Bahasa Indonesia", direction: 'ltr' },
  { tag: "vi", englishName: "Vietnamese", nativeName: "Tiếng Việt", direction: 'ltr' },
  { tag: "th", englishName: "Thai", nativeName: "ไทย", direction: 'ltr' },
  { tag: "uk", englishName: "Ukrainian", nativeName: "Українська", direction: 'ltr' },
  { tag: "cs", englishName: "Czech", nativeName: "Čeština", direction: 'ltr' },
  { tag: "ro", englishName: "Romanian", nativeName: "Română", direction: 'ltr' },
  { tag: "hu", englishName: "Hungarian", nativeName: "Magyar", direction: 'ltr' },
  { tag: "el", englishName: "Greek", nativeName: "Ελληνικά", direction: 'ltr' },
  { tag: "he", englishName: "Hebrew", nativeName: "עברית", direction: 'rtl' },
  { tag: "fa", englishName: "Persian", nativeName: "فارسی", direction: 'rtl' },
  { tag: "ur", englishName: "Urdu", nativeName: "اردو", direction: 'rtl' },
  { tag: "bn", englishName: "Bengali", nativeName: "বাংলা", direction: 'ltr' },
  { tag: "ta", englishName: "Tamil", nativeName: "தமிழ்", direction: 'ltr' },
  { tag: "te", englishName: "Telugu", nativeName: "తెలుగు", direction: 'ltr' },
  { tag: "ms", englishName: "Malay", nativeName: "Bahasa Melayu", direction: 'ltr' },
  { tag: "fil", englishName: "Filipino", nativeName: "Filipino", direction: 'ltr' },
  { tag: "sw", englishName: "Swahili", nativeName: "Kiswahili", direction: 'ltr' },
  { tag: "af", englishName: "Afrikaans", nativeName: "Afrikaans", direction: 'ltr' },
  { tag: "da", englishName: "Danish", nativeName: "Dansk", direction: 'ltr' },
  { tag: "sv", englishName: "Swedish", nativeName: "Svenska", direction: 'ltr' },
  { tag: "nb", englishName: "Norwegian Bokmål", nativeName: "Norsk bokmål", direction: 'ltr' },
  { tag: "fi", englishName: "Finnish", nativeName: "Suomi", direction: 'ltr' },
];

export function languageFacts(tag: string): LanguageFacts | undefined {
  return LANGUAGES.find((l) => l.tag === tag);
}
