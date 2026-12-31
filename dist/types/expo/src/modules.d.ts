export type LocalizationModule = {
    getLocales(): Array<{
        languageTag: string;
        regionCode?: string | null;
    }>;
};
export type FileLike = {
    exists: boolean;
    textSync(): string;
    write(s: string): void;
    delete(): void;
    moveSync(dest: unknown, o?: {
        overwrite?: boolean;
    }): void;
};
export type FileSystemModule = {
    File: new (...parts: unknown[]) => FileLike;
    Directory: new (...parts: unknown[]) => {
        exists: boolean;
        create(o?: {
            intermediates?: boolean;
            idempotent?: boolean;
        }): void;
    };
    Paths: {
        document: unknown;
    };
};
export type AppStateModule = {
    addEventListener(type: 'change', cb: (state: string) => void): {
        remove(): void;
    };
};
export type PlatformModule = {
    OS: string;
};
export declare const loadLocalization: () => LocalizationModule | null;
export declare const loadFileSystem: () => FileSystemModule | null;
export declare const loadReactNative: () => {
    AppState: AppStateModule;
    Platform: PlatformModule;
} | null;
