// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createPackSource, createPackTools, packChecksum } from '@universal-i18n/core';
import { expoLocalesMap, expoPackFiles, expoPreferenceStore, iosInfoPlist, readDeviceLocales, subscribeAppForeground, type FileSystemModule } from './index';

/** In-memory stand-in for expo-file-system's File/Directory API. */
function fakeFs() {
  const disk = new Map<string, string>();
  const pathOf = (parts: unknown[]) => parts.map((p) => (typeof p === 'string' ? p : (p as { path: string }).path)).join('/');
  class Directory {
    path: string;
    constructor(...parts: unknown[]) {
      this.path = pathOf(parts);
    }
    get exists() {
      return [...disk.keys()].some((k) => k.startsWith(`${this.path}/`)) || disk.has(`${this.path}/`);
    }
    create() {
      disk.set(`${this.path}/`, '');
    }
  }
  class File {
    path: string;
    constructor(...parts: unknown[]) {
      this.path = pathOf(parts);
    }
    get exists() {
      return disk.has(this.path);
    }
    textSync() {
      const v = disk.get(this.path);
      if (v === undefined) throw new Error('ENOENT');
      return v;
    }
    write(s: string) {
      disk.set(this.path, s);
    }
    delete() {
      disk.delete(this.path);
    }
    moveSync(dest: File) {
      disk.set(dest.path, disk.get(this.path)!);
      disk.delete(this.path);
    }
  }
  const fs = { File, Directory, Paths: { document: { path: 'doc' } } } as unknown as FileSystemModule;
  return { fs, disk };
}

describe('Expo adapter', () => {
  it('reads device languages in OS order and survives a failing module', () => {
    expect(readDeviceLocales({ getLocales: () => [{ languageTag: 'ko-KR' }, { languageTag: 'en-US' }] })).toEqual(['ko-KR', 'en-US']);
    expect(readDeviceLocales({ getLocales: () => { throw new Error('native'); } })).toEqual([]);
    expect(readDeviceLocales(null)).toEqual([]);
  });

  it('re-reads on foreground only', () => {
    let handler: (s: string) => void = () => undefined;
    const remove = vi.fn();
    const cb = vi.fn();
    const unsub = subscribeAppForeground(cb, { addEventListener: (_t, h) => ((handler = h), { remove }) });
    handler('background');
    handler('active');
    expect(cb).toHaveBeenCalledTimes(1);
    unsub();
    expect(remove).toHaveBeenCalled();
  });

  it('keeps the language choice in a document file; a corrupt file means follow the device', () => {
    const { fs, disk } = fakeFs();
    const store = expoPreferenceStore('app-language.json', { fs, os: 'ios' })!;
    expect(store.load()).toBeNull();
    store.save!({ mode: 'explicit', locale: 'ja' });
    expect(store.load()).toEqual({ mode: 'explicit', locale: 'ja' });
    disk.set('doc/app-language.json', '{broken');
    expect(store.load()).toBeNull();
  });

  it('uses browser storage on Expo web', () => {
    const store = expoPreferenceStore('app.lang', { os: 'web', format: 'plain' })!;
    store.save!({ mode: 'explicit', locale: 'zh-Hant-TW' });
    expect(localStorage.getItem('app.lang')).toBe('zh-Hant-TW');
  });

  it('pack files: atomic writes, and the cache works on them end to end', async () => {
    const { fs, disk } = fakeFs();
    const files = expoPackFiles('locale-packs', { fs, os: 'android' })!;
    const tools = createPackTools({ source: { common: { start: 'Start' } } });
    const namespaces = tools.buildPackNamespaces('uk', () => 'Почати');
    const entry = { locale: 'uk', packVersion: 1, checksum: packChecksum(namespaces), nativeName: 'Українська', englishName: 'Ukrainian', direction: 'ltr' as const, reviewStatus: 'machine' as const, features: { ui: true, payment: false, legal: false }, url: '/p/uk/1' };
    const fakeFetch = (async () => ({ ok: true, status: 200, json: async () => ({ format: 1, locale: 'uk', packVersion: 1, namespaces }) })) as unknown as typeof fetch;
    const src = createPackSource({ files, baseUrl: 'https://api.test', verify: tools.verifyPackFile, fetch: fakeFetch });
    await src.download(entry);
    expect([...disk.keys()].filter((k) => k.endsWith('.tmp'))).toEqual([]);
    expect(src.cached().map((p) => p.locale)).toEqual(['uk']);
    expect(expoPackFiles('x', { os: 'web' })).toBeNull();
  });

  it('native config lists exactly the shipped languages', () => {
    const supported = { locales: ['ko', 'en', 'ar'], rtl: ['ar'] };
    expect(expoLocalesMap(supported)).toEqual({ ko: './locales/ko.json', en: './locales/en.json', ar: './locales/ar.json' });
    expect(iosInfoPlist(supported).CFBundleLocalizations).toEqual(['ko', 'en', 'ar']);
  });
});

describe('readDeviceRegion', () => {
  it('reads regionCode, else the region of the first language tag; null when unknown', async () => {
    const { readDeviceRegion } = await import('./device');
    expect(readDeviceRegion({ getLocales: () => [{ languageTag: 'en-US', regionCode: 'KR' }] })).toBe('KR');
    expect(readDeviceRegion({ getLocales: () => [{ languageTag: 'pt-BR' }] })).toBe('BR');
    expect(readDeviceRegion({ getLocales: () => [{ languageTag: 'ja' }] })).toBeNull();
    expect(readDeviceRegion({ getLocales: () => { throw new Error('no native module'); } })).toBeNull();
    expect(readDeviceRegion(null)).toBeNull();
  });
});
