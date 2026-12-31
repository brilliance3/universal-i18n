import { type AppStateModule, type LocalizationModule } from './modules.js';
/** The device's preferred languages in OS order (the per-app language first when one is set). */
export declare function readDeviceLocales(localization?: LocalizationModule | null): string[];
/**
 * The device's region (Settings → Region on iOS, the system locale's country on Android), for formatting
 * dates and numbers apart from the UI language. null when unknown.
 */
export declare function readDeviceRegion(localization?: LocalizationModule | null): string | null;
/** Calls back when the app returns to the foreground (where Android delivers a changed app language). */
export declare function subscribeAppForeground(cb: () => void, appState?: AppStateModule | null): () => void;
/**
 * Device languages, re-read whenever the app returns to the foreground.
 * Pass `deps` in tests.
 */
export declare function useDeviceLocales(deps?: {
    localization?: LocalizationModule | null;
    appState?: AppStateModule | null;
}): string[];
