import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from './cli';
import { auditSources } from './audit';
import { languageTag, scanApp, type ScanReport } from './scan';

const ROOT = join(__dirname, '../../..');
const validate = new Ajv2020({ allErrors: true, strict: true, validateFormats: false }).compile(JSON.parse(readFileSync(join(ROOT, 'schemas/scan-report.schema.json'), 'utf8')));

function app(files: Record<string, unknown>): string {
  const root = mkdtempSync(join(tmpdir(), 'ui18n-scan-'));
  for (const [rel, data] of Object.entries(files)) {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  }
  return root;
}
/** Every file with its content digest and modification time: the scan must leave all of it alone. */
function snapshot(root: string): string {
  const out: string[] = [];
  const go = (d: string) => {
    for (const f of readdirSync(d).sort()) {
      const p = join(d, f);
      const st = lstatSync(p);
      if (st.isSymbolicLink()) out.push(`${relative(root, p)} -> ${readlinkSync(p)}`);
      else if (st.isDirectory()) go(p);
      else out.push(`${relative(root, p)} ${st.mtimeMs} ${createHash('sha256').update(readFileSync(p)).digest('hex')}`);
    }
  };
  go(root);
  return out.join('\n');
}
function scan(root: string, opts: Partial<Parameters<typeof scanApp>[0]> = {}): ScanReport {
  const before = snapshot(root);
  const r = scanApp({ root, now: new Date('2027-01-01T00:00:00Z'), ...opts });
  expect(snapshot(root)).toBe(before);
  expect(validate(r), JSON.stringify(validate.errors)).toBe(true);
  return r;
}
const lang = (r: ScanReport, tag: string) => r.coverage.find((c) => c.tag === tag)!;

/** Diceblio's shape: one flat file per language, `{n}` placeholders, English imported statically. */
const dice = (de: Record<string, string>) =>
  app({
    'packages/i18n/src/locales/en.json': { 'common.back': 'Back', 'common.coins': '{n} coins', 'shop.title': 'Shop', 'shop.buy': 'Buy', 'shop.unused': 'Never shown' },
    'packages/i18n/src/locales/ko.json': { 'common.back': '뒤로', 'common.coins': '코인 {n}개', 'shop.title': '상점', 'shop.buy': '구매', 'shop.unused': '안 보임' },
    'packages/i18n/src/locales/de.json': de,
    'packages/i18n/src/index.ts': "import en from './locales/en.json';\nconst ko = () => import('./locales/ko.json');\nexport { en, ko };\n",
    'apps/game/src/Shop.tsx': "export const Shop = () => <div><h1>{t('shop.title')}</h1><button>{t('shop.buy')}</button><p>Sold out today</p><a>{t('common.back')}</a>{t('common.coins', { n: 2 })}</div>;\n",
  });

