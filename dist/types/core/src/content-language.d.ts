/**
// Ported from the parallel implementation (branch claude/sharp-johnson-4yykpo, b97529a).
 * UI language and AI-generated content language are separate settings. The UI language decides menus and
 * buttons; the content language decides what an AI summary, draft or translation is written in. By default
 * content follows the UI, but a person (or the data — e.g. a post written in Japanese) can pin it, and an AI
 * feature may support fewer languages than the UI. Nothing here calls a model.
 */
import { type LocaleTag } from './canonicalize.js';
export type ContentLanguagePreference = {
    mode: 'follow-ui';
} | {
    mode: 'explicit';
    locale: LocaleTag;
};
export declare const FOLLOW_UI: ContentLanguagePreference;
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
export type ContentLanguage = {
    locale: LocaleTag;
    source: 'explicit' | 'data' | 'ui' | 'fallback';
};
/** explicit → data language → UI language → fallback, each matched along its fallback chain. */
export declare function resolveContentLanguage(input: ContentLanguageInput): ContentLanguage;
