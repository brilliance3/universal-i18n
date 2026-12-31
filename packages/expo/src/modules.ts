/**
 * The parts of expo-localization, expo-file-system (SDK 54+ File/Directory API) and react-native
 * this adapter uses, typed structurally and loaded lazily, so the package needs no
 * Expo install to build and tests can pass fakes.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
declare const require: (id: string) => unknown;

export type LocalizationModule = { getLocales(): Array<{ languageTag: string; regionCode?: string | null }> };
export type FileLike = { exists: boolean; textSync(): string; write(s: string): void; delete(): void; moveSync(dest: unknown, o?: { overwrite?: boolean }): void };
export type FileSystemModule = {
  File: new (...parts: unknown[]) => FileLike;
  Directory: new (...parts: unknown[]) => { exists: boolean; create(o?: { intermediates?: boolean; idempotent?: boolean }): void };
  Paths: { document: unknown };
};
export type AppStateModule = { addEventListener(type: 'change', cb: (state: string) => void): { remove(): void } };
export type PlatformModule = { OS: string };

function load<T>(id: string): T | null {
  try {
    return (require(id) as T) ?? null;
  } catch {
    return null;
  }
}

export const loadLocalization = () => load<LocalizationModule>('expo-localization');
export const loadFileSystem = () => load<FileSystemModule>('expo-file-system');
export const loadReactNative = () => load<{ AppState: AppStateModule; Platform: PlatformModule }>('react-native');
