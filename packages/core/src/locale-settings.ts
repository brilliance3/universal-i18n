/**
 * The four language settings an app keeps apart:
 * - UI language: menus and buttons (the person's choice, else the device languages; `resolveLocale`)
 * - device languages: what the OS reports, only an input to the UI language
 * - content language: what AI summaries, drafts and translations are written in (`resolveContentLanguage`)
 * - region: how dates, times, numbers and units are formatted, independent of the UI language
 *   (English UI in Korea: `en-KR`, 2026. 12. 31. style dates stay English words with Korean conventions)
 * Currency is never derived from the region: it is the currency of the price (store, server), see formatMoney.
 */
import { canonicalizeLocale, type LocaleTag } from './canonicalize';
import { resolveContentLanguage, type ContentLanguage, type ContentLanguageInput } from './content-language';
import { resolveLocale, type LocaleResolution, type ResolveInput } from './resolve';

export type RegionPreference = { mode: 'device' } | { mode: 'explicit'; region: string };
export const DEVICE_REGION: RegionPreference = { mode: 'device' };

/** An ISO 3166 region (KR) or UN M49 area (419), upper-cased; null when it is neither. */
export function normalizeRegion(region: string | null | undefined): string | null {
  if (!region) return null;
  const r = region.trim().toUpperCase();
  return /^([A-Z]{2}|\d{3})$/.test(r) ? r : null;
}

/** The region of a tag (`pt-BR` → BR, `zh-Hant-TW` → TW), or null. */
export function regionOf(tag: string | null | undefined): string | null {
  const c = canonicalizeLocale(tag);
  if (!c) return null;
  const sub = c.split('-').slice(1).find((p) => /^([A-Z]{2}|\d{3})$/.test(p));
  return sub ?? null;
}

/**
 * The locale to format with: the UI language with the region's conventions (`en` + KR → `en-KR`,
 * `zh-Hant` + HK → `zh-Hant-HK`, `pt-BR` + PT → `pt-PT`). Without a region, the UI locale itself.
 * Falls back to the UI locale when Intl does not accept the combination.
 */
export function formattingLocale(uiLocale: LocaleTag, region: string | null | undefined): LocaleTag {
  const r = normalizeRegion(region);
  if (!r) return uiLocale;
  const parts = uiLocale.split('-');
  const kept = [parts[0]!, ...parts.slice(1).filter((p) => p.length === 4)];
  const tag = [...kept, r].join('-');
  try {
    return Intl.getCanonicalLocales(tag)[0] ?? uiLocale;
  } catch {
    return uiLocale;
  }
}

export type LocaleSettingsInput = ResolveInput & {
  /** Region for formatting: the person's choice, else the device region, else the UI locale's own region. */
  regionPreference?: RegionPreference;
  /** The device's region (expo `readDeviceRegion`, browser `browserRegion`). */
  deviceRegion?: string | null;
  /** Content language settings; omitted, content follows the UI language. */
  content?: Omit<ContentLanguageInput, 'uiLocale'>;
};

export type LocaleSettings = {
  ui: LocaleResolution;
  content: ContentLanguage;
  region: string | null;
  regionSource: 'explicit' | 'device' | 'ui' | 'none';
  /** Pass to Intl / formatDateTime / formatMoney for dates, times and numbers. */
  formatLocale: LocaleTag;
};

/** Resolves UI language, content language and formatting region separately, so one never silently changes another. */
export function resolveLocaleSettings(input: LocaleSettingsInput): LocaleSettings {
  const ui = resolveLocale(input);
  const content = input.content ? resolveContentLanguage({ ...input.content, uiLocale: ui.resolvedLocale }) : { locale: ui.resolvedLocale, source: 'ui' as const };
  const pref = input.regionPreference ?? DEVICE_REGION;
  let region: string | null = null;
  let regionSource: LocaleSettings['regionSource'] = 'none';
  const explicit = pref.mode === 'explicit' ? normalizeRegion(pref.region) : null;
  const device = normalizeRegion(input.deviceRegion);
  const own = regionOf(ui.resolvedLocale);
  if (explicit) [region, regionSource] = [explicit, 'explicit'];
  else if (device) [region, regionSource] = [device, 'device'];
  else if (own) [region, regionSource] = [own, 'ui'];
  return { ui, content, region, regionSource, formatLocale: formattingLocale(ui.resolvedLocale, region) };
}
