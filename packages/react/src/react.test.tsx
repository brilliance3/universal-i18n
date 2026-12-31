// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPackSource, createPackTools, createRegistry, memoryPackFiles, packChecksum, type LocaleRegistry, type ManifestEntry } from '@universal-i18n/core';
import { createI18n } from '@universal-i18n/i18next';
import { applyToDocument, buildLanguageOptions, filterLanguageOptions, I18nProvider, localStorageStore, readOnlyStore, subscribeStorageKey, useI18n } from './index';

const feat = (p = false) => ({ ui: true, payment: p, legal: p });
const registryRaw: LocaleRegistry = {
  keySource: 'en',
  translationSource: 'en',
  fallback: 'en',
  locales: [
    { tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: feat(true) },
    { tag: 'ko', tier: 'bundled', status: 'active', reviewStatus: 'reviewed', packVersion: 0, features: feat(true) },
    { tag: 'ar', tier: 'bundled', status: 'active', reviewStatus: 'draft', packVersion: 0, features: feat() },
    { tag: 'ja', tier: 'bundled', status: 'planned', reviewStatus: 'machine', packVersion: 0, features: feat() },
    { tag: 'uk', tier: 'remote', status: 'planned', reviewStatus: 'machine', packVersion: 0, features: feat() },
  ],
};
const registry = createRegistry(registryRaw);
const resources = { en: { common: { start: 'Start' } }, ko: { common: { start: '시작' } }, ar: { common: { start: 'ابدأ' } } };
const app = createI18n({ resources, keySource: 'en' });

function Probe() {
  const { t, locale, direction, languages, packStatus, setPreference } = useI18n();
  return (
    <div>
      <p data-testid="text">{t('start')}</p>
      <p data-testid="state">{`${locale}|${direction}|${packStatus}`}</p>
      <p data-testid="langs">{languages.map((l) => l.tag).join(',')}</p>
      <button onClick={() => setPreference({ mode: 'explicit', locale: 'ar' })}>ar</button>
      <button onClick={() => setPreference({ mode: 'system' })}>system</button>
    </div>
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('dir');
});

describe('<I18nProvider>', () => {
  it('follows the device languages in order and never lists planned languages', () => {
    render(<I18nProvider app={app} registry={registry} deviceLocales={['ja-JP', 'ko-KR']}><Probe /></I18nProvider>);
    expect(screen.getByTestId('text').textContent).toBe('시작');
    expect(screen.getByTestId('langs').textContent).toBe('en,ko,ar');
  });

  it('an explicit choice wins, is saved, and switches to RTL on the document', () => {
    const store = localStorageStore('app.lang')!;
    render(<I18nProvider app={app} registry={registry} deviceLocales={['ko-KR']} store={store} onApply={applyToDocument}><Probe /></I18nProvider>);
    act(() => screen.getByText('ar').click());
    expect(screen.getByTestId('state').textContent).toBe('ar|rtl|ready');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(JSON.parse(localStorage.getItem('app.lang')!)).toEqual({ version: 1, language: { mode: 'explicit', locale: 'ar' } });
  });

  it('reads and writes the plain format apps already use (a bare tag)', () => {
    localStorage.setItem('app.lang', 'ko');
    const store = localStorageStore('app.lang', { format: 'plain' })!;
    render(<I18nProvider app={app} registry={registry} deviceLocales={['en-US']} store={store}><Probe /></I18nProvider>);
    expect(screen.getByTestId('text').textContent).toBe('시작');
    act(() => screen.getByText('system').click());
    expect(localStorage.getItem('app.lang')).toBeNull();
    expect(screen.getByTestId('text').textContent).toBe('Start');
  });

  it("follows a portal-owned key without writing it (e.g. a portal header)", () => {
    localStorage.setItem('portal_lang', 'ko');
    const store = readOnlyStore('portal_lang')!;
    const subscribe = (cb: () => void) => subscribeStorageKey('portal_lang', cb, 'portal-lang');
    render(<I18nProvider app={app} registry={registry} deviceLocales={['en-US']} store={store} subscribeStore={subscribe}><Probe /></I18nProvider>);
    expect(screen.getByTestId('text').textContent).toBe('시작');
    act(() => {
      localStorage.setItem('portal_lang', 'en');
      window.dispatchEvent(new Event('portal-lang'));
    });
    expect(screen.getByTestId('text').textContent).toBe('Start');
    act(() => screen.getByText('ar').click());
    expect(localStorage.getItem('portal_lang')).toBe('en');
  });

  it('a downloadable language shows the fallback while loading, then the verified pack', async () => {
    const tools = createPackTools<typeof resources.en>({ source: resources.en });
    const namespaces = tools.buildPackNamespaces('uk', () => 'Почати');
    const entry: ManifestEntry = { locale: 'uk', packVersion: 1, checksum: packChecksum(namespaces), nativeName: 'Українська', englishName: 'Ukrainian', direction: 'ltr', reviewStatus: 'machine', features: feat(), url: '/p/uk/1' };
    const fakeFetch = (async (url: string) => ({ ok: true, status: 200, json: async () => (url.endsWith('/manifest') ? { generatedAt: 'x', locales: [entry] } : { format: 1, locale: 'uk', packVersion: 1, namespaces }) })) as unknown as typeof fetch;
    const packSource = createPackSource({ files: memoryPackFiles(), baseUrl: 'https://api.test', verify: tools.verifyPackFile, fetch: fakeFetch });
    render(<I18nProvider app={app} registry={registry} deviceLocales={['uk-UA']} packSource={packSource}><Probe /></I18nProvider>);
    expect(screen.getByTestId('state').textContent).toBe('en|ltr|ready');
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(screen.getByTestId('text').textContent).toBe('Почати');
    expect(screen.getByTestId('langs').textContent).toBe('en,ko,ar,uk');
  });
});

