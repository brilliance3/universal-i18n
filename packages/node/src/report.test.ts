import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import { main } from './cli';
import { toolVersion } from './report';

const ROOT = join(__dirname, '..', '..', '..');
const schema = JSON.parse(readFileSync(join(ROOT, 'schemas/check-report.schema.json'), 'utf8'));
const validate = new Ajv2020({ allErrors: true, strict: true, validateFormats: false }).compile(schema);

const feat = { ui: true, payment: false, legal: false };
/** ko source, en and ar shipped, ja planned with a partial catalog; legal is critical. */
function app(over: { en?: Record<string, Record<string, string>> } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ui18n-report-'));
  const write = (rel: string, data: unknown) => {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), JSON.stringify(data, null, 2));
  };
  write('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', critical: ['legal'] });
  write('locales/registry.json', {
    keySource: 'ko',
    translationSource: 'ko',
    fallbacks: ['ko', 'en'],
    locales: [
      { tag: 'ko', tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: { ...feat, legal: true } },
      { tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'reviewed', packVersion: 0, features: { ...feat, legal: true } },
      { tag: 'ar', tier: 'bundled', status: 'active', reviewStatus: 'draft', packVersion: 0, features: feat },
      { tag: 'ja', tier: 'bundled', status: 'planned', reviewStatus: 'machine', packVersion: 0, features: feat },
    ],
  });
  const catalogs: Record<string, Record<string, Record<string, string>>> = {
    ko: { game: { start: '시작', score: '점수 {n}' }, legal: { terms: '약관', refund: '환불' } },
    en: over.en ?? { game: { start: 'Start', score: 'Score {n}' }, legal: { terms: 'Terms', refund: 'Refunds' } },
    ar: { game: { start: 'ابدأ', score: 'النقاط {n}' }, legal: { terms: 'الشروط', refund: 'الاسترداد' } },
    ja: { game: { start: 'スタート' } },
  };
  for (const [tag, nss] of Object.entries(catalogs)) for (const [ns, v] of Object.entries(nss)) write(`locales/catalogs/${tag}/${ns}.json`, v);
  return root;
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

describe('--version', () => {
  it('prints the package version and nothing else', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    expect(toolVersion()).toBe(pkg.version);
    const r = run(['--version'], tmpdir());
    expect(r).toEqual({ code: 0, stdout: pkg.version, stderr: '' });
  });
});

describe('check --json', () => {
  it('a passing app: one JSON document on stdout that matches the schema, exit 0', () => {
    const r = run(['check', '--json'], app());
    expect(r.code).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(validate(j), JSON.stringify(validate.errors)).toBe(true);
    expect(j).toMatchObject({ schemaVersion: '1.0', kind: 'universal-i18n.check', producer: { toolId: 'universal-i18n', version: toolVersion() }, mode: 'actual', release: false, status: 'pass', errors: [] });
    expect(j.notes).toEqual(['ja (planned): 25% translated — not offered until it is complete and active']);
  });

  it('separates registered, shipped and planned languages: a registered language is not a shipped one', () => {
    const j = JSON.parse(run(['check', '--json'], app()).stdout);
    expect(j.locales).toEqual({ registered: 4, shipped: ['ko', 'en', 'ar'], remoteActive: [], planned: ['ja'], disabled: [] });
    const ja = j.coverage.find((c: { tag: string }) => c.tag === 'ja');
    expect(ja).toEqual({ tag: 'ja', tier: 'bundled', status: 'planned', reviewStatus: 'machine', shipped: false, keys: 4, translated: 1, missing: 3, criticalMissing: 2, problems: 0 });
    expect(j.coverage.find((c: { tag: string }) => c.tag === 'ko')).toMatchObject({ shipped: true, keys: 4, translated: 4, missing: 0 });
  });

  it('a missing critical text in a shipped language fails with exit 1 and is counted', () => {
    const r = run(['check', '--json', '--release'], app({ en: { game: { start: 'Start', score: 'Score {n}' }, legal: { terms: 'Terms' } } }));
    expect(r.code).toBe(1);
    const j = JSON.parse(r.stdout);
    expect(validate(j), JSON.stringify(validate.errors)).toBe(true);
    expect(j).toMatchObject({ status: 'fail', release: true, errors: ['en/legal: missing key refund'] });
    expect(j.coverage.find((c: { tag: string }) => c.tag === 'en')).toMatchObject({ shipped: true, missing: 1, criticalMissing: 1 });
  });

  it('a changed placeholder is a problem in that language', () => {
    const j = JSON.parse(run(['check', '--json'], app({ en: { game: { start: 'Start', score: 'Score {count}' }, legal: { terms: 'Terms', refund: 'Refunds' } } })).stdout);
    expect(j.status).toBe('fail');
    expect(j.coverage.find((c: { tag: string }) => c.tag === 'en').problems).toBeGreaterThan(0);
  });

  it('records the commit it checked and a digest that does not depend on the time', () => {
    const root = app();
    const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'fixture');
    const a = JSON.parse(run(['check', '--json'], root).stdout);
    const b = JSON.parse(run(['check', '--json'], root).stdout);
    expect(a.targetCommit).toBe(git('rev-parse', 'HEAD'));
    expect(a.worktreeDirty).toBe(false);
    expect(a.contentDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(b.contentDigest).toBe(a.contentDigest);
    writeFileSync(join(root, 'locales/catalogs/en/game.json'), JSON.stringify({ start: 'Go', score: 'Score {n}' }));
    const c = JSON.parse(run(['check', '--json'], root).stdout);
    expect(c.worktreeDirty).toBe(true);
    expect(c.limitations.join(' ')).toContain('uncommitted changes');
  });

  it('outside a git checkout the commit is null, never invented', () => {
    const root = app();
    process.env.GIT_CEILING_DIRECTORIES = dirname(root);
    const j = JSON.parse(run(['check', '--json'], root).stdout);
    delete process.env.GIT_CEILING_DIRECTORIES;
    expect(j.targetCommit).toBeNull();
    expect(j.worktreeDirty).toBeNull();
    expect(j.limitations.join(' ')).toContain('not a git checkout');
  });

  it('screens and devices are reported as not-run, not as passed', () => {
    const j = JSON.parse(run(['check', '--json'], app()).stdout);
    expect(j.runtime).toEqual({ screens: 'not-run', devices: 'not-run' });
  });

  it('an unreadable config still answers in JSON, with exit 2', () => {
    const r = run(['check', '--json'], mkdtempSync(join(tmpdir(), 'ui18n-empty-')));
    expect(r.code).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(validate(j), JSON.stringify(validate.errors)).toBe(true);
    expect(j.status).toBe('error');
    expect(j.errors[0]).toMatch(/universal-i18n\.config\.json/);
  });

  it('without --json the human output is unchanged', () => {
    const r = run(['check'], app());
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('note: ja (planned): 25% translated');
    expect(r.stdout).toContain('i18n check passed: 3 shipped languages × 2 namespaces, registry 4 languages');
  });
});

