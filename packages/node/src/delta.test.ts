import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import { main } from './cli';

const ROOT = join(__dirname, '..', '..', '..');
const validate = new Ajv2020({ allErrors: true, strict: true, validateFormats: false }).compile(JSON.parse(readFileSync(join(ROOT, 'schemas/delta.schema.json'), 'utf8')));
const feat = { ui: true, payment: false, legal: false };
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).toString().trim();

/** A git repo with the app in app/: en source, ko and ar active, ja planned, fr disabled; legal critical. Committed once (tag v1). */
function repo(config: Record<string, unknown> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ui18n-delta-'));
  const appDir = join(root, 'app');
  const write = (rel: string, data: unknown) => {
    mkdirSync(join(appDir, rel, '..'), { recursive: true });
    writeFileSync(join(appDir, rel), JSON.stringify(data, null, 2));
  };
  write('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', critical: ['legal'], ...config });
  write('locales/registry.json', {
    keySource: 'en',
    translationSource: 'en',
    fallbacks: ['en'],
    locales: [
      { tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: feat },
      { tag: 'ko', tier: 'bundled', status: 'active', reviewStatus: 'reviewed', packVersion: 0, features: feat },
      { tag: 'ar', tier: 'bundled', status: 'active', reviewStatus: 'machine', packVersion: 0, features: feat },
      { tag: 'ja', tier: 'bundled', status: 'planned', reviewStatus: 'machine', packVersion: 0, features: feat },
      { tag: 'fr', tier: 'bundled', status: 'disabled', reviewStatus: 'machine', packVersion: 0, features: feat },
    ],
  });
  const cat = (tag: string, ns: string, v: unknown) => write(`locales/catalogs/${tag}/${ns}.json`, v);
  cat('en', 'game', { start: 'Start', score: 'Score {n}', items_one: '{count} item', items_other: '{count} items' });
  cat('en', 'legal', { terms: 'Terms' });
  cat('ko', 'game', { start: '시작', score: '점수 {n}', items_other: '아이템 {count}개' });
  cat('ko', 'legal', { terms: '약관' });
  cat('ar', 'game', { start: 'ابدأ', score: 'النقاط {n}', items_zero: 'a', items_one: 'b', items_two: 'c', items_few: 'd', items_many: 'e', items_other: 'f' });
  cat('ar', 'legal', { terms: 'الشروط' });
  cat('ja', 'game', { start: 'スタート' });
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'v1');
  git(root, 'tag', 'v1');
  return { root, appDir, cat };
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
const delta = (cwd: string, ...extra: string[]) => {
  const r = run(['delta', '--since', 'v1', '--json', ...extra], cwd);
  expect(r.code, r.stderr).toBe(0);
  const j = JSON.parse(r.stdout);
  expect(validate(j), JSON.stringify(validate.errors)).toBe(true);
  return j;
};
const tasks = (j: { languages: Array<{ tag: string; tasks: Array<{ ns: string; key: string; change: string; action: string }> }> }, tag: string) =>
  j.languages.find((l) => l.tag === tag)!.tasks.map((t) => `${t.ns}:${t.key} ${t.change} ${t.action}`);

afterEach(() => vi.restoreAllMocks());

