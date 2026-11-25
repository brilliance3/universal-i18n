/**
 * Native configuration from the generated `supported-locales.json` (`universal-i18n generate`), for
 * an app.config.ts: Expo's `locales` map (app name and permission prompts per language) and the iOS
 * language list, so the system per-app language setting lists exactly what ships. Android 13+ uses
 * the generated `locales_config.xml` (wire it with the app's config plugin or native project).
 */
export type SupportedLocales = { locales: string[]; rtl: string[] };

export function expoLocalesMap(supported: SupportedLocales, nativeDir = './locales'): Record<string, string> {
  return Object.fromEntries(supported.locales.map((tag) => [tag, `${nativeDir.replace(/\/$/, '')}/${tag}.json`]));
}

export function iosInfoPlist(supported: SupportedLocales): { CFBundleLocalizations: string[]; CFBundleAllowMixedLocalizations: true } {
  return { CFBundleLocalizations: [...supported.locales], CFBundleAllowMixedLocalizations: true };
}