describe('scan: zero-config, read-only localization audit', () => {
  it('knows language tags and nothing else', () => {
    expect(['en', 'pt_BR', 'zh-Hans', 'id', 'fil', 'es-419'].map(languageTag)).toEqual(['en', 'pt-BR', 'zh-Hans', 'id', 'fil', 'es-419']);
    expect(['ui', 'common', 'legal', 'auth', 'xx', 'index'].map(languageTag)).toEqual([null, null, null, null, null, null]);
  });

  it('finds one file per language, picks the base with its evidence, and reports per language', () => {
    const root = dice({ 'common.back': 'Zurück', 'common.coins': '{m} Münzen', 'shop.title': 'Geschäftsbereich für Einkäufe', 'shop.unused': 'Nie' });
    const r = scan(root);
    expect(r.catalogs).toEqual([expect.objectContaining({ dir: 'packages/i18n/src/locales', layout: 'file-per-language', languages: ['de', 'en', 'ko'], keys: 5, confidence: 'high', analysed: true })]);
    expect(r.baseLanguage.tag).toBe('en');
    expect(r.baseLanguage.evidence).toContain('packages/i18n/src/index.ts: imports the en catalog statically');
    expect(r.baseLanguage.confidence).not.toBe('low');
    expect(r.interpolation).toEqual({ style: 'single', icu: 0, confidence: 'high' });
    expect(lang(r, 'de')).toMatchObject({ keys: 5, translated: 4, missing: 1, completion: 80, problems: 1, shipped: true, status: 'unknown' });
    expect(lang(r, 'ko')).toMatchObject({ completion: 100, missing: 0, problems: 0 });
    expect(r.errors).toEqual(expect.arrayContaining(['de: missing key shop.buy', 'de: placeholders common.coins [m] ≠ [n]']));
    expect(r.findings.filter((f) => f.locale === 'de').map((f) => [f.kind, f.key])).toEqual(expect.arrayContaining([['missing', 'shop.buy'], ['placeholder', 'common.coins'], ['long-text', 'shop.title']]));
    expect(r.findings.find((f) => f.kind === 'plural-candidate')).toMatchObject({ locale: 'en', key: 'common.coins', confidence: 'low' });
    expect(r.status).toBe('fail');
    // Sources: JSX text outside the catalog, and a key nothing mentions.
    expect(r.audit.findings.filter((f) => f.kind === 'hardcoded').map((f) => f.text)).toEqual(['Sold out today']);
    expect(r.audit.findings.filter((f) => f.kind === 'unused-key').map((f) => f.text)).toEqual(['shop.unused']);
    expect(r.rtl).toMatchObject({ languages: [], handlesDirection: null });
  });

  it('passes a complete catalog and says why when there is no registry', () => {
    const r = scan(dice({ 'common.back': 'Zurück', 'common.coins': '{n} Münzen', 'shop.title': 'Laden', 'shop.buy': 'Kaufen', 'shop.unused': 'Nie' }));
    expect(r.status).toBe('pass');
    expect(r.errors).toEqual([]);
    expect(r.limitations).toContain('no registry next to the catalogs: every detected language is treated as shipped; status and review are unknown');
    expect(r.limitations).toContain('read-only: no file of the app was written');
  });

  it('reads folders in parts (bundled + remote) with a registry: an unshipped language does not fail the scan', () => {
    const reg = { keySource: 'en', locales: [{ tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'source' }, { tag: 'de', tier: 'bundled', status: 'active', reviewStatus: 'machine' }, { tag: 'cs', tier: 'remote', status: 'planned', reviewStatus: 'machine' }] };
    const root = app({
      'packages/locales/registry.json': reg,
      'packages/locales/bundled/en/common.json': { close: 'Close', items_one: '{count} item', items_other: '{count} items' },
      'packages/locales/bundled/en/auth.json': { signIn: 'Sign in' },
      'packages/locales/bundled/de/common.json': { close: 'Schließen', items_one: '{count} Artikel', items_other: '{count} Artikel' },
      'packages/locales/bundled/de/auth.json': { signIn: 'Anmelden' },
      // Real Czech (í before ž/š) is not mojibake; the second value is UTF-8 read as Latin-1.
      'packages/locales/remote/cs/common.json': { close: 'Zavřít — blíží se', items_one: '{count} položka', items_few: '{count} položky', items_other: 'Ã¡ {count}' },
    });
    const r = scan(root);
    expect(r.catalogs[0]).toMatchObject({ dir: 'packages/locales', parts: ['bundled', 'remote'], layout: 'folders', namespaces: ['auth', 'common'], confidence: 'high' });
    expect(r.baseLanguage).toMatchObject({ tag: 'en', confidence: 'high' });
    expect(r.baseLanguage.evidence[0]).toBe('packages/locales/registry.json: keySource "en"');
    expect(r.plurals).toMatchObject({ style: 'suffix', keys: 1 });
    expect(lang(r, 'cs')).toMatchObject({ part: 'remote', status: 'planned', shipped: false, reviewStatus: 'machine', keys: 3, missing: 2, broken: 1 });
    expect(r.findings.filter((f) => f.kind === 'broken-text').map((f) => f.key)).toEqual(['items_other']);
    expect(lang(r, 'de')).toMatchObject({ part: 'bundled', shipped: true, completion: 100 });
    expect(r.status).toBe('pass');
    expect(r.limitations.join()).not.toMatch(/treated as shipped/);
  });

  it('checks i18next plural forms a language needs, and ICU plurals', () => {
    const root = app({
      'locales/en/ui.json': { apples_one: '{count} apple', apples_other: '{count} apples', files: '{n, plural, one {# file} other {# files}}' },
      'locales/ar/ui.json': { apples_one: 'تفاحة', apples_other: '{count} تفاحات', files: '{n} ملفات' },
      'locales/ru/ui.json': { apples_one: '{count} яблоко', apples_few: '{count} яблока', apples_many: '{count} яблок', apples_other: '{count} яблока', files: '{n, plural, one {# файл} other {# файла}}' },
    });
    const r = scan(root, { source: 'en' });
    expect(r.baseLanguage).toEqual({ tag: 'en', confidence: 'high', evidence: ['given with --source en'], alternatives: [] });
    expect(r.plurals.style).toBe('mixed');
    expect(r.errors).toEqual(expect.arrayContaining(['ar/ui: missing plural apples_zero', 'ar/ui: files has no plural forms although en has them']));
    expect(r.findings.find((f) => f.locale === 'ru' && f.kind === 'plural')).toMatchObject({ key: 'files', severity: 'warning', message: 'plural forms few, many of ru fall back to "other"' });
    expect(lang(r, 'ru')).toMatchObject({ missing: 0, problems: 0 });
    expect(r.rtl).toMatchObject({ languages: ['ar'], handlesDirection: false });
  });

  it('sees how the app handles right-to-left, and physical CSS directions', () => {
    const root = app({
      'src/i18n/en.json': { hi: 'Hello' },
      'src/i18n/he.json': { hi: 'שלום' },
      'src/App.tsx': "export const App = () => <main dir={direction} style={{ marginLeft: 4 }}>{t('hi')}</main>;\n",
    });
    const r = scan(root);
    expect(r.rtl).toMatchObject({ languages: ['he'], handlesDirection: true, evidence: ['src/App.tsx'], physicalCss: 1 });
    expect(r.audit.findings.filter((f) => f.kind === 'rtl-css').map((f) => f.text)).toEqual(['marginLeft']);
  });

  it('reads <ns>.<lang>.json and accepts one language only under a folder named like a catalog', () => {
    const flat = scan(app({ 'src/translations/app.ko.json': { 제목: '제목' }, 'src/translations/app.en.json': { 제목: 'Title' } }));
    expect(flat.catalogs[0]).toMatchObject({ layout: 'flat', languages: ['en', 'ko'], namespaces: ['app'] });
    expect(flat.baseLanguage.tag).toBe('ko');
    expect(flat.baseLanguage.evidence).toContain('most keys are ko sentences');
    const one = scan(app({ 'locales/catalogs/ko/ui.json': { hi: '안녕' }, 'locales/catalogs/en/ui.json': {} }));
    expect(one.catalogs[0]).toMatchObject({ dir: 'locales/catalogs', languages: ['en', 'ko'], confidence: 'high' });
    expect(lang(one, 'en')).toMatchObject({ completion: 0, missing: 1 });
    expect(scan(app({ 'locales/ko.json': { hi: '안녕' } })).catalogs[0]).toMatchObject({ languages: ['ko'], confidence: 'low' });
    expect(scan(app({ 'config/de.json': { port: '80' } })).catalogs).toEqual([]);
  });

  it('never calls a catalog complete when the base has no keys, and is unknown when there is nothing to compare', () => {
    const empty = scan(app({ 'i18n/en.json': {}, 'i18n/fr.json': { hi: 'Salut' } }), { source: 'en' });
    expect(lang(empty, 'fr').completion).toBeNull();
    expect(lang(empty, 'en')).toMatchObject({ keys: 0, completion: null });
    const none = scan(app({ 'src/index.ts': 'export const x = 1;\n' }));
    expect(none).toMatchObject({ status: 'unknown', catalogs: [], coverage: [], baseLanguage: { tag: null, confidence: 'low' } });
  });

  it('says so when the base language is a guess', () => {
    const r = scan(app({ 'lang/de.json': { a: 'Eins' }, 'lang/fr.json': { a: 'Un' } }));
    expect(r.baseLanguage.confidence).toBe('low');
    expect(r.baseLanguage.evidence).toEqual(['no signal: chosen because it is English or first in order; pass --source to decide']);
    expect(r.baseLanguage.alternatives).toEqual([]);
  });

  it('keeps text in data files apart from hard-coded UI text', () => {
    const root = app({
      'locales/ko/ui.json': { hi: '안녕' },
      'locales/en/ui.json': { hi: 'Hi' },
      'src/Home.tsx': "export const Home = () => <p>{t('hi')}{'반가워요'}</p>;\n",
      'src/content/lessons.ts': "export const lessons = ['덧셈 배우기', '뺄셈 배우기'];\n",
      'src/content/pack.ts': "const t = (id: string, title: string) => ({ id, title });\nexport const pack = [t('a', '곱셈')];\n",
    });
    const r = scan(root, { source: 'ko' });
    expect(r.audit.findings.filter((f) => f.kind === 'hardcoded').map((f) => [f.file, f.text])).toEqual([['src/Home.tsx', '반가워요']]);
    expect(r.audit.dataText).toEqual({ count: 3, files: [{ file: 'src/content/lessons.ts', count: 2 }, { file: 'src/content/pack.ts', count: 1 }], confidence: 'low' });
    expect(r.audit.blocking).toBe(1);
  });

  it('flags mojibake, the replacement character and lost characters, not real accents', () => {
    const r = scan(app({ 'i18n/en.json': { a: 'Cafe', b: 'Price', c: 'Next', d: 'Hello', e: 'Quote' }, 'i18n/fr.json': { a: 'CafÃ©', b: 'Prix \uFFFD', c: 'Suivant', d: '???', e: 'Voilà — « très » tête' } }));
    expect(r.findings.filter((f) => f.kind === 'broken-text').map((f) => [f.key, f.confidence])).toEqual([['a', 'medium'], ['b', 'high'], ['d', 'medium']]);
    expect(lang(r, 'fr').broken).toBe(3);
  });

  it('survives a broken link (Capacitor iOS) and does not follow linked folders', () => {
    const root = app({ 'src/i18n/en.json': { hi: 'Hi' }, 'src/i18n/de.json': { hi: 'Hallo' }, 'src/App.tsx': "export const A = () => <p>{t('hi')}</p>;\n" });
    mkdirSync(join(root, 'apps/game/ios/App/CapApp-SPM/symlinks'), { recursive: true });
    symlinkSync(join(root, 'nowhere'), join(root, 'apps/game/ios/App/CapApp-SPM/symlinks/capacitor-ios'));
    symlinkSync(root, join(root, 'src/loop'));
    expect(scan(root).status).toBe('pass');
    expect(auditSources({ root, audit: { dirs: ['.'] }, keySource: 'en' }).files).toBe(1);
  });
});

