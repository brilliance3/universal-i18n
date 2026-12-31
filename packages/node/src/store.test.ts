import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANGUAGES } from '@universal-i18n/core';
import { main } from './cli';
import { STORE_LOCALES } from './store';

const f = { ui: true, payment: false, legal: false };
function app(tags = ['ko', 'en', 'fa']) {
  const root = mkdtempSync(join(tmpdir(), 'ui18n-store-'));
  const w = (rel: string, v: unknown) => {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), typeof v === 'string' ? v : JSON.stringify(v));
  };
  w('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', storeListing: { dir: 'store/listing' } });
  w('locales/registry.json', { keySource: 'ko', translationSource: 'ko', fallbacks: tags.includes('en') ? ['ko', 'en'] : ['ko'], locales: tags.map((tag) => ({ tag, tier: 'bundled', status: 'active', reviewStatus: tag === 'ko' ? 'source' : 'machine', packVersion: 0, features: f })) });
  for (const t of tags) w(`locales/catalogs/${t}/ui.json`, { start: t });
  const ko = { appStore: { name: '미로 탈출', subtitle: '매일 새로운 미로', keywords: '미로,퍼즐,게임', description: '매일 새로운 미로를 풀어 보세요.' }, googlePlay: { title: '미로 탈출', shortDescription: '매일 새로운 미로', fullDescription: '매일 새로운 미로를 풀어 보세요.', releaseNotes: '버그 수정' } };
  w('store/listing/ko.json', ko);
  return { root, w, ko };
}
function run(argv: string[], cwd: string) {
  const out: string[] = [];
  const err: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((...a) => void out.push(a.join(' ')));
  vi.spyOn(console, 'error').mockImplementation((...a) => void err.push(a.join(' ')));
  const code = main(argv, cwd);
  vi.restoreAllMocks();
  return { code, stdout: out.join('\n'), stderr: err.join('\n') };
}
afterEach(() => vi.restoreAllMocks());

