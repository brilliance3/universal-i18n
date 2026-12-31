import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyzeNamespace, checkCritical, checkRegistry, type ValidateOptions } from '@universal-i18n/core';
import type { LoadedApp } from './config';
import { renderAndroidLocaleConfig, renderKeys, renderResources, renderSupportedLocales, supportedLocales } from './generate';
import { relative, dirname } from 'node:path';
import { checkReviewLock } from './review';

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
      const file = join(app.path(n.dir), `${tag}.json`);
      if (!existsSync(file)) {
        errors.push(`${n.dir}/${tag}.json missing (app name and permission prompts)`);
        continue;
      }
      const s = JSON.parse(readFileSync(file, 'utf8')) as { ios?: Record<string, string>; android?: Record<string, string> };
      for (const k of n.ios ?? []) if (!s.ios?.[k]?.trim()) errors.push(`${n.dir}/${tag}.json: ios.${k} missing`);
      for (const k of n.android ?? []) if (!s.android?.[k]?.trim()) errors.push(`${n.dir}/${tag}.json: android.${k} missing`);
    }
  }
  const review = checkReviewLock(app, opts.release ?? false);
  errors.push(...review.errors);
  notes.push(...review.notes);
  return { errors, notes };
}
