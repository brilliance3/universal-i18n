/**
 * Downloaded language packs with an offline cache and rollback. The app starts with whatever is cached, checks the manifest in the background, downloads a
 * newer pack only for the language it needs, verifies it (checksum, version, integrity) and only then
 * swaps it in. A failure keeps the previous pack (or the fallback language); it never blocks start-up.
 * Storage is an adapter (`PackFiles`): Expo file system, browser storage, Node fs or memory.
 */
import type { LocaleFeatures, ReviewStatus } from './registry.js';
import type { PackExpectation } from './pack.js';
import type { TextDirection } from './direction.js';
/** One downloadable language in the server's manifest. Bundled languages are not listed. */
export type ManifestEntry = PackExpectation & {
    nativeName: string;
    englishName: string;
    direction: TextDirection;
    reviewStatus: ReviewStatus;
    features: LocaleFeatures;
    /** Immutable URL of this version, relative to the base URL. */
    url: string;
};
export type Manifest = {
    generatedAt: string;
    locales: ManifestEntry[];
};
export type CachedPack<M> = Omit<ManifestEntry, 'url'> & {
    messages: M;
    lastUsed: number;
};
/** Small text files under one directory; `write` must be atomic (write elsewhere, then move). */
export type PackFiles = {
    read(name: string): string | null;
    write(name: string, text: string): void;
    remove(name: string): void;
};
export type PackSource<M> = {
    /** Packs on the device, read synchronously at start (each re-verified). */
    cached(): CachedPack<M>[];
    manifest(): Promise<Manifest>;
    /** Downloads, verifies and stores one pack; resolves with it or rejects without touching the cache. */
    download(entry: ManifestEntry): Promise<CachedPack<M>>;
    /** Marks a pack as in use (eviction keeps the most recently used). */
    touch(locale: string): void;
};
export type Verify<M> = (file: unknown, expected: PackExpectation) => {
    ok: true;
    messages: M;
} | {
    ok: false;
    reason: string;
};
/** People use one or two languages; older packs are deleted. */
export declare const MAX_CACHED_PACKS = 2;
export declare function createPackSource<M>(opts: {
    files: PackFiles;
    baseUrl: string;
    verify: Verify<M>;
    /** Manifest path relative to `baseUrl`. Default `/v1/localization/manifest`. */
    manifestPath?: string;
    maxCached?: number;
    fetch?: typeof fetch;
    now?: () => number;
}): PackSource<M>;
export declare function memoryPackFiles(): PackFiles & {
    files: Map<string, string>;
};
