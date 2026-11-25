import { canonicalizeLocale, languageOf, type LocaleTag } from './canonicalize';
import { directionOf, type TextDirection } from './direction';
import { fallbackChain, lastFallback, type ChainOptions } from './locale-chain';
import { SYSTEM_PREFERENCE, type LanguagePreference } from './preference';

/** Where the shown text comes from. */
export type PackOrigin = 'bundled' | 'remote' | 'fallback';

export type LocaleResolution = {
  /** What the person asked for: their explicit choice, or the device language that matched (else the first one). */
  requestedLocale: LocaleTag | null;
  /** The text actually shown. */
  resolvedLocale: LocaleTag;
  source: 'explicit' | 'device' | 'fallback';
  /** Where missing text is looked up next, ending in the last fallback (English by default). */
  fallbackChain: LocaleTag[];
  direction: TextDirection;
  packSource: PackOrigin;
};

export type ResolveInput = ChainOptions & {
  preference: LanguagePreference;
  /** Device preferred languages in OS order (the per-app language, when set, comes first). */
  deviceLocales: readonly string[];
  /** Locales with text in the app (registry: active, bundled). */
  bundledLocales: readonly LocaleTag[];
  /** Locales with a downloadable pack (remote manifest) or one already cached on the device. */
  remoteLocales?: readonly LocaleTag[];
};

function match(requested: LocaleTag, bundled: readonly LocaleTag[], remote: readonly LocaleTag[], options: ChainOptions) {
  const chain = fallbackChain(requested, options);
  const tail = options.fallbacks?.length ? options.fallbacks : [lastFallback(options)];
  // The fallbacks closing the chain are a last resort, not a match (device ['xx', 'ja'] gives Japanese),
  // unless the fallback language is what was asked for (en, en-GB).
  const candidates = chain.filter((t) => !tail.includes(t) || languageOf(t) === languageOf(requested));
  for (const tag of candidates) {
    if (bundled.includes(tag)) return { tag, chain: chain.slice(chain.indexOf(tag)), packSource: 'bundled' as const };
    if (remote.includes(tag)) return { tag, chain: chain.slice(chain.indexOf(tag)), packSource: 'remote' as const };
  }
  return null;
}

/**
 * Order: explicit choice in the app → OS app language / device languages in order → the last
 * fallback (English). Each candidate is canonicalized and tried with its fallback chain
 * (es-BO → es, zh-TW → zh-Hant-TW → zh-Hant, pt-AO → pt-PT).
 */
export function resolveLocale(input: ResolveInput): LocaleResolution {
  const bundled = input.bundledLocales;
  const remote = input.remoteLocales ?? [];
  const pref = input.preference ?? SYSTEM_PREFERENCE;
  const options: ChainOptions = { fallbacks: input.fallbacks };
  const done = (requested: LocaleTag | null, m: NonNullable<ReturnType<typeof match>>, source: LocaleResolution['source']): LocaleResolution => ({
    requestedLocale: requested,
    resolvedLocale: m.tag,
    source,
    fallbackChain: m.chain,
    direction: directionOf(m.tag),
    packSource: m.packSource,
  });

  if (pref.mode === 'explicit') {
    const requested = canonicalizeLocale(pref.locale);
    const m = requested ? match(requested, bundled, remote, options) : null;
    if (m) return done(requested, m, 'explicit');
  }
  let firstDevice: LocaleTag | null = null;
  for (const raw of input.deviceLocales) {
    const requested = canonicalizeLocale(raw);
    if (!requested) continue;
    firstDevice ??= requested;
    const m = match(requested, bundled, remote, options);
    if (m) return done(requested, m, 'device');
  }
  const last = lastFallback(options);
  return {
    requestedLocale: pref.mode === 'explicit' ? canonicalizeLocale(pref.locale) : firstDevice,
    resolvedLocale: last,
    source: 'fallback',
    fallbackChain: [last],
    direction: directionOf(last),
    packSource: 'fallback',
  };
}
