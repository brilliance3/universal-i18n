/**
 * BCP 47 language tags are the only locale identifiers used (UI, API, storage).
 * This parser does not depend on `Intl.Locale`, which Hermes (React Native) does not provide;
 * it covers language, script, region and variants.
 */
export type LocaleTag = string;

export type ParsedLocale = {
  language: string;
  script?: string;
  region?: string;
  variants: string[];
};

/** Deprecated or macro-language codes that devices still report, mapped to their current code. */
const LANGUAGE_ALIASES: Record<string, string> = {
  iw: 'he',
  in: 'id',
  ji: 'yi',
  jw: 'jv',
  mo: 'ro',
  tl: 'fil',
  no: 'nb',
};

/** Regions whose Chinese is written in Traditional characters by default. */
const HANT_REGIONS = new Set(['TW', 'HK', 'MO']);

const LANGUAGE = /^[a-z]{2,3}$/;
const SCRIPT = /^[a-z]{4}$/;
const REGION = /^([a-z]{2}|\d{3})$/;
const VARIANT = /^([a-z\d]{5,8}|\d[a-z\d]{3})$/;

/**
 * Parses a device or user supplied tag (`en_US`, `zh-TW`, `sr-Latn-RS`, `pt-br`). Returns null for
 * anything that is not a usable language tag. Extensions (`-u-…`, `-x-…`) and POSIX suffixes
 * (`.UTF-8`, `@euro`) are dropped: they never change which translation is shown.
 */
export function parseLocale(input: string | null | undefined): ParsedLocale | null {
  if (typeof input !== 'string') return null;
  const cleaned = input.trim().replace(/[.@].*$/, '').replace(/_/g, '-');
  if (!cleaned) return null;
  const parts = cleaned.toLowerCase().split('-');
  const singleton = parts.findIndex((p) => p.length === 1);
  const subtags = singleton === -1 ? parts : parts.slice(0, singleton);
  const [lang, ...rest] = subtags;
  if (!lang || !LANGUAGE.test(lang)) return null;
  const out: ParsedLocale = { language: LANGUAGE_ALIASES[lang] ?? lang, variants: [] };
  let i = 0;
  if (rest[i] && SCRIPT.test(rest[i]!)) {
    out.script = rest[i]![0]!.toUpperCase() + rest[i]!.slice(1);
    i++;
  }
  if (rest[i] && REGION.test(rest[i]!)) {
    out.region = rest[i]!.toUpperCase();
    i++;
  }
  for (; i < rest.length; i++) {
    if (!VARIANT.test(rest[i]!)) return null;
    out.variants.push(rest[i]!);
  }
  if (out.language === 'zh' && !out.script) out.script = out.region && HANT_REGIONS.has(out.region) ? 'Hant' : 'Hans';
  return out;
}

export function formatLocale(p: ParsedLocale): LocaleTag {
  return [p.language, p.script, p.region, ...p.variants].filter(Boolean).join('-');
}

/**
 * Canonical form: `en_US` → `en-US`, `zh_CN` → `zh-Hans-CN`, `zh-TW` → `zh-Hant-TW`, `iw` → `he`.
 * Returns null when the input is not a language tag.
 */
export function canonicalizeLocale(input: string | null | undefined): LocaleTag | null {
  const parsed = parseLocale(input);
  return parsed ? formatLocale(parsed) : null;
}

export function isLocaleTag(input: unknown): input is LocaleTag {
  return typeof input === 'string' && canonicalizeLocale(input) === input;
}

/** The language subtag only (`pt-BR` → `pt`). */
export function languageOf(tag: LocaleTag): string {
  return parseLocale(tag)?.language ?? tag.split('-')[0]!.toLowerCase();
}
