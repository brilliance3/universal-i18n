import { canonicalizeLocale } from './canonicalize';
import { directionOf, type TextDirection } from './direction';
import { languageFacts } from './languages';

export type LocaleStatus = 'active' | 'planned' | 'disabled';
export type LocaleTier = 'bundled' | 'remote';
/** source: written by the team · reviewed: native-speaker reviewed · draft: team draft pending review · machine: machine translated. */
export type ReviewStatus = 'source' | 'reviewed' | 'draft' | 'machine';
/**
 * What a language's translation is trusted for. `ui` is ordinary text; `payment` and `legal` need
 * reviewed text (never machine translation). Apps may add their own boolean features.
 */
export type LocaleFeatures = { ui: boolean; payment: boolean; legal: boolean } & Record<string, boolean>;

/** One language as an app ships it. Names and direction default to the platform's language facts. */
export type RegistryLocale = {
  tag: string;
  englishName?: string;
  nativeName?: string;
  direction?: TextDirection;
  tier: LocaleTier;
  status: LocaleStatus;
  reviewStatus: ReviewStatus;
  packVersion: number;
  features: LocaleFeatures;
};

/** An app's registry file (`locales/registry.json`). */
export type LocaleRegistry = {
  /** Language whose text defines the keys (the source of the key types). */
  keySource: string;
  /** Language translators translate from. */
  translationSource: string;
  /**
   * The end of every fallback chain, in order. `fallback: 'en'` is the same as `fallbacks: ['en']`.
   * An app written in Korean uses `['ko', 'en']`: source language first, English last.
   */
  fallback?: string;
  fallbacks?: string[];
  locales: RegistryLocale[];
};

export type ResolvedRegistryLocale = Required<Pick<RegistryLocale, 'englishName' | 'nativeName' | 'direction'>> & RegistryLocale;

export type Registry = {
  raw: LocaleRegistry;
  fallbacks: string[];
  locales: ResolvedRegistryLocale[];
  /** Languages whose text ships inside the app: `active` and `bundled`. Only these are offered as supported. */
  bundledLocales: string[];
  /** `active` languages delivered as remote packs. */
  remoteLocales: string[];
  entry(tag: string): ResolvedRegistryLocale | undefined;
};

/** Reads an app registry; names and direction come from the platform facts when the app omits them. */
export function createRegistry(raw: LocaleRegistry): Registry {
  const locales = raw.locales.map((l) => {
    const f = languageFacts(l.tag);
    return {
      ...l,
      englishName: l.englishName ?? f?.englishName ?? l.tag,
      nativeName: l.nativeName ?? f?.nativeName ?? l.tag,
      direction: l.direction ?? f?.direction ?? directionOf(l.tag),
    };
  });
  const fallbacks = raw.fallbacks?.length ? [...raw.fallbacks] : [raw.fallback ?? 'en'];
  return {
    raw,
    fallbacks,
    locales,
    bundledLocales: locales.filter((l) => l.tier === 'bundled' && l.status === 'active').map((l) => l.tag),
    remoteLocales: locales.filter((l) => l.tier === 'remote' && l.status === 'active').map((l) => l.tag),
    entry: (tag) => locales.find((l) => l.tag === tag),
  };
}

const STATUSES = ['active', 'planned', 'disabled'];
const TIERS = ['bundled', 'remote'];
const REVIEW = ['source', 'reviewed', 'draft', 'machine'];

/**
 * Registry gate: canonical unique tags, directions that match the
 * script, names, known statuses, payment/legal never on machine translation, an active remote
 * language has a published pack, and the key source and fallbacks are active bundled languages.
 */
export function checkRegistry(raw: LocaleRegistry): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  const reg = createRegistry(raw);
  for (const l of reg.locales) {
    const at = `registry ${l.tag}`;
    const canonical = canonicalizeLocale(l.tag);
    if (canonical !== l.tag) errors.push(`${at}: not a canonical BCP 47 tag (expected ${canonical ?? 'a language tag'})`);
    if (seen.has(l.tag)) errors.push(`${at}: duplicate`);
    seen.add(l.tag);
    if (!l.nativeName?.trim() || !l.englishName?.trim()) errors.push(`${at}: nativeName and englishName are required`);
    if (l.direction !== directionOf(l.tag)) errors.push(`${at}: direction ${l.direction} but the script is ${directionOf(l.tag)}`);
    if (!STATUSES.includes(l.status)) errors.push(`${at}: unknown status ${l.status}`);
    if (!TIERS.includes(l.tier)) errors.push(`${at}: unknown tier ${l.tier}`);
    if (!REVIEW.includes(l.reviewStatus)) errors.push(`${at}: unknown reviewStatus ${l.reviewStatus}`);
    if (!Number.isInteger(l.packVersion) || l.packVersion < 0) errors.push(`${at}: packVersion must be a non-negative integer`);
    const f = (l.features ?? {}) as Record<string, unknown>;
    for (const k of ['ui', 'payment', 'legal']) if (typeof f[k] !== 'boolean') errors.push(`${at}: features.${k} must be true or false`);
    for (const [k, v] of Object.entries(f)) if (typeof v !== 'boolean') errors.push(`${at}: features.${k} must be true or false`);
    if (l.reviewStatus === 'machine' && (f.payment || f.legal)) errors.push(`${at}: machine translations cannot enable payment or legal text`);
    if (l.tier === 'remote' && l.status === 'active' && l.packVersion < 1) errors.push(`${at}: an active remote locale needs a published packVersion`);
  }
  const must = [raw.keySource, raw.translationSource, ...reg.fallbacks].map((t, i) => [i === 0 ? 'keySource' : i === 1 ? 'translationSource' : 'fallback', t] as const);
  for (const [key, tag] of must) {
    const e = reg.entry(tag);
    if (!e || e.status !== 'active' || e.tier !== 'bundled') errors.push(`registry ${key} ${tag} must be an active bundled locale`);
  }
  if (!reg.locales.some((l) => l.reviewStatus === 'source')) errors.push('registry: no source language');
  return errors;
}

/**
 * Critical translation gate: payment and legal text only in a language
 * whose translation is trusted for it. Always: never on machine translation. With `release`:
 * only `source` or `reviewed` text (drafts must pass native review first).
 */
export function checkCritical(raw: LocaleRegistry, release: boolean): string[] {
  const errors: string[] = [];
  for (const l of raw.locales) {
    if (l.status !== 'active') continue;
    const critical = (['payment', 'legal'] as const).filter((k) => l.features[k]);
    if (!critical.length) continue;
    if (l.reviewStatus === 'machine') errors.push(`${l.tag}: ${critical.join(', ')} enabled on machine translation`);
    if (release && l.reviewStatus === 'draft') errors.push(`${l.tag}: ${critical.join(', ')} enabled but the translation is a draft awaiting native review`);
  }
  return errors;
}
