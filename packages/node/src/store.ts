/**
 * App Store and Google Play listing text per language: `<storeListing.dir>/<locale>.json`, checked against
 * the stores' length limits and exported in the fastlane layout (deliver / supply). Text is never invented:
 * a shipped language without a listing file is reported, not filled in.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { LoadedApp } from './config';

export type StorePlatform = 'appStore' | 'googlePlay';
export type StoreListing = {
  appStore?: { name?: string; subtitle?: string; keywords?: string; promotionalText?: string; description?: string; releaseNotes?: string };
  googlePlay?: { title?: string; shortDescription?: string; fullDescription?: string; releaseNotes?: string };
};

/** Character limits (App Store Connect product page; Google Play store listing) and the required fields. */
export const STORE_FIELDS: Record<StorePlatform, Array<{ field: string; max: number; required: boolean; file: string }>> = {
  appStore: [
    { field: 'name', max: 30, required: true, file: 'name.txt' },
    { field: 'subtitle', max: 30, required: false, file: 'subtitle.txt' },
    { field: 'keywords', max: 100, required: true, file: 'keywords.txt' },
    { field: 'promotionalText', max: 170, required: false, file: 'promotional_text.txt' },
    { field: 'description', max: 4000, required: true, file: 'description.txt' },
    { field: 'releaseNotes', max: 4000, required: false, file: 'release_notes.txt' },
  ],
  googlePlay: [
    { field: 'title', max: 30, required: true, file: 'title.txt' },
    { field: 'shortDescription', max: 80, required: true, file: 'short_description.txt' },
    { field: 'fullDescription', max: 4000, required: true, file: 'full_description.txt' },
    { field: 'releaseNotes', max: 500, required: false, file: 'changelogs/default.txt' },
  ],
};

/**
 * Store locale codes of the 39 languages (App Store Connect locale shortcodes, including the Bangla, Tamil,
 * Telugu and Urdu pages added in 2026; Google Play listing languages as fastlane supply names them).
 * null: App Store Connect has no Persian, Filipino, Swahili or Afrikaans product page. Override any entry in
 * the config; an override of null leaves that language off that store on purpose.
 */
export const STORE_LOCALES: Record<string, { appStore: string | null; googlePlay: string | null }> = {
  ko: { appStore: 'ko', googlePlay: 'ko-KR' },
  en: { appStore: 'en-US', googlePlay: 'en-US' },
  ja: { appStore: 'ja', googlePlay: 'ja-JP' },
  'zh-Hans': { appStore: 'zh-Hans', googlePlay: 'zh-CN' },
  'zh-Hant': { appStore: 'zh-Hant', googlePlay: 'zh-TW' },
  es: { appStore: 'es-ES', googlePlay: 'es-ES' },
  fr: { appStore: 'fr-FR', googlePlay: 'fr-FR' },
  de: { appStore: 'de-DE', googlePlay: 'de-DE' },
  'pt-BR': { appStore: 'pt-BR', googlePlay: 'pt-BR' },
  'pt-PT': { appStore: 'pt-PT', googlePlay: 'pt-PT' },
  it: { appStore: 'it', googlePlay: 'it-IT' },
  nl: { appStore: 'nl-NL', googlePlay: 'nl-NL' },
  pl: { appStore: 'pl', googlePlay: 'pl-PL' },
  ru: { appStore: 'ru', googlePlay: 'ru-RU' },
  tr: { appStore: 'tr', googlePlay: 'tr-TR' },
  ar: { appStore: 'ar-SA', googlePlay: 'ar' },
  hi: { appStore: 'hi', googlePlay: 'hi-IN' },
  id: { appStore: 'id', googlePlay: 'id' },
  vi: { appStore: 'vi', googlePlay: 'vi' },
  th: { appStore: 'th', googlePlay: 'th' },
  uk: { appStore: 'uk', googlePlay: 'uk' },
  cs: { appStore: 'cs', googlePlay: 'cs-CZ' },
  ro: { appStore: 'ro', googlePlay: 'ro' },
  hu: { appStore: 'hu', googlePlay: 'hu-HU' },
  el: { appStore: 'el', googlePlay: 'el-GR' },
  he: { appStore: 'he', googlePlay: 'iw-IL' },
  fa: { appStore: null, googlePlay: 'fa' },
  ur: { appStore: 'ur-PK', googlePlay: 'ur' },
  bn: { appStore: 'bn-BD', googlePlay: 'bn-BD' },
  ta: { appStore: 'ta-IN', googlePlay: 'ta-IN' },
  te: { appStore: 'te-IN', googlePlay: 'te-IN' },
  ms: { appStore: 'ms', googlePlay: 'ms' },
  fil: { appStore: null, googlePlay: 'fil' },
  sw: { appStore: null, googlePlay: 'sw' },
  af: { appStore: null, googlePlay: 'af' },
  da: { appStore: 'da', googlePlay: 'da-DK' },
  sv: { appStore: 'sv', googlePlay: 'sv-SE' },
  nb: { appStore: 'no', googlePlay: 'no-NO' },
  fi: { appStore: 'fi', googlePlay: 'fi-FI' },
};