describe('stores', () => {
  it('plain format can write the codes another reader expects (portal: zh, not zh-Hans)', () => {
    const store = localStorageStore('portal_lang', { format: 'plain', encode: (tag) => (tag === 'zh-Hans' ? 'zh' : tag) })!;
    store.save!({ mode: 'explicit', locale: 'zh-Hans' });
    expect(localStorage.getItem('portal_lang')).toBe('zh');
    expect(store.load()).toEqual({ mode: 'explicit', locale: 'zh-Hans' });
  });
});

describe('language picker model', () => {
  const model = buildLanguageOptions({
    languages: [
      { tag: 'pt-BR', nativeName: 'Português (Brasil)', englishName: 'Portuguese (Brazil)' },
      { tag: 'ko', nativeName: '한국어', englishName: 'Korean' },
      { tag: 'ar', nativeName: 'العربية', englishName: 'Arabic' },
    ],
    preference: { mode: 'explicit', locale: 'ko' },
    deviceLocale: 'ar',
    locale: 'ko',
    useDeviceLabel: '기기 언어 사용',
    deviceCurrentLabel: (l) => `현재 기기: ${l}`,
  });
  it('lists native names sorted by English name, device row first, the choice selected', () => {
    expect(filterLanguageOptions(model, '').map((o) => o.title)).toEqual(['기기 언어 사용', 'العربية', '한국어', 'Português (Brasil)']);
    expect(model.system.subtitle).toBe('현재 기기: العربية');
    expect(model.languages.find((o) => o.tag === 'ko')!.selected).toBe(true);
  });
  it('searches without accents by native name, English name or tag', () => {
    expect(filterLanguageOptions(model, 'portugues').map((o) => o.tag)).toEqual(['pt-BR']);
    expect(filterLanguageOptions(model, 'arab').map((o) => o.tag)).toEqual(['ar']);
    expect(filterLanguageOptions(model, 'zz')).toEqual([]);
  });
});

describe('browserRegion', () => {
  it('the region of the first browser language that has one', async () => {
    const { browserRegion } = await import('./browser');
    const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { value: { languages: ['ko', 'en-GB', 'en-US'] }, configurable: true });
    expect(browserRegion()).toBe('GB');
    Object.defineProperty(globalThis, 'navigator', { value: { languages: ['ko'] }, configurable: true });
    expect(browserRegion()).toBeNull();
    if (nav) Object.defineProperty(globalThis, 'navigator', nav);
  });
});