describe('store listings', () => {
  it('every one of the 39 languages has a Google Play code; App Store gaps are explicit nulls', () => {
    expect(Object.keys(STORE_LOCALES).sort()).toEqual(LANGUAGES.map((l) => l.tag).sort());
    expect(Object.entries(STORE_LOCALES).filter(([, v]) => !v.appStore).map(([k]) => k)).toEqual(['fa', 'fil', 'sw', 'af']);
    expect([STORE_LOCALES.bn!.appStore, STORE_LOCALES.ta!.appStore, STORE_LOCALES.te!.appStore, STORE_LOCALES.ur!.appStore]).toEqual(['bn-BD', 'ta-IN', 'te-IN', 'ur-PK']);
    expect(Object.values(STORE_LOCALES).every((v) => v.googlePlay)).toBe(true);
  });

  it('a missing listing fails only the release check; limits and required fields always', () => {
    const { root, w } = app(['ko', 'en']);
    expect(run(['check'], root).code).toBe(0);
    const rel = run(['check', '--release'], root);
    expect(rel.code).toBe(1);
    expect(rel.stderr).toContain('store/listing/en.json missing (store listing of a shipped language)');
    w('store/listing/en.json', { appStore: { name: 'Maze Escape: the daily puzzle adventure', keywords: 'maze', description: 'x' }, googlePlay: { title: 'Maze Escape', fullDescription: 'x' } });
    const r = run(['check'], root);
    expect(r.code).toBe(1);
    expect(r.stderr.split('\n').filter((l) => l.startsWith('store/'))).toEqual([
      'store/listing/en.json: appStore.name is 39 characters, the store allows 30',
      'store/listing/en.json: googlePlay.shortDescription missing',
    ]);
    expect(r.stdout).toContain('en: store listing with machine app text: have a person read it before submitting');
  });

  it('counts characters, not bytes: 30 Korean syllables fit a 30-character name', () => {
    const { root, w, ko } = app(['ko']);
    w('store/listing/ko.json', { ...ko, appStore: { ...ko.appStore, name: '가'.repeat(30) } });
    expect(run(['check', '--release'], root).code).toBe(0);
    w('store/listing/ko.json', { ...ko, appStore: { ...ko.appStore, name: '가'.repeat(31) } });
    expect(run(['check'], root).stderr).toContain('appStore.name is 31 characters, the store allows 30');
  });

  it('a language with no App Store page, an unregistered listing and broken JSON are errors; config overrides a code', () => {
    const { root, w, ko } = app();
    w('store/listing/fa.json', ko);
    w('store/listing/xx.json', ko);
    const r = run(['check'], root);
    expect(r.stderr).toContain('store/listing/fa.json: no App Store locale known for fa (set storeListing.appStoreLocales.fa to its code, or to null to leave fa off that store)');
    expect(r.stderr).toContain('store/listing/xx.json: xx is not in the registry');
    w('store/listing/en.json', '{ nope');
    expect(run(['check'], root).stderr).toContain('store/listing/en.json: not JSON');
    w('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', storeListing: { dir: 'store/listing', platforms: ['googlePlay'] } });
    w('store/listing/en.json', ko);
    w('store/listing/xx.json', '');
    rmSync(join(root, 'store/listing/xx.json'));
    expect(run(['check', '--release'], root).code).toBe(0);
  });

  it('null leaves one language off one store; two languages on one code and an unknown platform are errors', () => {
    const { root, w, ko } = app();
    w('store/listing/en.json', ko);
    w('store/listing/fa.json', { googlePlay: ko.googlePlay });
    w('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', storeListing: { dir: 'store/listing', appStoreLocales: { fa: null } } });
    expect(run(['check', '--release'], root).code).toBe(0);
    const out = run(['store', 'export', '--out', 'm'], root);
    expect(out.code).toBe(0);
    expect(existsSync(join(root, 'm/android/fa/title.txt'))).toBe(true);
    expect(out.stdout).not.toMatch(/wrote m\/fa\//);
    w('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', storeListing: { dir: 'store/listing', appStoreLocales: { fa: null, en: 'ko' } } });
    const dup = run(['store', 'export', '--out', 'm2'], root);
    expect(dup.code).toBe(1);
    expect(dup.stderr).toContain('storeListing: ko and en both use the App Store locale ko');
    w('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', storeListing: { dir: 'store/listing', platforms: ['steam'] } });
    expect(run(['check'], root).stderr).toContain('storeListing.platforms: steam is not appStore or googlePlay');
  });

  it('export writes the fastlane layout for shipped languages, and nothing when a listing is wrong', () => {
    const { root, w, ko } = app(['ko', 'en']);
    const no = run(['store', 'export', '--out', 'fastlane/metadata'], root);
    expect(no.code).toBe(1);
    expect(no.stderr).toContain('nothing written');
    expect(existsSync(join(root, 'fastlane'))).toBe(false);
    w('store/listing/en.json', { appStore: { name: 'Maze Escape', keywords: 'maze,puzzle', description: 'Solve a new maze every day.' }, googlePlay: { title: 'Maze Escape', shortDescription: 'A new maze every day', fullDescription: 'Solve a new maze every day.' } });
    const r = run(['store', 'export', '--out', 'fastlane/metadata'], root);
    expect(r.code).toBe(0);
    const m = join(root, 'fastlane/metadata');
    expect(readFileSync(join(m, 'ko/name.txt'), 'utf8')).toBe(`${ko.appStore.name}\n`);
    expect(readFileSync(join(m, 'android/ko-KR/title.txt'), 'utf8')).toBe(`${ko.googlePlay.title}\n`);
    expect(readFileSync(join(m, 'android/ko-KR/changelogs/default.txt'), 'utf8')).toBe('버그 수정\n');
    expect(readFileSync(join(m, 'en-US/keywords.txt'), 'utf8')).toBe('maze,puzzle\n');
    expect(existsSync(join(m, 'en-US/subtitle.txt'))).toBe(false);
    expect(r.stdout.split('\n')).toHaveLength(14);
  });

  it('brief lists the languages to write with codes, the source listing and the limits', () => {
    const { root } = app();
    const b = JSON.parse(run(['store', 'brief', '--json'], root).stdout);
    expect(b.languages).toEqual([
      { tag: 'en', appStore: 'en-US', googlePlay: 'en-US', missing: true, errors: ['store/listing/en.json missing (store listing of a shipped language)'] },
      { tag: 'fa', appStore: null, googlePlay: 'fa', missing: true, errors: ['store/listing/fa.json missing (store listing of a shipped language)'] },
    ]);
    expect(b.sourceListing.appStore.name).toBe('미로 탈출');
    expect(b.limits.googlePlay.find((x: { field: string }) => x.field === 'shortDescription').max).toBe(80);
    expect(run(['store', 'brief'], root).stdout).toContain('- fa (App Store none, Google Play fa): missing');
    expect(run(['store'], root).code).toBe(2);
    expect(run(['store', 'export'], root).code).toBe(2);
  });

  it('without storeListing nothing changes, and store says how to start', () => {
    const { root, w } = app(['ko']);
    w('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs' });
    expect(run(['check', '--release'], root).code).toBe(0);
    expect(run(['store', 'brief'], root).stderr).toContain('"storeListing"');
  });
});
