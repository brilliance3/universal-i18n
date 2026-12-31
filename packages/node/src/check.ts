import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyzeNamespace, checkCritical, checkRegistry, type ValidateOptions } from '@universal-i18n/core';
import type { LoadedApp } from './config';
import { readNativeStrings, renderAndroidLocaleConfig, renderInfoPlistStrings, renderKeys, renderResources, renderSupportedLocales, supportedLocales } from './generate';
import { relative, dirname } from 'node:path';
import { checkReviewLock } from './review';
import { checkStoreListings } from './store';

export type CheckResult = { errors: string[]; notes: string[] };

export function validateOptions(app: LoadedApp): ValidateOptions {
  return { interpolation: app.config.interpolation ?? 'single', scriptGuard: app.config.scriptGuard === false ? false : undefined };
}

/** Relative import path from a generated module to the catalog folder. */
export function catalogImportPath(app: LoadedApp, generatedFile: string): string {
  const rel = relative(dirname(app.path(generatedFile)), app.catalogDir).replace(/\\/g, '/');
  return rel.startsWith('.') ? rel : `./${rel}`;
}

/** Every generated file with its expected content. */
export function generatedFiles(app: LoadedApp): Array<{ path: string; content: string }> {
  const g = app.config.generated ?? {};
  const out: Array<{ path: string; content: string }> = [];
  if (g.keys) out.push({ path: g.keys, content: renderKeys(app) });
  if (g.resources) out.push({ path: g.resources, content: renderResources(app, catalogImportPath(app, g.resources)) });
  if (g.supportedLocales) out.push({ path: g.supportedLocales, content: renderSupportedLocales(app) });
  if (g.androidLocaleConfig) out.push({ path: g.androidLocaleConfig, content: renderAndroidLocaleConfig(app) });
  if (g.iosInfoPlistStrings) out.push(...renderInfoPlistStrings(app, g.iosInfoPlistStrings));
  return out;
}

/**
 * The CI gate. Errors fail the build:
 * - registry and critical-text rules (release: payment/legal need source or reviewed text)
 * - every active bundled language has every namespace and key of the key source, the same
 *   placeholders, every plural category it needs, no empty values, no foreign script
 * - catalog folders belong to registered languages; a planned language's folder (work in progress)
 *   is checked for broken text only and reported with its coverage, never offered as supported
 * - generated files are up to date (they are never edited by hand)
 * - native strings exist for every shipped language
 * - release, native iOS: every user-visible Info.plist key has text in every shipped language, the
 *   texts are generated as InfoPlist.strings, and the Xcode project includes them for every language
 * - release, Android: every shipped language has its user-visible values in values-<locale>/strings.xml
 * - with `reviewLock`: a `reviewed` language's text still matches what a person approved
 */
