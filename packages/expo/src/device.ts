import { useEffect, useReducer } from 'react';
import { loadLocalization, loadReactNative, type AppStateModule, type LocalizationModule } from './modules';

/** The device's preferred languages in OS order (the per-app language first when one is set). */
export function readDeviceLocales(localization: LocalizationModule | null = loadLocalization()): string[] {
  try {
    return localization?.getLocales().map((l) => l.languageTag).filter(Boolean) ?? [];
  } catch {
    return [];
  }
}

/** Calls back when the app returns to the foreground (where Android delivers a changed app language). */
export function subscribeAppForeground(cb: () => void, appState: AppStateModule | null = loadReactNative()?.AppState ?? null): () => void {
  if (!appState) return () => undefined;
  const sub = appState.addEventListener('change', (s) => {
    if (s === 'active') cb();
  });
  return () => sub.remove();
}

/**
 * Device languages, re-read whenever the app returns to the foreground.
 * Pass `deps` in tests.
 */
export function useDeviceLocales(deps: { localization?: LocalizationModule | null; appState?: AppStateModule | null } = {}): string[] {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeAppForeground(bump, deps.appState === undefined ? undefined : deps.appState), [deps.appState]);
  return readDeviceLocales(deps.localization === undefined ? undefined : deps.localization);
}
