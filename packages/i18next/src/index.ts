/**
 * @universal-i18n/i18next — the translator, on i18next, configured per app: resources, namespaces,
 * critical namespaces and the fallback chain are the app's.
 *
 * Missing text policy: a non-critical key missing in the chosen locale falls back along its chain
 * (pt-AO → pt-PT → [source] → en) and is reported; a key missing in a critical namespace (payment,
 * consent, sign-in…), or missing everywhere, renders a visible ⟦key⟧ marker and is reported — never
 * silently replaced.
 */
import i18next, { type i18n as I18nInstance } from 'i18next';
import { fallbackChain, interpolate, type Interpolation, type Params, type ResourceTree } from '@universal-i18n/core';

export type LocaleResources = Readonly<Record<string, ResourceTree>>;

export type MissingReport = {
  locale: string;
  key: string;
  /** `fallback`: shown from the fallback chain because the locale lacked a non-critical key. */
  reason: 'key' | 'param' | 'fallback';
  param?: string;
};

export type Translator<K extends string = string> = {
  locale: string;
  /** The underlying i18next instance, for react-i18next's <I18nextProvider> / <Trans>. */
  instance: I18nInstance;
  t: (key: K, params?: Params) => string;
};

export type I18nConfig = {
  /** Bundled resources by locale tag: `{ en: { common: {...}, auth: {...} }, ko: {...} }`. */
  resources: Readonly<Record<string, LocaleResources>>;
  /** Locale whose text defines the keys (registry `keySource`). */
  keySource: string;
  /** Namespaces the app loads. Default: every namespace of the key source. */
  namespaces?: readonly string[];
  /** Namespaces that never fall back to another language. Default none. */
  critical?: readonly string[];
  defaultNS?: string;
  /** End of every chain (registry `fallbacks`). Default `['en']`. */
  fallbacks?: readonly string[];
  /** `single` `{name}` (default) or i18next's `double` `{{name}}`. */
  interpolation?: Interpolation;
  /** `.` by default. `false` for apps whose keys are sentences (e.g. Korean sentences as keys). */
  keySeparator?: string | false;
  nsSeparator?: string | false;
};

const PLURAL = /_(zero|one|two|few|many|other)$/;

export function createI18n<K extends string = string>(config: I18nConfig) {
  const source = config.resources[config.keySource];
  if (!source) throw new Error(`no resources for the key source ${config.keySource}`);
  const namespaces = config.namespaces ?? Object.keys(source);
  const critical = config.critical ?? [];
  const style = config.interpolation ?? 'single';
  const keySeparator = config.keySeparator ?? '.';
  const chainOptions = { fallbacks: config.fallbacks };

  /** Which namespace owns each key; built once from the key source (paths are unique across namespaces). */
  const keyNs = new Map<string, string>();
  const indexKeys = (tree: ResourceTree, ns: string, prefix: string) => {
    for (const [k, v] of Object.entries(tree)) {
      const path = prefix && keySeparator !== false ? `${prefix}${keySeparator}${k}` : k;
      if (typeof v === 'string') keyNs.set(path.replace(PLURAL, ''), ns);
      else if (v && typeof v === 'object' && !Array.isArray(v)) indexKeys(v, ns, path);
      else keyNs.set(path, ns); // arrays (returnObjects)
    }
  };
  for (const ns of namespaces) if (source[ns]) indexKeys(source[ns]!, ns, '');

  const namespaceOf = (key: string): string | undefined => keyNs.get(key);

  /** A synchronous i18next instance for one locale with its fallback chain loaded. */
  function createI18nInstance(locale: string, messages?: Partial<Record<string, LocaleResources>>): I18nInstance {
    const instance = i18next.createInstance();
    const res: Partial<Record<string, LocaleResources>> = { ...config.resources, ...messages };
    const loaded = fallbackChain(locale, chainOptions).filter((l) => res[l]);
    if (!loaded.includes(locale) && res[locale]) loaded.unshift(locale);
    void instance.init({
      lng: locale,
      supportedLngs: false,
      resources: Object.fromEntries(loaded.map((l) => [l, res[l]])) as never,
      ns: [...namespaces],
      defaultNS: config.defaultNS ?? namespaces[0] ?? 'common',
      fallbackLng: false,
      initAsync: false,
      returnNull: false,
      returnEmptyString: false,
      interpolation: style === 'single' ? { prefix: '{', suffix: '}', escapeValue: false, skipOnVariables: true } : { escapeValue: false },
      pluralSeparator: '_',
      keySeparator,
      nsSeparator: config.nsSeparator ?? ':',
    });
    return instance;
  }

  function createTranslator(locale: string, options: { messages?: LocaleResources; onMissing?: (report: MissingReport) => void } = {}): Translator<K> {
    const i18n = createI18nInstance(locale, options.messages ? { [locale]: options.messages } : undefined);
    const chain = fallbackChain(locale, chainOptions).filter((l) => l !== locale);

    const t = (key: K, params?: Params): string => {
      const ns = keyNs.get(key);
      const opts = { ns, count: params?.count } as Record<string, unknown>;
      let lng = locale;
      if (!ns || !i18n.exists(key, { ...opts, lng: locale })) {
        // Critical text (payment, consent, sign-in) is never shown in another language.
        const next = ns && !critical.includes(ns) ? chain.find((l) => i18n.exists(key, { ...opts, lng: l })) : undefined;
        if (!next) {
          options.onMissing?.({ locale, key, reason: 'key' });
          return `⟦${key}⟧`;
        }
        options.onMissing?.({ locale, key, reason: 'fallback' });
        lng = next;
      }
      // Interpolation is done here (not by i18next) so a missing param stays visible and is reported.
      const raw = i18n.t(key, { ns, lng, count: params?.count, skipInterpolation: true } as never) as unknown as string;
      return interpolate(String(raw), params, (param) => options.onMissing?.({ locale, key, reason: 'param', param }), style);
    };

    return { locale, t, instance: i18n };
  }

  return { namespaces, critical, namespaceOf, createI18nInstance, createTranslator };
}

export type AppI18n<K extends string = string> = ReturnType<typeof createI18n<K>>;
