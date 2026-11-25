/**
 * Downloaded language packs with an offline cache and rollback. The app starts with whatever is cached, checks the manifest in the background, downloads a
 * newer pack only for the language it needs, verifies it (checksum, version, integrity) and only then
 * swaps it in. A failure keeps the previous pack (or the fallback language); it never blocks start-up.
 * Storage is an adapter (`PackFiles`): Expo file system, browser storage, Node fs or memory.
 */
import type { LocaleFeatures, ReviewStatus } from './registry';
import type { PackExpectation } from './pack';
import type { TextDirection } from './direction';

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
export type Manifest = { generatedAt: string; locales: ManifestEntry[] };

export type CachedPack<M> = Omit<ManifestEntry, 'url'> & { messages: M; lastUsed: number };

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

export type Verify<M> = (file: unknown, expected: PackExpectation) => { ok: true; messages: M } | { ok: false; reason: string };

/** People use one or two languages; older packs are deleted. */
export const MAX_CACHED_PACKS = 2;
const INDEX = 'index.json';
type IndexEntry<M> = Omit<CachedPack<M>, 'messages'>;

const fileName = (locale: string, version: number) => `${locale}@${version}.json`;

export function createPackSource<M>(opts: {
  files: PackFiles;
  baseUrl: string;
  verify: Verify<M>;
  /** Manifest path relative to `baseUrl`. Default `/v1/localization/manifest`. */
  manifestPath?: string;
  maxCached?: number;
  fetch?: typeof fetch;
  now?: () => number;
}): PackSource<M> {
  const { files, baseUrl, verify } = opts;
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const manifestPath = opts.manifestPath ?? '/v1/localization/manifest';
  const maxCached = opts.maxCached ?? MAX_CACHED_PACKS;

  const readIndex = (): IndexEntry<M>[] => {
    try {
      const raw = files.read(INDEX);
      const parsed = raw ? (JSON.parse(raw) as { packs?: IndexEntry<M>[] }) : null;
      return Array.isArray(parsed?.packs) ? parsed!.packs : [];
    } catch {
      return [];
    }
  };
  const writeIndex = (packs: IndexEntry<M>[]) => files.write(INDEX, JSON.stringify({ version: 1, packs }));

  const getJson = async (path: string): Promise<unknown> => {
    const res = await doFetch(`${baseUrl.replace(/\/$/, '')}${path}`, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  return {
    cached() {
      const out: CachedPack<M>[] = [];
      for (const e of readIndex()) {
        try {
          const raw = files.read(fileName(e.locale, e.packVersion));
          if (!raw) continue;
          // Re-verified on read: a file damaged on disk is ignored, not shown.
          const v = verify(JSON.parse(raw), e);
          if (v.ok) out.push({ ...e, messages: v.messages });
        } catch {
          // skip
        }
      }
      return out;
    },
    async manifest() {
      const m = (await getJson(manifestPath)) as Manifest;
      if (!m || !Array.isArray(m.locales)) throw new Error('bad manifest');
      return m;
    },
    async download(entry) {
      const file = await getJson(entry.url);
      const v = verify(file, entry);
      if (!v.ok) throw new Error(`pack rejected: ${v.reason}`);
      const { url: _url, ...meta } = entry;
      void _url;
      const record: IndexEntry<M> = { ...meta, lastUsed: now() };
      // New version under its own name first; the index swap makes it current, then files no
      // longer referenced (older version of this language, evicted languages) go.
      files.write(fileName(entry.locale, entry.packVersion), JSON.stringify(file));
      const before = readIndex();
      const others = before.filter((e) => e.locale !== entry.locale).sort((a, b) => b.lastUsed - a.lastUsed);
      const keep = [record, ...others].slice(0, maxCached);
      writeIndex(keep);
      const kept = new Set(keep.map((e) => fileName(e.locale, e.packVersion)));
      for (const e of before) {
        const name = fileName(e.locale, e.packVersion);
        if (!kept.has(name)) files.remove(name);
      }
      return { ...record, messages: v.messages };
    },
    touch(locale) {
      const packs = readIndex();
      const hit = packs.find((p) => p.locale === locale);
      if (!hit) return;
      hit.lastUsed = now();
      writeIndex(packs);
    },
  };
}

export function memoryPackFiles(): PackFiles & { files: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    files: map,
    read: (n) => map.get(n) ?? null,
    write: (n, t) => void map.set(n, t),
    remove: (n) => void map.delete(n),
  };
}