describe('delta --since', () => {
  it('nothing changed: no tasks, exit 0', () => {
    const { appDir } = repo();
    const j = delta(appDir);
    expect(j.source).toEqual({ added: [], changed: [], removed: [] });
    expect(j.languages.map((l: { tag: string }) => l.tag)).toEqual(['ko', 'ar', 'ja']); // the source and disabled languages are left out
    expect(run(['delta', '--since', 'v1'], appDir).stdout).toContain('no source text to translate');
  });

  it('added, changed and removed source keys; only changed text goes to translation', () => {
    const { appDir, cat } = repo();
    cat('en', 'game', { start: 'Start game', score: 'Score {n}', items_one: '{count} item', items_other: '{count} things', bonus: 'Bonus {pts}' });
    cat('en', 'legal', {});
    const j = delta(appDir);
    expect(j.source).toEqual({ added: ['game:bonus'], changed: ['game:items', 'game:start'], removed: ['legal:terms'] });
    expect(tasks(j, 'ar')).toEqual(['game:bonus added translate', 'game:items changed translate', 'game:start changed translate']);
    const bonus = j.languages.find((l: { tag: string }) => l.tag === 'ar').tasks[0];
    expect(bonus).toMatchObject({ source: { bonus: 'Bonus {pts}' }, sourceBefore: null, current: null, placeholders: ['pts'], critical: false });
    // Only the changed keys' source characters: "Bonus {pts}" + "{count} item" + "{count} things" + "Start game".
    const ar = j.languages.find((l: { tag: string }) => l.tag === 'ar');
    expect(ar.translateChars).toBe(11 + 12 + 14 + 10);
    expect(ar.fullChars).toBe(10 + 9 + 12 + 14 + 11);
    expect(run(['delta', '--since', 'v1', 'ar'], appDir).stdout).toContain('ar (active, machine): 3 to translate, 0 to review — 47 of 56 source characters');
  });

  it('a translation changed in the same change goes to review; one that did not goes to translation', () => {
    const { appDir, cat } = repo();
    cat('en', 'game', { start: 'Start game', score: 'Your score {n}', items_one: '{count} item', items_other: '{count} items' });
    cat('ko', 'game', { start: '게임 시작', score: '점수 {n}', items_other: '아이템 {count}개' });
    const j = delta(appDir);
    expect(tasks(j, 'ko')).toEqual(['game:score changed translate', 'game:start changed review']);
    expect(j.languages.find((l: { tag: string }) => l.tag === 'ko').translateChars).toBe(14);
  });

  it('a language missing a plural form its language needs must translate it, even if it changed', () => {
    const { appDir, cat } = repo();
    cat('en', 'game', { start: 'Start', score: 'Score {n}', items_one: '{count} piece', items_other: '{count} pieces' });
    cat('ar', 'game', { start: 'ابدأ', score: 'النقاط {n}', items_one: 'b2', items_other: 'f2' });
    expect(tasks(delta(appDir), 'ar')).toEqual(['game:items changed translate']);
  });

  it('critical namespaces are flagged; a new namespace counts as added keys', () => {
    const { appDir, cat } = repo();
    cat('en', 'legal', { terms: 'Terms of use' });
    cat('en', 'shop', { buy: 'Buy' });
    const j = delta(appDir);
    expect(j.source.added).toEqual(['shop:buy']);
    const ko = j.languages.find((l: { tag: string }) => l.tag === 'ko').tasks;
    expect(ko.find((t: { key: string }) => t.key === 'terms')).toMatchObject({ critical: true, action: 'translate' });
  });

  it('uncommitted changes count (working tree) and committed ones too (ref to HEAD)', () => {
    const { root, appDir, cat } = repo();
    cat('en', 'game', { start: 'Go', score: 'Score {n}', items_one: '{count} item', items_other: '{count} items' });
    git(root, 'commit', '-qam', 'v2');
    expect(delta(appDir).source.changed).toEqual(['game:start']);
    expect(delta(appDir, '--since', 'HEAD').source.changed).toEqual([]);
  });

  it('flat layout, nested and sentence keys', () => {
    const { root, appDir } = repo();
    const w = (rel: string, v: unknown) => {
      mkdirSync(join(appDir, rel, '..'), { recursive: true });
      writeFileSync(join(appDir, rel), JSON.stringify(v));
    };
    w('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'flat', catalogLayout: 'flat', sentenceKeys: true });
    w('flat/ui.en.json', { menu: { 'Play now': 'Play now' } });
    w('flat/ui.ko.json', { menu: { 'Play now': '지금 하기' } });
    w('flat/ui.ar.json', { menu: { 'Play now': 'العب' } });
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'flat');
    w('flat/ui.en.json', { menu: { 'Play now': 'Play now!' } });
    const j = delta(appDir, '--since', 'HEAD');
    expect(j.source.changed).toEqual(['ui:menu.Play now']);
    expect(tasks(j, 'ko')).toEqual(['ui:menu.Play now changed translate']);
  });

  it.each([
    [['delta'], 'required'],
    [['delta', '--since'], 'needs a git ref'],
    [['delta', '--since', '--json'], 'needs a git ref'],
    [['delta', '--since', 'v1', '--lang', 'ko'], 'unknown option --lang'],
    [['delta', '--since', 'v1', 'ko', 'ar'], 'one language at most'],
    [['delta', '--since', 'v1', 'en'], 'not a translated language'],
    [['delta', '--since', 'nope'], 'nope is not a commit'],
  ])('%j is refused with exit 2', (argv, message) => {
    const { appDir } = repo();
    const r = run(argv, appDir);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain(message);
  });

  it('outside a git checkout: exit 2', () => {
    const { appDir } = repo();
    const copy = mkdtempSync(join(tmpdir(), 'ui18n-nogit-'));
    execFileSync('cp', ['-r', `${appDir}/.`, copy]);
    expect(run(['delta', '--since', 'v1'], copy).code).toBe(2);
  });
});
