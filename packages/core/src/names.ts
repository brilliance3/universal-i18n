import type { LocaleTag } from './canonicalize';
import { languageFacts } from './languages';

type Named = { nativeName?: string; englishName?: string } | undefined;

/**
 * Language names are always shown in their own language, never as flags, so anyone can find their
 * language whatever the current UI language is. Order: app registry entry → platform facts →
 * Intl.DisplayNames → the tag.
 */
export function nativeName(tag: LocaleTag, entry?: Named): string {
  const known = entry?.nativeName ?? languageFacts(tag)?.nativeName;
  if (known) return known;
  try {
    const DisplayNames = (Intl as unknown as { DisplayNames?: new (l: string[], o: { type: 'language' }) => { of(t: string): string | undefined } }).DisplayNames;
    const name = DisplayNames ? new DisplayNames([tag], { type: 'language' }).of(tag) : undefined;
    if (name) return name;
  } catch {
    // fall through
  }
  return tag;
}

/** English name, for search ("Portuguese" finds Português). */
export function englishName(tag: LocaleTag, entry?: Named): string {
  return entry?.englishName ?? languageFacts(tag)?.englishName ?? tag;
}