/** Stores count characters, not bytes or UTF-16 units. */
const length = (s: string) => [...s].length;

function config(app: LoadedApp) {
  const c = app.config.storeListing!;
  return { dir: c.dir, platforms: c.platforms ?? (['appStore', 'googlePlay'] as StorePlatform[]), overrides: { appStore: c.appStoreLocales ?? {}, googlePlay: c.playLocales ?? {} } };
}

export function storeLocale(app: LoadedApp, tag: string, platform: StorePlatform): string | null {
  const o = config(app).overrides[platform];
  if (Object.prototype.hasOwnProperty.call(o, tag)) return o[tag] || null;
  return STORE_LOCALES[tag]?.[platform] ?? null;
}

/** A language left off a store on purpose (`appStoreLocales: { "fa": null }`): no listing for that store is needed. */
const optedOut = (app: LoadedApp, tag: string, platform: StorePlatform) => {
  const o = config(app).overrides[platform];
  return Object.prototype.hasOwnProperty.call(o, tag) && !o[tag];
};

export function readListing(app: LoadedApp, tag: string): StoreListing | null {
  const p = app.path(join(config(app).dir, `${tag}.json`));
  if (!existsSync(p)) return null;
  try {
    const v = JSON.parse(readFileSync(p, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    throw new Error(`${config(app).dir}/${tag}.json: not JSON`);
  }
}

/** Errors for the listing files: limits and required fields always; a shipped language without one with --release. */
export function checkStoreListings(app: LoadedApp, release: boolean): { errors: string[]; notes: string[] } {
  if (!app.config.storeListing) return { errors: [], notes: [] };
  const { dir, platforms } = config(app);
  const errors: string[] = [];
  const notes: string[] = [];
  const shipped = app.registry.bundledLocales;
  const unknownPlatform = platforms.filter((p) => !(p in STORE_FIELDS));
  if (unknownPlatform.length) return { errors: [`storeListing.platforms: ${unknownPlatform.join(', ')} is not appStore or googlePlay`], notes };
  // Two languages on one store code would overwrite each other in the export.
  for (const platform of platforms) {
    const seen = new Map<string, string>();
    for (const tag of shipped) {
      const code = optedOut(app, tag, platform) ? null : storeLocale(app, tag, platform);
      if (!code) continue;
      if (seen.has(code)) errors.push(`storeListing: ${seen.get(code)} and ${tag} both use the ${platform === 'appStore' ? 'App Store' : 'Google Play'} locale ${code}`);
      else seen.set(code, tag);
    }
  }
  const abs = app.path(dir);
  const files = existsSync(abs) ? readdirSync(abs).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)) : [];
  for (const tag of files) if (!app.registry.entry(tag)) errors.push(`${dir}/${tag}.json: ${tag} is not in the registry`);
  for (const tag of shipped) {
    let l: StoreListing | null;
    try {
      l = readListing(app, tag);
    } catch (e) {
      errors.push((e as Error).message);
      continue;
    }
    if (!l) {
      if (release) errors.push(`${dir}/${tag}.json missing (store listing of a shipped language)`);
      continue;
    }
    for (const platform of platforms) {
      if (optedOut(app, tag, platform)) continue;
      if (!storeLocale(app, tag, platform)) {
        errors.push(`${dir}/${tag}.json: no ${platform === 'appStore' ? 'App Store' : 'Google Play'} locale known for ${tag} (set storeListing.${platform === 'appStore' ? 'appStoreLocales' : 'playLocales'}.${tag} to its code, or to null to leave ${tag} off that store)`);
        continue;
      }
      const section = (l[platform] ?? {}) as Record<string, unknown>;
      for (const f of STORE_FIELDS[platform]) {
        const v = section[f.field];
        if (v !== undefined && typeof v !== 'string') errors.push(`${dir}/${tag}.json: ${platform}.${f.field} is not text`);
        else if (!v?.trim()) {
          if (f.required) errors.push(`${dir}/${tag}.json: ${platform}.${f.field} missing`);
        } else if (length(v) > f.max) errors.push(`${dir}/${tag}.json: ${platform}.${f.field} is ${length(v)} characters, the store allows ${f.max}`);
      }
    }
    const status = app.registry.entry(tag)!.reviewStatus;
    if (status === 'machine' || status === 'draft') notes.push(`${tag}: store listing with ${status} app text: have a person read it before submitting`);
  }
  return { errors, notes };
}