const gitIn = (root: string, ...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const commitAll = (root: string) => {
  gitIn(root, 'init', '-q');
  gitIn(root, 'add', '.');
  gitIn(root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'fixture');
};
const writeJson = (root: string, rel: string, data: unknown) => {
  mkdirSync(join(root, rel, '..'), { recursive: true });
  writeFileSync(join(root, rel), JSON.stringify(data));
};

describe('check --json: review findings', () => {
  it('a missing plural key counts once, so coverage never goes negative (Arabic has 6 plural forms)', () => {
    const root = app();
    writeJson(root, 'locales/catalogs/ko/game.json', { start: '시작', score: '점수 {n}', item_other: '{count}개' });
    writeJson(root, 'locales/catalogs/en/game.json', { start: 'Start', score: 'Score {n}', item_one: '{count} item', item_other: '{count} items' });
    const r = run(['check', '--json'], root);
    const j = JSON.parse(r.stdout);
    expect(validate(j), JSON.stringify(validate.errors)).toBe(true);
    const ar = j.coverage.find((c: { tag: string }) => c.tag === 'ar');
    expect(ar).toMatchObject({ keys: 5, translated: 4, missing: 1 });
    expect(j.errors.filter((e: string) => e.startsWith('ar/game: missing plural item_')).length).toBe(6);
    expect(j.notes).toEqual(['ja (planned): 20% translated — not offered until it is complete and active']);
  });

  it('a namespace file that is not an object: same key count as other languages, one problem', () => {
    const root = app();
    writeFileSync(join(root, 'locales/catalogs/ar/game.json'), '["x"]');
    const j = JSON.parse(run(['check', '--json'], root).stdout);
    expect(j.coverage.find((c: { tag: string }) => c.tag === 'ar')).toMatchObject({ keys: 4, missing: 2, problems: 1 });
  });

  it('a catalog that is not JSON still gives one JSON document, as an error with exit 2', () => {
    const root = app();
    writeFileSync(join(root, 'locales/catalogs/ar/game.json'), '{not json');
    const r = run(['check', '--json'], root);
    expect(r.code).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(validate(j), JSON.stringify(validate.errors)).toBe(true);
    expect(j.status).toBe('error');
  });

  it('an enclosing repo that ignores the app is not the app\'s commit', () => {
    const repo = mkdtempSync(join(tmpdir(), 'ui18n-parent-'));
    writeFileSync(join(repo, '.gitignore'), 'app/\n');
    commitAll(repo);
    cpSync(app(), join(repo, 'app'), { recursive: true });
    const j = JSON.parse(run(['check', '--json'], join(repo, 'app')).stdout);
    expect(j.targetCommit).toBeNull();
    expect(j.worktreeDirty).toBeNull();
  });

  it('an edited registry or catalog outside the app folder makes the report dirty', () => {
    const repo = mkdtempSync(join(tmpdir(), 'ui18n-shared-'));
    cpSync(join(app(), 'locales'), join(repo, 'shared'), { recursive: true });
    writeJson(repo, 'app/universal-i18n.config.json', { registry: '../shared/registry.json', catalogs: '../shared/catalogs', critical: ['legal'] });
    commitAll(repo);
    expect(JSON.parse(run(['check', '--json'], join(repo, 'app')).stdout).worktreeDirty).toBe(false);
    writeJson(repo, 'shared/catalogs/en/game.json', { start: 'Go', score: 'Score {n}' });
    expect(JSON.parse(run(['check', '--json'], join(repo, 'app')).stdout).worktreeDirty).toBe(true);
  });

  it('GIT_DIR from the caller does not pick the commit', () => {
    const root = app();
    process.env.GIT_CEILING_DIRECTORIES = dirname(root);
    process.env.GIT_DIR = join(ROOT, '.git');
    const j = JSON.parse(run(['check', '--json'], root).stdout);
    delete process.env.GIT_DIR;
    delete process.env.GIT_CEILING_DIRECTORIES;
    expect(j.targetCommit).toBeNull();
  });

  it('an error report does not depend on where the app is checked out', () => {
    const digest = () => {
      const root = mkdtempSync(join(tmpdir(), 'ui18n-err-'));
      writeJson(root, 'universal-i18n.config.json', { registry: 'nope.json', catalogs: 'c' });
      const j = JSON.parse(run(['check', '--json'], root).stdout);
      expect(j.errors[0]).toContain('nope.json');
      expect(j.errors[0]).not.toContain(root);
      return j.contentDigest;
    };
    expect(digest()).toBe(digest());
  });

  it('an edited review lock outside the app folder makes the report dirty', () => {
    const repo = mkdtempSync(join(tmpdir(), 'ui18n-lock-'));
    cpSync(app(), join(repo, 'app'), { recursive: true });
    writeJson(repo, 'app/universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', critical: ['legal'], reviewLock: '../review/lock.json' });
    expect(run(['review', 'approve', 'en'], join(repo, 'app')).code).toBe(0);
    commitAll(repo);
    expect(JSON.parse(run(['check', '--json'], join(repo, 'app')).stdout).worktreeDirty).toBe(false);
    const lock = JSON.parse(readFileSync(join(repo, 'review/lock.json'), 'utf8'));
    lock.locales.en.game.start.by = 'someone';
    writeJson(repo, 'review/lock.json', lock);
    expect(JSON.parse(run(['check', '--json'], join(repo, 'app')).stdout).worktreeDirty).toBe(true);
  });

  it('an edited Info.plist outside the app folder makes the report dirty', () => {
    const repo = mkdtempSync(join(tmpdir(), 'ui18n-plist-'));
    cpSync(app(), join(repo, 'app'), { recursive: true });
    writeJson(repo, 'app/universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', critical: ['legal'], nativeStrings: { dir: 'native', iosInfoPlist: '../ios/App/Info.plist' } });
    for (const t of ['ko', 'en', 'ar']) writeJson(repo, `app/native/${t}.json`, { ios: {}, android: {} });
    mkdirSync(join(repo, 'ios/App'), { recursive: true });
    writeFileSync(join(repo, 'ios/App/Info.plist'), '<plist></plist>');
    commitAll(repo);
    expect(JSON.parse(run(['check', '--json'], join(repo, 'app')).stdout).worktreeDirty).toBe(false);
    writeFileSync(join(repo, 'ios/App/Info.plist'), '<plist><dict/></plist>');
    expect(JSON.parse(run(['check', '--json'], join(repo, 'app')).stdout).worktreeDirty).toBe(true);
  });

  it('an edited strings.xml outside the app folder makes the report dirty', () => {
    const repo = mkdtempSync(join(tmpdir(), 'ui18n-res-'));
    cpSync(app(), join(repo, 'app'), { recursive: true });
    writeJson(repo, 'app/universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', critical: ['legal'], nativeStrings: { dir: 'native', androidRes: '../android/res' } });
    for (const t of ['ko', 'en', 'ar']) writeJson(repo, `app/native/${t}.json`, { ios: {}, android: {} });
    mkdirSync(join(repo, 'android/res/values'), { recursive: true });
    writeFileSync(join(repo, 'android/res/values/strings.xml'), '<resources/>');
    commitAll(repo);
    expect(JSON.parse(run(['check', '--json'], join(repo, 'app')).stdout).worktreeDirty).toBe(false);
    writeFileSync(join(repo, 'android/res/values/strings.xml'), '<resources><string name="app_name">x</string></resources>');
    expect(JSON.parse(run(['check', '--json'], join(repo, 'app')).stdout).worktreeDirty).toBe(true);
  });
});
