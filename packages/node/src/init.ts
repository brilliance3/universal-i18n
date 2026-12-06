/**
 * `universal-i18n init`: the files an app needs before `check` can run, written once and never
 * overwritten. The source language is active (`source`); English is active as the final fallback
 * with honest `machine` review status until a person checks it (no payment/legal). With `all`, the
 * other languages of the 39-language list are registered as `planned` remote packs: listed,
 * never offered.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { LANGUAGES, languageFacts, type InterpolationStyle, type LocaleRegistry, type RegistryLocale } from '@universal-i18n/core';
import { CONFIG_FILE, loadApp, type AppConfig } from './config';
import { generatedFiles } from './check';

export type InitOptions = {
  /** Language the app is written in (default `ko`). */
  source?: string;
  /** Register the rest of the 39 languages as planned. */
  all?: boolean;
  interpolation?: InterpolationStyle;
  /** First namespace file (default `ui`). */
  namespace?: string;
};

const none = { ui: true, payment: false, legal: false };

/** Writes the files under `root` and returns their paths relative to it, in the order written. */
export function initApp(root: string, opts: InitOptions = {}): string[] {
  const source = opts.source ?? 'ko';
  if (!languageFacts(source)) throw new Error(`source ${source} is not in the 39-language list`);
  const ns = opts.namespace ?? 'ui';

  const locales: RegistryLocale[] = [{ tag: source, tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: { ui: true, payment: true, legal: true } }];
  if (source !== 'en') locales.push({ tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'machine', packVersion: 0, features: none });
  if (opts.all) {
    for (const l of LANGUAGES) {
      if (!locales.some((r) => r.tag === l.tag)) locales.push({ tag: l.tag, tier: 'remote', status: 'planned', reviewStatus: 'machine', packVersion: 0, features: none });
    }
  }
  const registry: LocaleRegistry = { keySource: source, translationSource: source, fallbacks: ['en'], locales };
  const config: AppConfig = {
    registry: 'locales/registry.json',
    catalogs: 'locales/catalogs',
    critical: [],
    ...(opts.interpolation ? { interpolation: opts.interpolation } : {}),
    generated: {
      keys: 'src/i18n/generated/keys.ts',
      resources: 'src/i18n/generated/resources.ts',
      supportedLocales: 'src/i18n/generated/supported-locales.json',
    },
    audit: { dirs: ['src'] },
  };

  const values: Array<[string, unknown]> = [
    [CONFIG_FILE, config],
    [config.registry, registry],
    ...[...new Set([source, 'en'])].map((tag): [string, unknown] => [`${config.catalogs}/${tag}/${ns}.json`, {}]),
  ];
  const taken = values.map(([p]) => p).filter((p) => existsSync(join(root, p)));
  if (taken.length) throw new Error(`already exists: ${taken.join(', ')} (init never overwrites; edit the files instead)`);

  const write = (rel: string, text: string) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  for (const [p, v] of values) write(p, `${JSON.stringify(v, null, 2)}\n`);
  const generated = generatedFiles(loadApp(join(root, CONFIG_FILE)));
  for (const f of generated) write(f.path, f.content);
  return [...values.map(([p]) => p), ...generated.map((f) => f.path)];
}
