import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadApp } from './config';
import { runCheck } from './check';
import { initApp } from './init';

const dir = () => mkdtempSync(join(tmpdir(), 'ui18n-init-'));
const load = (d: string) => loadApp(join(d, 'universal-i18n.config.json'));

describe('universal-i18n init', () => {
  it('writes a config, a registry with ko + en and empty catalogs that pass check at once', () => {
    const d = dir();
    expect(initApp(d, {})).toEqual([
      'universal-i18n.config.json',
      'locales/registry.json',
      'locales/catalogs/ko/ui.json',
      'locales/catalogs/en/ui.json',
      'src/i18n/generated/keys.ts',
      'src/i18n/generated/resources.ts',
      'src/i18n/generated/supported-locales.json',
    ]);
    const app = load(d);
    expect(runCheck(app)).toEqual({ errors: [], notes: [] });
    expect(app.registry.locales.map((l) => [l.tag, l.status, l.reviewStatus, l.features.payment])).toEqual([
      ['ko', 'active', 'source', true],
      ['en', 'active', 'machine', false],
    ]);
    expect(app.registry.fallbacks).toEqual(['en']);
    expect(runCheck(app, { release: true }).errors).toEqual([]);
  });

  it('--all lists the other 37 catalogue languages as planned, never offered', () => {
    const d = dir();
    initApp(d, { all: true });
    const app = load(d);
    expect(app.registry.locales).toHaveLength(39);
    expect(app.registry.bundledLocales).toEqual(['ko', 'en']);
    expect(runCheck(app).errors).toEqual([]);
  });

  it('an English source app gets en as source and fallback; interpolation is configurable', () => {
    const d = dir();
    initApp(d, { source: 'en', interpolation: 'double' });
    const app = load(d);
    expect(app.registry.locales.map((l) => [l.tag, l.reviewStatus])).toEqual([['en', 'source']]);
    expect(app.config.interpolation).toBe('double');
    expect(runCheck(app).errors).toEqual([]);
  });

  it('a text added to the source makes check fail until English has it too', () => {
    const d = dir();
    initApp(d, {});
    writeFileSync(join(d, 'locales/catalogs/ko/ui.json'), '{ "hello": "안녕" }\n');
    expect(runCheck(load(d)).errors).toEqual(expect.arrayContaining(['en/ui: missing key hello']));
  });

  it('never overwrites an existing file', () => {
    const d = dir();
    writeFileSync(join(d, 'universal-i18n.config.json'), '{"mine":true}');
    expect(() => initApp(d, {})).toThrow(/already exists: universal-i18n.config.json/);
    expect(readFileSync(join(d, 'universal-i18n.config.json'), 'utf8')).toBe('{"mine":true}');
  });

  it('refuses a source language outside the catalogue', () => {
    expect(() => initApp(dir(), { source: 'xx' })).toThrow(/not in the 39-language list/);
  });
});

describe('universal-i18n CLI: init and audit', () => {
  it('init then check passes; audit --strict fails on hard-coded text and passes once it is gone', async () => {
    const { main } = await import('./cli');
    const d = dir();
    const quiet = { log: console.log, error: console.error };
    console.log = () => {};
    console.error = () => {};
    try {
      expect(main(['init'], d)).toBe(0);
      expect(main(['init'], d)).toBe(1);
      expect(main(['check'], d)).toBe(0);
      expect(main(['init', '--interpolation', 'triple'], dir())).toBe(2);
      writeFileSync(join(d, 'src/App.tsx'), 'export const App = () => <p>오늘의 미션</p>;\n');
      expect(main(['audit'], d)).toBe(0);
      expect(main(['audit', '--strict'], d)).toBe(1);
      writeFileSync(join(d, 'src/App.tsx'), 'export const App = () => <p>{t("mission")}</p>;\n');
      expect(main(['audit', '--strict'], d)).toBe(0);
    } finally {
      console.log = quiet.log;
      console.error = quiet.error;
    }
  });
});
