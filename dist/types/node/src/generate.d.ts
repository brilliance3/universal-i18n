import type { LoadedApp } from './config.js';
/** Key unions per namespace from the key source (plural suffixes removed). */
export declare function renderKeys(app: LoadedApp): string;
/** A module importing every active bundled catalog (app namespaces only). */
export declare function renderResources(app: LoadedApp, from: string): string;
/** What the app declares to iOS (CFBundleLocalizations) and Android (localeConfig): exactly what ships. */
export declare function supportedLocales(app: LoadedApp): {
    locales: string[];
    rtl: string[];
};
export declare function renderSupportedLocales(app: LoadedApp): string;
export declare function renderAndroidLocaleConfig(app: LoadedApp): string;
/** `<locale>.lproj/InfoPlist.strings` per shipped language with native strings, from `<nativeStrings.dir>/<locale>.json` `ios`. */
export declare function renderInfoPlistStrings(app: LoadedApp, folder: string): Array<{
    path: string;
    content: string;
}>;
export type NativeStringsFile = {
    ios?: Record<string, string>;
    android?: Record<string, string>;
};
/** `<nativeStrings.dir>/<locale>.json`, or undefined when the file is missing. */
export declare function readNativeStrings(app: LoadedApp, tag: string): NativeStringsFile | undefined;
