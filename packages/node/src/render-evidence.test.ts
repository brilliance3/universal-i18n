import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import { main } from './cli';

const ROOT = join(__dirname, '..', '..', '..');
const validate = new Ajv2020({ allErrors: true, strict: true, validateFormats: false }).compile(JSON.parse(readFileSync(join(ROOT, 'schemas/check-report.schema.json'), 'utf8')));
/** Recorded output of a real `bds render web --locales ko,en,de,ar,en-XA --viewports 360x780 --json` (design-system 1.1.1, Chromium) of this app. */
const RECORDED = join(__dirname, '__fixtures__', 'bds-render.json');
const f = { ui: true, payment: false, legal: false };

function app() {
  const root = mkdtempSync(join(tmpdir(), 'ui18n-render-'));
  const w = (rel: string, v: unknown) => {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), typeof v === 'string' ? v : JSON.stringify(v));
  };
  w('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', critical: ['legal'] });
  w('locales/registry.json', { keySource: 'ko', translationSource: 'ko', fallbacks: ['ko', 'en'], locales: (['ko', 'en', 'de', 'ar'] as const).map((tag) => ({ tag, tier: 'bundled', status: 'active', reviewStatus: tag === 'ko' ? 'source' : 'reviewed', packVersion: 0, features: f })) });
  w('locales/catalogs/ko/ui.json', { buy: '구매', start: '시작하기', title: '오늘의 미로' });
  w('locales/catalogs/en/ui.json', { buy: 'Buy', start: 'Start', title: "Today's maze" });
  w('locales/catalogs/de/ui.json', { buy: 'Jetzt kaufen und sofort weiterspielen', start: 'Starten', title: 'Labyrinth des Tages' });
  w('locales/catalogs/ar/ui.json', { buy: 'شراء', start: 'ابدأ', title: 'متاهة اليوم' });
  w('render.json', readFileSync(RECORDED, 'utf8'));
  return { root, w };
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

describe('check --render: layout results of a real design-system render', () => {
  it('text clipped in German fails check, names the language and blocks only its release', () => {
    const { root } = app();
    expect(run(['check'], root).code).toBe(0);
    const r = run(['check', '--render', 'render.json'], root);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('de: render/text-clipped on / at 360x780 (#b): content 272×44 in a 116×44 box');
    expect(r.stdout).toContain('en-XA 1 screen(s), 0 layout finding(s)');
    const j = JSON.parse(run(['check', '--json', '--render', 'render.json'], root).stdout);
    expect(validate(j), JSON.stringify(validate.errors)).toBe(true);
    expect(j.status).toBe('fail');
    expect(j.runtime).toMatchObject({ screens: 'fail', devices: 'not-run', render: { tool: 'design-system', toolVersion: '1.1.1', status: 'fail', notRendered: [] } });
    expect(j.runtime.render.locales).toEqual([
      { locale: 'ar', registered: true, screens: 1, findings: 0 },
      { locale: 'de', registered: true, screens: 1, findings: 1 },
      { locale: 'en', registered: true, screens: 1, findings: 0 },
      { locale: 'en-XA', registered: false, screens: 1, findings: 0 },
      { locale: 'ko', registered: true, screens: 1, findings: 0 },
    ]);
    expect(j.locales.releaseReady).toEqual(['ko', 'en', 'ar']);
    expect(j.coverage.find((c: { tag: string }) => c.tag === 'de').releaseBlockers).toEqual(['release-check-failed']);
    expect(j.limitations[0]).toContain('design-system render');
  });

  it('a pass, a shipped language not rendered, and findings of a pseudo locale that never fail check', () => {
    const { root, w } = app();
    const rec = JSON.parse(readFileSync(RECORDED, 'utf8'));
    rec.screens = rec.screens.filter((s: { locale: string }) => s.locale !== 'ar');
    for (const s of rec.screens) if (s.locale === 'de') s.findings = [];
    rec.screens.find((s: { locale: string }) => s.locale === 'en-XA').findings = [{ rule: 'render/overflow-x', severity: 'high', selector: 'body', detail: 'wide' }, { rule: 'render/contrast', severity: 'high', selector: 'p', detail: 'not layout' }];
    w('render.json', rec);
    const j = JSON.parse(run(['check', '--json', '--render', 'render.json'], root).stdout);
    expect(validate(j), JSON.stringify(validate.errors)).toBe(true);
    expect(j.status).toBe('pass');
    expect(j.runtime.render.findings).toEqual([{ locale: 'en-XA', route: '/', viewport: '360x780', rule: 'render/overflow-x', severity: 'high', selector: 'body', detail: 'wide' }]);
    expect(j.runtime.render.notRendered).toEqual(['ar']);
    expect(j.limitations).toContain('shipped languages with no rendered screen: ar');
  });

  it.each([
    [['check', '--render'], 'needs the file'],
    [['check', '--render', 'nope.json'], 'cannot be read'],
    [['check', '--render', 'universal-i18n.config.json'], 'not a design-system render report'],
  ])('%j: exit 2', (argv, msg) => {
    const { root } = app();
    const r = run(argv, root);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain(msg);
    const j = run([...argv, '--json'], root);
    expect(j.code).toBe(2);
  });

  it('without --render the runtime stays not-run', () => {
    const j = JSON.parse(run(['check', '--json'], app().root).stdout);
    expect(j.runtime).toEqual({ screens: 'not-run', devices: 'not-run' });
  });
});

describe('pseudo', () => {
  it('writes accented, longer en-XA (and RTL ar-XB) catalogs outside the catalog folder', () => {
    const { root } = app();
    expect(run(['pseudo', '--out', 'pseudo', '--rtl'], root).code).toBe(0);
    expect(readdirSync(join(root, 'pseudo')).sort()).toEqual(['ar-XB', 'en-XA']);
    const xa = JSON.parse(readFileSync(join(root, 'pseudo/en-XA/ui.json'), 'utf8'));
    expect(xa.title).toMatch(/^⟦오늘의 미로 ~+⟧$/);
    expect(JSON.parse(readFileSync(join(root, 'pseudo/ar-XB/ui.json'), 'utf8')).buy.startsWith('\u202B')).toBe(true);
    expect(run(['pseudo'], root).code).toBe(2);
    expect(run(['pseudo', '--out', 'locales/catalogs/xx'], root).stderr).toContain('outside the catalog folder');
    expect(run(['pseudo', '--out', 'p', '--lang', 'x'], root).code).toBe(2);
  });
});
