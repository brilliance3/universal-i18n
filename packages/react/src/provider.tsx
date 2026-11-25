import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  directionOf,
  englishName,
  nativeName,
  normalizePreference,
  resolveLocale,
  SYSTEM_PREFERENCE,
  type CachedPack,
  type LanguagePreference,
  type LocaleFeatures,
  type LocaleResolution,
  type ManifestEntry,
  type NormalizeOptions,
  type PackSource,
  type Registry,
  type TextDirection,
} from '@universal-i18n/core';
import type { AppI18n, LocaleResources, MissingReport, Translator } from '@universal-i18n/i18next';
import type { AvailableLanguage } from './picker';
import type { PreferenceStore } from './stores';

export type I18nContextValue<K extends string = string> = Translator<K> & {
  preference: LanguagePreference;
  /** Accepts a preference or a stored legacy form ('system', 'ko', 'auto' with `normalize`). */
  setPreference: (preference: LanguagePreference | string) => void;
  resolution: LocaleResolution;
  /** What "follow the device" would show. */
  deviceLocale: string;
  direction: TextDirection;
  /** What the shown language's translation is trusted for (payment/legal need reviewed text). */
  features: LocaleFeatures;
  /** Languages to offer: shipped ones plus downloadable packs. Never planned languages. */
  languages: AvailableLanguage[];
  /** A downloadable language: 'loading' while its pack is fetched (the fallback shows meanwhile). */
  packStatus: 'ready' | 'loading' | 'unavailable';
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function useI18n<K extends string = string>(): I18nContextValue<K> {
  const v = useContext(I18nContext);
  if (!v) throw new Error('useI18n must be used inside <I18nProvider>');
  return v as unknown as I18nContextValue<K>;
}

const NO_CRITICAL: LocaleFeatures = { ui: true, payment: false, legal: false };
const MANIFEST_REFRESH_MS = 60 * 60 * 1000;

export type I18nProviderProps<K extends string = string> = {
  /** The app's translator factory (typed keys pass through to useI18n<K>()). */
  app: AppI18n<K>;
  registry: Registry;
  /** Device languages in OS order (see useBrowserLocales / the Expo adapter). */
  deviceLocales: readonly string[];
  store?: PreferenceStore | null;
  /** Preference to start with instead of the stored one (tests, embeds). */
  initialPreference?: LanguagePreference | string;
  normalize?: NormalizeOptions;
  /** Downloadable language packs (optional). */
  packSource?: PackSource<LocaleResources> | null;
  /** Calls back when the app returns to the foreground (manifest refresh at most hourly). */
  subscribeForeground?: (onForeground: () => void) => () => void;
  onMissing?: (report: MissingReport) => void;
  /** Called with the shown locale and direction (e.g. applyToDocument on the web). */
  onApply?: (locale: string, direction: TextDirection) => void;
  /** Re-reads the store when it changes outside the app (e.g. a portal writing its key). */
  subscribeStore?: (onChange: () => void) => () => void;
  children: ReactNode;
};

/**
 * Resolves the language (explicit choice → device languages in order → fallback), builds the
 * translator, keeps the choice in the store, and swaps in downloaded packs once verified.
 * Drafts and screen state survive a language change.
 */
export function I18nProvider<K extends string = string>(props: I18nProviderProps<K>) {
  const { app, registry, store = null, normalize, onMissing, onApply } = props;
  const [preference, setPreferenceState] = useState<LanguagePreference>(() =>
    normalizePreference(props.initialPreference !== undefined ? props.initialPreference : store?.load(), normalize),
  );
  const setPreference = useCallback(
    (next: LanguagePreference | string) => {
      const value = normalizePreference(next, normalize);
      setPreferenceState(value);
      store?.save?.(value);
    },
    [store, normalize],
  );
  useEffect(() => {
    if (!props.subscribeStore || !store) return;
    return props.subscribeStore(() => setPreferenceState(store.load() ?? SYSTEM_PREFERENCE));
  }, [props.subscribeStore, store]);

  const remote = useRemotePacks(props.packSource ?? null, registry, props.subscribeForeground);
  const devices = props.deviceLocales;

  const value = useMemo<I18nContextValue<K>>(() => {
    const base = { bundledLocales: registry.bundledLocales, remoteLocales: remote.remoteLocales, fallbacks: registry.fallbacks };
    const resolution = resolveLocale({ ...base, preference, deviceLocales: devices });
    const deviceLocale = resolveLocale({ ...base, preference: SYSTEM_PREFERENCE, deviceLocales: devices }).resolvedLocale;
    const pack = resolution.packSource === 'remote' ? remote.packs[resolution.resolvedLocale] : undefined;
    const last = registry.fallbacks[registry.fallbacks.length - 1]!;
    // A downloadable language without its pack yet shows the fallback until the pack arrives.
    const shown = resolution.packSource === 'remote' && !pack ? last : resolution.resolvedLocale;
    const translator = app.createTranslator(shown, { onMissing, messages: pack?.messages });
    const direction = pack?.direction ?? directionOf(translator.locale);
    const features = pack?.features ?? registry.entry(translator.locale)?.features ?? NO_CRITICAL;
    const packStatus = resolution.packSource !== 'remote' || pack ? 'ready' : remote.failed.has(resolution.resolvedLocale) ? 'unavailable' : 'loading';
    return { ...translator, preference, setPreference, resolution, deviceLocale, direction, features, languages: remote.languages, packStatus };
  }, [app, registry, preference, setPreference, devices, onMissing, remote]);

  const wanted = value.resolution.packSource === 'remote' ? value.resolution.resolvedLocale : null;
  useEffect(() => {
    if (wanted) remote.ensure(wanted);
  }, [wanted, remote]);
  useEffect(() => {
    onApply?.(value.locale, value.direction);
  }, [onApply, value.locale, value.direction]);

  return <I18nContext.Provider value={value as unknown as I18nContextValue}>{props.children}</I18nContext.Provider>;
}

type RemoteState = {
  packs: Record<string, CachedPack<LocaleResources>>;
  remoteLocales: string[];
  languages: AvailableLanguage[];
  failed: Set<string>;
  ensure: (locale: string) => void;
};

/**
 * Cached packs are read once at start; the manifest is checked in the background (and again on
 * foreground, at most hourly). Languages the server stopped offering are no longer used once a
 * manifest has been read. Failures keep the previous pack or the fallback (never block start-up).
 */
function useRemotePacks(src: PackSource<LocaleResources> | null, registry: Registry, subscribeForeground?: (cb: () => void) => () => void): RemoteState {
  const [packs, setPacks] = useState<Record<string, CachedPack<LocaleResources>>>(() => Object.fromEntries((src?.cached() ?? []).map((p) => [p.locale, p])));
  const [manifest, setManifest] = useState<ManifestEntry[] | null>(null);
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const inFlight = useRef(new Set<string>());
  const lastManifest = useRef(0);

  useEffect(() => {
    if (!src) return;
    let alive = true;
    const load = () => {
      if (Date.now() - lastManifest.current < MANIFEST_REFRESH_MS) return;
      lastManifest.current = Date.now();
      src
        .manifest()
        .then((m) => alive && setManifest(m.locales))
        .catch(() => {
          lastManifest.current = 0;
        });
    };
    load();
    const unsub = subscribeForeground?.(load);
    return () => {
      alive = false;
      unsub?.();
    };
  }, [src, subscribeForeground]);

  const ensure = useCallback(
    (locale: string) => {
      if (!src || !manifest) return;
      const entry = manifest.find((e) => e.locale === locale);
      if (!entry || inFlight.current.has(locale)) return;
      if (packs[locale]?.packVersion === entry.packVersion) {
        src.touch(locale);
        return;
      }
      inFlight.current.add(locale);
      src
        .download(entry)
        .then((p) => setPacks((cur) => ({ ...cur, [p.locale]: p })))
        .catch(() => setFailed((cur) => new Set(cur).add(locale)))
        .finally(() => inFlight.current.delete(locale));
    },
    [src, manifest, packs],
  );

  return useMemo(() => {
    const bundled: AvailableLanguage[] = registry.bundledLocales.map((tag) => {
      const e = registry.entry(tag);
      return { tag, nativeName: nativeName(tag, e), englishName: englishName(tag, e), remote: false };
    });
    const offered = manifest ? manifest.map((e) => e.locale) : Object.keys(packs);
    const usable = manifest ? offered.filter((l) => packs[l] || manifest.some((e) => e.locale === l)) : offered;
    const remoteLanguages: AvailableLanguage[] = usable
      .filter((tag) => !registry.bundledLocales.includes(tag))
      .map((tag) => {
        const e = manifest?.find((x) => x.locale === tag) ?? packs[tag]!;
        return { tag, nativeName: e.nativeName, englishName: e.englishName, remote: true };
      });
    return { packs, remoteLocales: usable, languages: [...bundled, ...remoteLanguages], failed, ensure };
  }, [packs, manifest, failed, ensure, registry]);
}