export function runCheck(app: LoadedApp, opts: { release?: boolean } = {}): CheckResult {
  const errors: string[] = [];
  const notes: string[] = [];
  errors.push(...checkRegistry(app.rawRegistry));
  errors.push(...checkCritical(app.rawRegistry, opts.release ?? false));
  const vopts = validateOptions(app);
  const source = app.rawRegistry.keySource;
  const flat = app.config.catalogLayout === 'flat';
  if (!app.namespaces.length) errors.push(`${app.config.catalogs}/${flat ? `*.${source}.json` : source}: key source catalog missing`);

  for (const dir of app.catalogLocales()) {
    const entry = app.registry.entry(dir);
    if (!entry) errors.push(`${app.config.catalogs}/${dir}: not in the registry`);
    else if (entry.status === 'disabled') errors.push(`${app.config.catalogs}/${dir}: registry says disabled`);
  }

  for (const entry of app.registry.locales) {
    const files = app.listNs(entry.tag);
    const shipped = entry.tier === 'bundled' && entry.status === 'active';
    if (!files) {
      if (shipped) errors.push(`${entry.tag}: ${app.config.catalogs}/${flat ? `*.${entry.tag}.json files` : `${entry.tag} folder`} missing`);
      continue;
    }
    if (entry.tag === source) continue;
    const extra = files.filter((ns) => !app.namespaces.includes(ns));
    if (extra.length) errors.push(`${entry.tag}: unknown namespace file(s) ${extra.join(', ')}`);
    let total = 0;
    let missing = 0;
    for (const ns of app.namespaces) {
      const src = app.readNs(source, ns)!;
      const tgt = app.readNs(entry.tag, ns);
      if (!tgt) {
        if (shipped) errors.push(`${app.catalogFile(entry.tag, ns)} missing`);
        else {
          const a = analyzeNamespace(entry.tag, ns, src, {}, vopts);
          total += a.total;
          missing += a.missingKeys;
        }
        continue;
      }
      const a = analyzeNamespace(entry.tag, ns, src, tgt, vopts);
      errors.push(...a.errors);
      // Coverage counts keys, a plural group once: per-form counts gave over 100% missing for Arabic.
      total += analyzeNamespace(source, ns, src, src, vopts).total;
      missing += a.total ? a.missingKeys : analyzeNamespace(source, ns, src, src, vopts).total;
      if (shipped) errors.push(...a.missing);
    }
    if (!shipped) notes.push(`${entry.tag} (${entry.status}): ${total ? Math.round(((total - missing) / total) * 100) : 0}% translated — not offered until it is complete and active`);
  }

  for (const f of generatedFiles(app)) {
    const p = app.path(f.path);
    if (!existsSync(p) || readFileSync(p, 'utf8') !== f.content) errors.push(`${f.path} is out of date: run universal-i18n generate`);
  }

  const n = app.config.nativeStrings;
  if (n) {
    for (const tag of supportedLocales(app).locales) {
      const s = readNativeStrings(app, tag);
      if (!s) {
        errors.push(`${n.dir}/${tag}.json missing (app name and permission prompts)`);
        continue;
      }
      for (const k of n.ios ?? []) if (!s.ios?.[k]?.trim()) errors.push(`${n.dir}/${tag}.json: ios.${k} missing`);
      for (const k of n.android ?? []) if (!s.android?.[k]?.trim()) errors.push(`${n.dir}/${tag}.json: android.${k} missing`);
    }
    if (opts.release) errors.push(...checkIosNative(app), ...checkAndroidNative(app));
  }
  const store = checkStoreListings(app, opts.release ?? false);
  errors.push(...store.errors);
  notes.push(...store.notes);
  const review = checkReviewLock(app, opts.release ?? false);
  errors.push(...review.errors);
  notes.push(...review.notes);
  return { errors, notes };
}

/** Info.plist keys people see: permission prompts and the app name (system sign-in sheets show CFBundleName). */
const USER_VISIBLE_PLIST_KEY = /^(NS\w*UsageDescription|CFBundleDisplayName|CFBundleName)$/;

/** Release checks for a Capacitor / native iOS project (nothing to do for Expo, whose config plugin writes the strings). */
function checkIosNative(app: LoadedApp): string[] {
  const n = app.config.nativeStrings!;
  const errors: string[] = [];
  const shipped = supportedLocales(app).locales;
  if (n.iosInfoPlist) {
    const plist = readFileSync(app.path(n.iosInfoPlist), 'utf8');
    const keys = [...plist.matchAll(/<key>\s*([^<\s]+)\s*<\/key>/g)].map((m) => m[1]!).filter((k) => USER_VISIBLE_PLIST_KEY.test(k));
    for (const key of [...new Set(keys)].sort()) {
      for (const tag of shipped) {
        if (!readNativeStrings(app, tag)?.ios?.[key]?.trim()) errors.push(`${n.iosInfoPlist}: ${key} has no ${tag} text (${n.dir}/${tag}.json ios.${key})`);
      }
    }
    if (!app.config.generated?.iosInfoPlistStrings) {
      errors.push(`${n.iosInfoPlist}: set generated.iosInfoPlistStrings (the folder holding Info.plist) so the native strings reach the app as <locale>.lproj/InfoPlist.strings`);
    }
  }
  if (n.iosProject) {
    const project = readFileSync(app.path(n.iosProject), 'utf8');
    if (!/\bInfoPlist\.strings\b/.test(project)) {
      errors.push(`${n.iosProject}: InfoPlist.strings is not in the Xcode project, so iOS never reads it (Xcode: add the .lproj files to the App target, then Localize)`);
    }
    const block = /knownRegions\s*=\s*\(([^)]*)\)/.exec(project)?.[1] ?? '';
    const regions = new Set(block.split(',').map((r) => r.trim().replace(/^"|"$/g, '')).filter(Boolean));
    const lacking = shipped.filter((t) => !regions.has(t));
    if (lacking.length) errors.push(`${n.iosProject}: knownRegions lacks ${lacking.join(', ')}`);
  }
  return errors;
}

