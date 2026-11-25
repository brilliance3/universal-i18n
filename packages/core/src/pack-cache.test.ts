/** Offline cache, rollback and eviction against a fake server. */
import { describe, expect, it } from 'vitest';
import { createPackSource, memoryPackFiles, type Manifest, type ManifestEntry } from './pack-cache';
import { createPackTools, packChecksum } from './pack';
import { pseudoLocalize } from './pseudo';

const source = { common: { close: 'Close', items_one: '{count} item', items_other: '{count} items' }, payment: { total: 'Total {amount}' } };
const tools = createPackTools({ source, critical: ['payment'] });

function server() {
  const packs = new Map<string, { entry: ManifestEntry; file: unknown }>();
  let down = false;
  let corrupt = false;
  const publish = (locale: string, mark = '') => {
    const version = (packs.get(locale)?.entry.packVersion ?? 0) + 1;
    const namespaces = tools.buildPackNamespaces(locale, (t) => `${mark}${pseudoLocalize(t)}`);
    const entry: ManifestEntry = { locale, packVersion: version, checksum: packChecksum(namespaces), nativeName: locale, englishName: locale, direction: 'ltr', reviewStatus: 'machine', features: { ui: true, payment: false, legal: false }, url: `/packs/${locale}/${version}` };
    packs.set(locale, { entry, file: { format: 1, locale, packVersion: version, namespaces } });
  };
  const fakeFetch = (async (url: string): Promise<Response> => {
    if (down) throw new Error('network down');
    const path = new URL(url).pathname;
    let body: unknown;
    if (path === '/v1/localization/manifest') body = { generatedAt: 'x', locales: [...packs.values()].map((p) => p.entry) } satisfies Manifest;
    else {
      const p = [...packs.values()].find((x) => x.entry.url === path);
      if (!p) return { ok: false, status: 404, json: async () => ({}) } as Response;
      body = JSON.parse(JSON.stringify(p.file));
      if (corrupt) (body as { namespaces: { common: Record<string, string> } }).namespaces.common.extra = 'tampered';
    }
    return { ok: true, status: 200, json: async () => body } as Response;
  }) as typeof fetch;
  return { publish, fetch: fakeFetch, setDown: (v: boolean) => (down = v), setCorrupt: (v: boolean) => (corrupt = v) };
}

describe('pack cache (offline cache and rollback)', () => {
  it('a downloaded pack is used offline on the next start', async () => {
    const s = server();
    s.publish('uk');
    const files = memoryPackFiles();
    const online = createPackSource({ files, baseUrl: 'https://api.test', fetch: s.fetch, verify: tools.verifyPackFile });
    const pack = await online.download((await online.manifest()).locales[0]!);
    expect(pack.locale).toBe('uk');
    s.setDown(true);
    const offline = createPackSource({ files, baseUrl: 'https://api.test', fetch: s.fetch, verify: tools.verifyPackFile });
    expect(offline.cached().map((p) => p.locale)).toEqual(['uk']);
    await expect(offline.manifest()).rejects.toThrow();
  });

  it('a corrupt download is rejected and the previous pack stays', async () => {
    const s = server();
    s.publish('uk');
    const files = memoryPackFiles();
    const src = createPackSource({ files, baseUrl: 'https://api.test', fetch: s.fetch, verify: tools.verifyPackFile });
    await src.download((await src.manifest()).locales[0]!);
    s.publish('uk', 'v2 ');
    s.setCorrupt(true);
    await expect(src.download((await src.manifest()).locales[0]!)).rejects.toThrow(/pack rejected/);
    expect(src.cached().map((p) => [p.locale, p.packVersion])).toEqual([['uk', 1]]);
  });

  it('a file damaged on disk is ignored, not shown', async () => {
    const s = server();
    s.publish('uk');
    const files = memoryPackFiles();
    const src = createPackSource({ files, baseUrl: 'https://api.test', fetch: s.fetch, verify: tools.verifyPackFile });
    await src.download((await src.manifest()).locales[0]!);
    const stored = JSON.parse(files.read('uk@1.json')!) as { namespaces: { common: Record<string, string> } };
    stored.namespaces.common.close = 'Hacked';
    files.write('uk@1.json', JSON.stringify(stored));
    expect(src.cached()).toEqual([]);
  });

  it('keeps at most two packs and replaces old versions', async () => {
    const s = server();
    for (const l of ['uk', 'cs', 'ro']) s.publish(l);
    const files = memoryPackFiles();
    let t = 0;
    const src = createPackSource({ files, baseUrl: 'https://api.test', fetch: s.fetch, verify: tools.verifyPackFile, now: () => ++t });
    const m = await src.manifest();
    for (const l of ['uk', 'cs', 'ro']) await src.download(m.locales.find((e) => e.locale === l)!);
    expect(src.cached().map((p) => p.locale).sort()).toEqual(['cs', 'ro']);
    s.publish('ro', 'v2 ');
    await src.download((await src.manifest()).locales.find((e) => e.locale === 'ro')!);
    expect([...files.files.keys()].filter((k) => k.startsWith('ro@'))).toEqual(['ro@2.json']);
  });

  it('a pack missing a critical namespace key is rejected', () => {
    const namespaces = tools.buildPackNamespaces('uk', (t) => t) as { payment: Record<string, string> };
    delete namespaces.payment.total;
    const file = { format: 1, locale: 'uk', packVersion: 1, namespaces };
    expect(tools.verifyPackFile(file, { locale: 'uk', packVersion: 1, checksum: packChecksum(namespaces) }).ok).toBe(false);
  });
});