/** Writes the listings of the shipped languages in the fastlane layout. Nothing is written when any listing has an error. */
export function exportStoreListings(app: LoadedApp, out: string): { files: string[]; errors: string[] } {
  const { errors } = checkStoreListings(app, true);
  if (errors.length) return { files: [], errors };
  const { platforms } = config(app);
  const files: string[] = [];
  for (const tag of app.registry.bundledLocales) {
    const l = readListing(app, tag)!;
    for (const platform of platforms) {
      if (optedOut(app, tag, platform)) continue;
      const code = storeLocale(app, tag, platform)!;
      const section = (l[platform] ?? {}) as Record<string, string | undefined>;
      for (const f of STORE_FIELDS[platform]) {
        const v = section[f.field]?.trim();
        if (!v) continue;
        const rel = platform === 'appStore' ? join(code, f.file) : join('android', code, f.file);
        const p = join(out, rel);
        mkdirSync(dirname(p), { recursive: true });
        writeFileSync(p, v + '\n');
        files.push(rel);
      }
    }
  }
  return { files, errors: [] };
}

/**
 * What to write per shipped language for a translator or translation tool: the key-source listing, the
 * store codes and the limits, for languages with no listing or one with errors.
 */
export function storeBrief(app: LoadedApp): { source: string; sourceListing: StoreListing | null; limits: typeof STORE_FIELDS; languages: Array<{ tag: string; appStore: string | null; googlePlay: string | null; missing: boolean; errors: string[] }> } {
  const { dir } = config(app);
  const source = app.rawRegistry.keySource;
  const { errors } = checkStoreListings(app, true);
  const languages = app.registry.bundledLocales
    .filter((t) => t !== source)
    .map((tag) => {
      const mine = errors.filter((e) => e.startsWith(`${dir}/${tag}.json`));
      return { tag, appStore: storeLocale(app, tag, 'appStore'), googlePlay: storeLocale(app, tag, 'googlePlay'), missing: !existsSync(app.path(join(dir, `${tag}.json`))), errors: mine };
    })
    .filter((l) => l.missing || l.errors.length);
  let sourceListing: StoreListing | null = null;
  try {
    sourceListing = readListing(app, source);
  } catch {
    sourceListing = null;
  }
  return { source, sourceListing, limits: STORE_FIELDS, languages };
}
