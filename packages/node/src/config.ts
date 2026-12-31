import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createRegistry, type InterpolationStyle, type LocaleRegistry, type Registry, type Tree } from '@universal-i18n/core';

/** `universal-i18n.config.json` at the app root. Paths are relative to that file. */
export type AppConfig = {
  /** App registry (languages, status, review status, features). */
  registry: string;
  /** Catalog folder: `<dir>/<locale>/<namespace>.json` (or `<dir>/<namespace>.<locale>.json`, see `catalogLayout`). */
  catalogs: string;
  /**
   * `folders` (default): one folder per language, `<dir>/<locale>/<namespace>.json`.
   * `flat`: every file in one folder, `<dir>/<namespace>.<locale>.json` (for apps that already keep
   * their dictionaries that way). Namespaces may not contain a dot.
   */
  catalogLayout?: CatalogLayout;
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
    /**
     * Capacitor / native iOS: the folder holding Info.plist (e.g. `ios/App/App`). Gets
     * `<locale>.lproj/InfoPlist.strings` for every shipped language from the `ios` native strings
     * (app name, permission prompts). Expo apps use `expoLocalesMap` instead.
     */
    iosInfoPlistStrings?: string;
  };
  /** `audit`: folders to scan (default `src`), file extensions, paths to skip, translate function names (default `t`). */
  audit?: { dirs?: string[]; extensions?: string[]; ignore?: string[]; functions?: string[] };
  /**
   * Review record (`universal-i18n review approve`): what a person approved, as digests of the source and the
   * translation. With it, `check` reports keys of a `reviewed` language whose source changed or whose
   * translation was edited after approval (errors with --release). Commit this file.
   */
  reviewLock?: string;
  /**
   * App Store / Google Play listing text: `<dir>/<locale>.json` with `appStore` (name, subtitle, keywords,
   * promotionalText, description, releaseNotes) and `googlePlay` (title, shortDescription, fullDescription,
   * releaseNotes). `check` enforces the stores' limits; with --release every shipped language needs one.
   * `universal-i18n store export --out fastlane/metadata` writes the fastlane layout.
   */
  storeListing?: { dir: string; platforms?: Array<'appStore' | 'googlePlay'>; appStoreLocales?: Record<string, string | null>; playLocales?: Record<string, string | null> };
  /** Native strings per locale (app name, permission prompts): `<dir>/<locale>.json` with required keys. */
  nativeStrings?: {
    dir: string;
    ios?: string[];
    android?: string[];
    /**
     * Capacitor / native iOS Info.plist. `check --release` requires text in every shipped language
     * for each user-visible key it holds (`NS…UsageDescription`, `CFBundleDisplayName`, `CFBundleName`).
     */
    iosInfoPlist?: string;
    /** Xcode `project.pbxproj`. `check --release` requires InfoPlist.strings in it and every shipped language in `knownRegions`. */
    iosProject?: string;
    /**
     * Android `res` folder (e.g. `android/app/src/main/res`). `check --release` requires every
     * `android` key (default `app_name`) with text in `values-<locale>/strings.xml` for every shipped language.
     */
    androidRes?: string;
    /** Language of `res/values/` (no qualifier); that language may keep its text there. */
    androidDefaultLocale?: string;
  };
};

export type CatalogLayout = 'folders' | 'flat';

export type LoadedApp = {
  root: string;
  config: AppConfig;
  registry: Registry;
  rawRegistry: LocaleRegistry;
  catalogDir: string;
  /** Path of one catalog file relative to `catalogDir`, with `/` separators. */
  catalogFile(locale: string, ns: string): string;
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
  const layout = config.catalogLayout ?? 'folders';
  if (layout !== 'folders' && layout !== 'flat') throw new Error(`catalogLayout must be "folders" or "flat", not ${JSON.stringify(layout)}`);
  const catalogFile = (locale: string, ns: string) => (layout === 'flat' ? `${ns}.${locale}.json` : `${locale}/${ns}.json`);
  /** Flat layout: `[ns, locale]` of every `<ns>.<locale>.json` in the folder. */
  const flatFiles = () =>
    existsSync(catalogDir)
      ? readdirSync(catalogDir)
          .map((f) => /^([^.]+)\.([^.]+)\.json$/.exec(f))
          .filter((m): m is RegExpExecArray => !!m)
          .map((m) => [m[1]!, m[2]!] as const)
      : [];
  const readNs = (locale: string, ns: string): Tree | undefined => {
    const f = join(catalogDir, catalogFile(locale, ns));
    try {
      return JSON.parse(readFileSync(f, 'utf8')) as Tree;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new Error(`${f}: ${(e as Error).message}`, { cause: e });
    }
  };
  const listNs = (locale: string) => {
    if (layout === 'flat') {
      const list = flatFiles().filter(([, l]) => l === locale).map(([ns]) => ns).sort();
      return list.length ? list : null;
    }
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
    catalogFile,
    namespaces,
    appNamespaces: namespaces.filter((n) => !separate.includes(n)),
    path,
    readNs,
    listNs,
    catalogLocales: () =>
      layout === 'flat'
        ? [...new Set(flatFiles().map(([, l]) => l))].sort()
        : existsSync(catalogDir)
          ? readdirSync(catalogDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
          : [],
  };
}