describe('scan command', () => {
  let out: string[];
  let err: string[];
  beforeEach(() => {
    out = [];
    err = [];
    vi.spyOn(console, 'log').mockImplementation((m) => void out.push(String(m)));
    vi.spyOn(console, 'error').mockImplementation((m) => void err.push(String(m)));
  });
  afterEach(() => vi.restoreAllMocks());

  it('exits 0 / 1 / 2 and prints one JSON report', () => {
    const good = dice({ 'common.back': 'Zurück', 'common.coins': '{n} Münzen', 'shop.title': 'Laden', 'shop.buy': 'Kaufen', 'shop.unused': 'Nie' });
    expect(main(['scan', '--json'], good)).toBe(0);
    expect(JSON.parse(out.join('\n'))).toMatchObject({ kind: 'universal-i18n.scan', status: 'pass', readOnly: true });
    out = [];
    expect(main(['scan'], dice({ 'common.back': 'Zurück' }))).toBe(1);
    expect(out.join('\n')).toMatch(/base language: en — confidence medium\n {2}evidence: packages\/i18n\/src\/index.ts: imports the en catalog statically/);
    expect(out.join('\n')).toMatch(/\| de \| — \| unknown, shipped \| 5 \| 20% \| 4 \|/);
    expect(main(['scan'], app({ 'src/a.ts': 'x' }))).toBe(2);
    expect(main(['scan', '--source', 'klingon'], good)).toBe(2);
    expect(main(['scan', '--dir', 'nope'], good)).toBe(2);
    expect(err.join('\n')).toMatch(/--dir nope does not exist/);
  });

  it('limits detection to --dir, and to the caller for one language', () => {
    const root = app({ 'a/en.json': { x: 'X' }, 'a/de.json': { x: 'Y' }, 'b/ko.json': { x: '엑스' } });
    expect(main(['scan', '--json', '--dir', 'b'], root)).toBe(0);
    expect(JSON.parse(out.join('\n')).catalogs.map((c: { dir: string }) => c.dir)).toEqual(['b']);
  });
});
