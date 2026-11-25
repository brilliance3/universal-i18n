/**
// Ported from the parallel implementation (branch claude/sharp-johnson-4yykpo, b97529a).
 * UI language and AI-generated content language are separate settings. The UI language decides menus and
 * buttons; the content language decides what an AI summary, draft or translation is written in. By default
 * content follows the UI, but a person (or the data — e.g. a post written in Japanese) can pin it, and an AI
 * feature may support fewer languages than the UI. Nothing here calls a model.
 */
import { canonicalizeLocale, type LocaleTag } from './canonicalize';
import { fallbackChain } from './locale-chain';

export type ContentLanguagePreference = { mode: 'follow-ui' } | { mode: 'explicit'; locale: LocaleTag };

export const FOLLOW_UI: ContentLanguagePreference = { mode: 'follow-ui' };

export type ContentLanguageInput = {
  preference: ContentLanguagePreference;
  uiLocale: LocaleTag;
  /** Languages the AI feature is approved for (quality reviewed). */
  supported: readonly LocaleTag[];
  /** Language of the source data, when the content is about something written in one language. */
  dataLocale?: LocaleTag | null;
  /** When nothing matches. Default 'en'. */
  fallback?: LocaleTag;
};

export type ContentLanguage = { locale: LocaleTag; source: 'explicit' | 'data' | 'ui' | 'fallback' };

function firstSupported(tag: string | null | undefined, supported: readonly LocaleTag[]): LocaleTag | null {
  const c = canonicalizeLocale(tag);
  if (!c) return null;
  return fallbackChain(c).slice(0, -1).find((t) => supported.includes(t)) ?? (supported.includes(c) ? c : null);
}

/** explicit → data language → UI language → fallback, each matched along its fallback chain. */
export function resolveContentLanguage(input: ContentLanguageInput): ContentLanguage {
  const { supported } = input;
  if (input.preference.mode === 'explicit') {
    const m = firstSupported(input.preference.locale, supported);
    if (m) return { locale: m, source: 'explicit' };
  }
  const d = firstSupported(input.dataLocale, supported);
  if (d) return { locale: d, source: 'data' };
  const u = firstSupported(input.uiLocale, supported);
  if (u) return { locale: u, source: 'ui' };
  return { locale: input.fallback ?? 'en', source: 'fallback' };
}