/** Old language codes Android still reads in resource folders. */
const ANDROID_LEGACY: Record<string, string> = { he: 'iw', id: 'in', yi: 'ji' };
/** Region folders that mean a Chinese script on Android before `b+` qualifiers. */
const ANDROID_ZH: Record<string, string[]> = { Hans: ['CN', 'SG'], Hant: ['TW', 'HK', 'MO'] };

/** Resource folders Android reads for a BCP 47 tag, the recommended one first. */
export function androidValuesDirs(tag: string): string[] {
  const parts = tag.split('-');
  const lang = parts[0]!.toLowerCase();
  const script = parts.find((p, i) => i > 0 && p.length === 4);
  const region = parts.find((p, i) => i > 0 && (p.length === 2 || /^\d{3}$/.test(p)));
  const langs = [lang, ...(ANDROID_LEGACY[lang] ? [ANDROID_LEGACY[lang]!] : [])];
  const out: string[] = [];
  for (const l of langs) {
    if (!script) out.push(`values-${l}${region ? `-r${region.toUpperCase()}` : ''}`);
    out.push(`values-b+${[l, script, region].filter(Boolean).join('+')}`);
    if (script && lang === 'zh') for (const r of ANDROID_ZH[script] ?? []) out.push(`values-zh-r${r}`);
  }
  if (script && !out.includes(`values-b+${lang}+${script}`)) out.push(`values-b+${lang}+${script}`);
  return [...new Set(out)];
}

/** Text of `<string name="key">` in a strings.xml, trimmed ('' when empty or absent). */
function androidString(xml: string, key: string): string {
  const m = new RegExp(`<string\\s+name="${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*?(?:/>|>([\\s\\S]*?)</string>)`).exec(xml);
  return (m?.[1] ?? '').trim();
}

/** Release checks for an Android project's per-language strings.xml (pairs with the generated locales_config.xml). */
function checkAndroidNative(app: LoadedApp): string[] {
  const n = app.config.nativeStrings!;
  if (!n.androidRes) return [];
  const errors: string[] = [];
  const res = n.androidRes.replace(/\/$/, '');
  const keys = n.android?.length ? n.android : ['app_name'];
  for (const tag of supportedLocales(app).locales) {
    const dirs = [...androidValuesDirs(tag), ...(tag === n.androidDefaultLocale ? ['values'] : [])];
    const dir = dirs.find((d) => existsSync(join(app.path(res), d, 'strings.xml')));
    if (!dir) {
      const shown = androidValuesDirs(tag).filter((d, i) => i === 0 || /^values-(zh-r|iw|in|ji)/.test(d));
      const hint = n.androidDefaultLocale ? '' : ' (or set nativeStrings.androidDefaultLocale to the language of values/)';
      errors.push(`${res}: no strings.xml for ${tag} (${shown[0]}/${shown.length > 1 ? ` or ${shown[1]}/…` : ''}): ${keys.join(', ')} fall back to another language${hint}`);
      continue;
    }
    const xml = readFileSync(join(app.path(res), dir, 'strings.xml'), 'utf8');
    for (const k of keys) if (!androidString(xml, k)) errors.push(`${res}/${dir}/strings.xml: ${k} has no ${tag} text`);
  }
  return errors;
}
