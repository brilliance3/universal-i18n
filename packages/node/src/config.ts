import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createRegistry, type InterpolationStyle, type LocaleRegistry, type Registry, type Tree } from '@universal-i18n/core';

/** `universal-i18n.config.json` at the app root. Paths are relative to that file. */
export type AppConfig = {
  /** App registry (languages, status, review status, features). */
  registry: string;
  /** Catalog folder: `<dir>/<locale>/<namespace>.json`. */
  catalogs: string;
  /** Namespaces that never fall back to another language (payment, legal, sign-in…). */
  critical?: string[];
  /** Namespaces only some bundles load (e.g. an operator console); still checked, not in app resources. */
  separateNamespaces?: string[];
  interpolation?: InterpolationStyle;
  /** Keys are sentences (`.`/`:` are part of the key, e.g. Korean sentences used as keys). Default false. */
  sentenceKeys?: boolean;
  /** Reject Hangul outside Korean (default true). */
  scriptGuard?: boolean;
  /** Generated files (never edit by hand; `check` fails when they are out of date). */
  generated?: {
    /** TypeScript key unions per namespace. */
    keys?: string;
    /** TypeScript module importing every bundled catalog. */
    resources?: string;
    /** `{ locales, rtl }` for native app configuration. */
    supportedLocales?: string;
    /** Android 13+ per-app language list (`res/xml/locales_config.xml`). */
    androidLocaleConfig?: string;
  };
  /** `audit`: folders to scan (default `src`), file extensions, paths to skip, translate function names (default `t`). */
  audit?: { dirs?: string[]; extensions?: string[]; ignore?: string[]; functions?: string[] };
  /** Native strings per locale (app name, permission prompts): `<dir>/<locale>.json` with required keys. */
  nativeStrings?: { dir: string; ios?: string[]; android?: string[] };
};

export type LoadedApp = {
  root: string;
  config: AppConfig;
  registry: Registry;
  rawRegistry: LocaleRegistry;
  catalogDir: string;
  /** Namespaces of the key source, sorted. */
  namespaces: string[];
  appNamespaces: string[];
  path(rel: string): string;
  readNs(locale: string, ns: string): Tree | undefined;
  listNs(locale: string): string[] | null;
  catalogLocales(): string[];
};

export const CONFIG_FILE = 'universal-i18n.config.json';

export function loadApp(configPath: string = CONFIG_FILE): LoadedApp {
  const file = resolve(configPath);
  if (!existsSync(file)) throw new Error(`${configPath} not found`);
  const root = dirname(file);
  const config = JSON.parse(readFileSync(file, 'utf8')) as AppConfig;
  const path = (rel: string) => resolve(root, rel);
  const rawRegistry = JSON.parse(readFileSync(path(config.registry), 'utf8')) as LocaleRegistry;
  const registry = createRegistry(rawRegistry);
  const catalogDir = path(config.catalogs);
  const readNs = (locale: string, ns: string): Tree | undefined => {
    const f = join(catalogDir, locale, `${ns}.json`);
    try {
      return JSON.parse(readFileSync(f, 'utf8')) as Tree;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new Error(`${f}: ${(e as Error).message}`, { cause: e });
    }
  };
  const listNs = (locale: string) => {
    const d = join(catalogDir, locale);
    return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort() : null;
  };
  const namespaces = listNs(rawRegistry.keySource) ?? [];
  const separate = config.separateNamespaces ?? [];
  return {
    root,
    config,
    registry,
    rawRegistry,
    catalogDir,
    namespaces,
    appNamespaces: namespaces.filter((n) => !separate.includes(n)),
    path,
    readNs,
    listNs,
    catalogLocales: () => (existsSync(catalogDir) ? readdirSync(catalogDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : []),
  };
}
