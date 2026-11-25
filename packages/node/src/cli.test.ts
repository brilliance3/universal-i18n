import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadApp } from './config';
import { generatedFiles, runCheck } from './check';

const feat = { ui: true, payment: false, legal: false };
function sampleApp(opts: { ja?: Record<string, unknown>; jaStatus?: 'active' | 'planned'; interpolation?: 'single' | 'double' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ui18n-'));
  const write = (rel: string, data: unknown) => {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  };
  write('universal-i18n.config.json', {
    registry: 'locales/registry.json',
    catalogs: 'locales/catalogs',
    critical: ['legal'],
    interpolation: opts.interpolation,
    generated: { keys: 'src/generated/keys.ts', resources: 'src/generated/resources.ts', supportedLocales: 'generated/supported-locales.json', androidLocaleConfig: 'android/locales_config.xml' },
  });
  write('locales/registry.json', {
    keySource: 'ko',
    translationSource: 'ko',
    fallbacks: ['ko', 'en'],
    locales: [
      { tag: 'ko', tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: { ...feat, payment: true, legal: true } },
      { tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'reviewed', packVersion: 0, features: { ...feat, payment: true, legal: true } },
      { tag: 'ar', tier: 'bundled', status: 'active', reviewStatus: 'draft', packVersion: 0, features: feat },
      { tag: 'ja', tier: 'bundled', status: opts.jaStatus ?? 'planned', reviewStatus: 'draft', packVersion: 0, features: feat },
    ],
  });
  const brace = opts.interpolation === 'double' ? (n: string) => `{{${n}}}` : (n: string) => `{${n}}`;
  write('locales/catalogs/ko/game.json', { start: '시작', score: `점수 ${brace('n')}` });
  write('locales/catalogs/ko/legal.json', { terms: '약관' });
  write('locales/catalogs/en/game.json', { start: 'Start', score: `Score ${brace('n')}` });
  write('locales/catalogs/en/legal.json', { terms: 'Terms' });
  write('locales/catalogs/ar/game.json', { start: 'ابدأ', score: `النقاط ${brace('n')}` });
  write('locales/catalogs/ar/legal.json', { terms: 'الشروط' });
  if (opts.ja) write('locales/catalogs/ja/game.json', opts.ja);
  const app = loadApp(join(root, 'universal-i18n.config.json'));
  for (const f of generatedFiles(app)) write(f.path, f.content);
  return { root, app: loadApp(join(root, 'universal-i18n.config.json')), write };
}

describe('universal-i18n check / generate', () => {
  it('passes a complete app and generates key types, resources and native lists', () => {
    const { app, root } = sampleApp();
    expect(runCheck(app)).toEqual({ errors: [], notes: [] });
    expect(readFileSync(join(root, 'src/generated/keys.ts'), 'utf8')).toContain(`export type GameKey =\n  | "score"\n  | "start";`);
    expect(readFileSync(join(root, 'src/generated/resources.ts'), 'utf8')).toContain(`import ko_game from '../../locales/catalogs/ko/game.json';`);
    expect(JSON.parse(readFileSync(join(root, 'generated/supported-locales.json'), 'utf8'))).toMatchObject({ locales: ['ko', 'en', 'ar'], rtl: ['ar'] });
    expect(readFileSync(join(root, 'android/locales_config.xml'), 'utf8')).toContain('<locale android:name="ar"/>');
  });

  it('a planned language may hold a partial catalog: reported with coverage, never shipped', () => {
    const { app } = sampleApp({ ja: { start: 'スタート' } });
    const r = runCheck(app);
    expect(r.errors).toEqual([]);
    expect(r.notes).toEqual(['ja (planned): 33% translated — not offered until it is complete and active']);
    expect(app.registry.bundledLocales).not.toContain('ja');
  });

  it('marking that partial language active fails the check (a missing key is never silently ignored)', () => {
    const { app, write, root } = sampleApp({ ja: { start: 'スタート' }, jaStatus: 'active' });
    for (const f of generatedFiles(app)) write(f.path, f.content);
    const r = runCheck(loadApp(join(root, 'universal-i18n.config.json')));
    expect(r.errors).toEqual(expect.arrayContaining(['ja/game: missing key score', 'ja/legal.json missing']));
  });

  it('broken placeholders fail even in a planned language', () => {
    const { app } = sampleApp({ ja: { start: 'スタート', score: 'スコア {points}' } });
    expect(runCheck(app).errors).toEqual(['ja/game: placeholders score [points] ≠ [n]']);
  });

  it('hand-edited generated files fail the check', () => {
    const { app, write } = sampleApp();
    write('src/generated/keys.ts', '// edited\n');
    expect(runCheck(app).errors).toEqual(['src/generated/keys.ts is out of date: run universal-i18n generate']);
  });

  it("supports i18next's {{x}} apps", () => {
    const { app } = sampleApp({ interpolation: 'double' });
    expect(runCheck(app).errors).toEqual([]);
  });
});
