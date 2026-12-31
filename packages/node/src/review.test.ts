import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import { main } from './cli';

const ajv = new Ajv2020({ allErrors: true, strict: true });
const schema = (name: string) => ajv.compile(JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'schemas', name), 'utf8')));
const lockSchema = schema('review-lock.schema.json');
const briefSchema = schema('review-brief.schema.json');

const feat = { ui: true, payment: false, legal: false };
type Cat = Record<string, Record<string, string>>;
const KO: Cat = { game: { start: '시작', score: '점수 {n}', item_other: '{count}개' }, legal: { terms: '약관' } };
const EN: Cat = { game: { start: 'Start', score: 'Score {n}', item_one: '{count} item', item_other: '{count} items' }, legal: { terms: 'Terms' } };

/** ko source; en reviewed and ja draft, both shipped; legal is critical; review lock on. */
function app(opts: { lock?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ui18n-review-'));
  const write = (rel: string, data: unknown) => {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  };
  write('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs', critical: ['legal'], ...(opts.lock === false ? {} : { reviewLock: 'locales/review.lock.json' }) });
  write('locales/registry.json', {
    keySource: 'ko',
    translationSource: 'ko',
    fallbacks: ['ko', 'en'],
    locales: [
      { tag: 'ko', tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: { ...feat, legal: true } },
      { tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'reviewed', packVersion: 0, features: { ...feat, legal: true } },
      { tag: 'ja', tier: 'bundled', status: 'active', reviewStatus: 'draft', packVersion: 0, features: feat },
    ],
  });
  const cats: Record<string, Cat> = { ko: KO, en: EN, ja: { game: { start: 'スタート', score: 'スコア {n}', item_other: '{count}個' }, legal: { terms: '規約' } } };
  for (const [tag, c] of Object.entries(cats)) for (const [ns, v] of Object.entries(c)) write(`locales/catalogs/${tag}/${ns}.json`, v);
  return { root, write, lock: () => JSON.parse(readFileSync(join(root, 'locales/review.lock.json'), 'utf8')) };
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

describe('review lock (I18-03)', () => {
  it('a reviewed language with no approvals: notes without --release, errors with it', () => {
    const { root } = app();
    const plain = run(['check'], root);
    expect(plain.code).toBe(0);
    expect(plain.stdout).toContain('note: en: 4 key(s) need review (0 source changed, 0 edited after review, 4 never reviewed): universal-i18n review brief en');
    const rel = run(['check', '--release'], root);
    expect(rel.code).toBe(1);
    expect(rel.stderr).toContain('en/game: start never reviewed');
    expect(rel.stderr).toContain('en/legal: terms never reviewed');
  });

  it('approve records the current text; then check --release passes', () => {
    const { root, lock } = app();
    const a = run(['review', 'approve', 'en', '--by', 'reviewer-1'], root);
    expect(a.code).toBe(0);
    expect(a.stdout).toContain('approved 4 key(s) of en');
    const l = lock();
    expect(lockSchema(l), JSON.stringify(lockSchema.errors)).toBe(true);
    expect(l.schemaVersion).toBe(1);
    expect(l.keySource).toBe('ko');
    expect(l.locales.en.game.start).toMatchObject({ source: expect.stringMatching(/^sha256:[0-9a-f]{64}$/), text: expect.stringMatching(/^sha256:/), by: 'reviewer-1' });
    expect(l.locales.en.game.item).toBeDefined();
    expect(l.locales.en.game.item_one).toBeUndefined();
    expect(run(['check', '--release'], root).code).toBe(0);
  });

  it('a changed source text invalidates the review of that key only', () => {
    const { root, write } = app();
    run(['review', 'approve', 'en'], root);
    write('locales/catalogs/ko/game.json', { ...KO.game, start: '게임 시작' });
    const r = run(['check', '--release'], root);
    expect(r.code).toBe(1);
    expect(r.stderr.split('\n').filter((l) => l.includes('since review'))).toEqual(['en/game: start source changed since review']);
  });

  it('changing one plural form of the source invalidates the plural key', () => {
    const { root, write } = app();
    run(['review', 'approve', 'en'], root);
    write('locales/catalogs/ko/game.json', { ...KO.game, item_other: '{count}개의 아이템' });
    expect(run(['check', '--release'], root).stderr).toContain('en/game: item source changed since review');
  });

  it('an approved translation edited afterwards is caught, not silently kept as reviewed', () => {
    const { root, write } = app();
    run(['review', 'approve', 'en'], root);
    write('locales/catalogs/en/legal.json', { terms: 'Terms of Service' });
    const r = run(['check', '--release'], root);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('en/legal: terms edited after review');
  });

  it('approve refuses a changed placeholder and writes nothing', () => {
    const { root, write } = app();
    write('locales/catalogs/en/game.json', { ...EN.game, score: 'Score {points}' });
    const a = run(['review', 'approve', 'en'], root);
    expect(a.code).toBe(1);
    expect(a.stderr).toContain('placeholders score');
    expect(a.stderr).toContain('nothing approved');
    expect(() => readFileSync(join(root, 'locales/review.lock.json'))).toThrow();
  });

  it('approving one namespace keeps every other approval exactly as it was', () => {
    const { root, write, lock } = app();
    run(['review', 'approve', 'en', '--by', 'first'], root);
    const before = lock();
    write('locales/catalogs/ko/game.json', { ...KO.game, start: '게임 시작' });
    write('locales/catalogs/en/game.json', { ...EN.game, start: 'Start game' });
    write('locales/catalogs/en/legal.json', { terms: 'Terms!' });
    expect(run(['review', 'approve', 'en', '--ns', 'game', '--by', 'second'], root).code).toBe(0);
    const after = lock();
    expect(after.locales.en.legal).toEqual(before.locales.en.legal);
    expect(after.locales.en.game.score).toEqual(before.locales.en.game.score);
    expect(after.locales.en.game.start.by).toBe('second');
    expect(run(['check', '--release'], root).stderr).toContain('en/legal: terms edited after review');
  });

  it('keys removed from the source are reported as obsolete, and approve drops them', () => {
    const { root, write, lock } = app();
    run(['review', 'approve', 'en'], root);
    write('locales/catalogs/ko/legal.json', {});
    write('locales/catalogs/en/legal.json', {});
    write('locales/catalogs/ja/legal.json', {});
    const r = run(['check'], root);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('note: en: 1 review record(s) for keys no longer in the source (legal.terms): run universal-i18n review approve en');
    run(['review', 'approve', 'en'], root);
    expect(lock().locales.en.legal).toBeUndefined();
  });

  it('brief lists what needs translation or review, with the source text and critical flag', () => {
    const { root, write } = app();
    run(['review', 'approve', 'en'], root);
    write('locales/catalogs/ko/legal.json', { terms: '이용약관', privacy: '개인정보' });
    const r = run(['review', 'brief', 'en', '--json'], root);
    expect(r.code).toBe(0);
    const b = JSON.parse(r.stdout);
    expect(briefSchema(b), JSON.stringify(briefSchema.errors)).toBe(true);
    expect(b).toMatchObject({ schemaVersion: '1.0', kind: 'universal-i18n.review-brief', locale: 'en', keySource: 'ko' });
    expect(b.tasks).toEqual([
      { ns: 'legal', key: 'privacy', reason: 'missing', sourceChanged: false, critical: true, source: { privacy: '개인정보' }, current: null, placeholders: [] },
      { ns: 'legal', key: 'terms', reason: 'source-changed', sourceChanged: true, critical: true, source: { terms: '이용약관' }, current: { terms: 'Terms' }, placeholders: [] },
    ]);
    const human = run(['review', 'brief', 'en'], root);
    expect(human.stdout).toContain('legal.terms (source-changed, critical)');
    expect(human.stdout).toContain('source: terms: 이용약관');
    expect(human.stdout).toContain('now:    terms: Terms');
  });

  it('brief works for a draft language too; approve says the registry still decides the status', () => {
    const { root } = app();
    const b = JSON.parse(run(['review', 'brief', 'ja', '--json'], root).stdout);
    expect(b.tasks.map((t: { key: string; reason: string }) => `${t.key}:${t.reason}`)).toEqual(['item:never-reviewed', 'score:never-reviewed', 'start:never-reviewed', 'terms:never-reviewed']);
    const a = run(['review', 'approve', 'ja'], root);
    expect(a.code).toBe(0);
    expect(a.stdout).toContain('ja is still "draft" in the registry');
  });

  it('a damaged review lock fails check', () => {
    const { root, write } = app();
    write('locales/review.lock.json', '{"schemaVersion": 7}');
    const r = run(['check'], root);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('locales/review.lock.json');
  });

  it('the source language and unknown languages cannot be approved', () => {
    const { root } = app();
    expect(run(['review', 'approve', 'ko'], root).code).toBe(2);
    expect(run(['review', 'approve', 'fr'], root).code).toBe(2);
  });

  it('without reviewLock in the config nothing changes and review commands explain how to turn it on', () => {
    const { root } = app({ lock: false });
    expect(run(['check', '--release'], root)).toMatchObject({ code: 0 });
    const r = run(['review', 'brief', 'en'], root);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('reviewLock');
  });

  describe('review findings', () => {
    /** sentence keys with spaces; ru needs one/few/many/other. */
    function sentenceApp() {
      const root = mkdtempSync(join(tmpdir(), 'ui18n-review-s-'));
      const w = (rel: string, data: unknown) => {
        mkdirSync(join(root, rel, '..'), { recursive: true });
        writeFileSync(join(root, rel), typeof data === 'string' ? data : JSON.stringify(data));
      };
      w('universal-i18n.config.json', { registry: 'r.json', catalogs: 'c', sentenceKeys: true, reviewLock: 'review.lock.json' });
      w('r.json', { keySource: 'en', translationSource: 'en', fallbacks: ['en'], locales: [
        { tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: feat },
        { tag: 'ru', tier: 'bundled', status: 'planned', reviewStatus: 'reviewed', packVersion: 0, features: feat },
      ] });
      w('c/en/common.json', { 'Hello world': 'Hello world', 'You have {count} new messages_one': 'One message', 'You have {count} new messages_other': '{count} messages' });
      w('c/ru/common.json', { 'Hello world': 'Привет', 'You have {count} new messages_one': '{count} сообщение', 'You have {count} new messages_other': '{count} сообщений' });
      return { root, w, lock: () => JSON.parse(readFileSync(join(root, 'review.lock.json'), 'utf8')) };
    }

    it('a key with spaces that lacks plural forms is not approved and stays missing', () => {
      const { root, lock } = sentenceApp();
      expect(run(['review', 'approve', 'ru'], root).stdout).toContain('approved 1 key(s) of ru');
      expect(lock().locales.ru.common['You have {count} new messages']).toBeUndefined();
      const b = JSON.parse(run(['review', 'brief', 'ru', '--json'], root).stdout);
      expect(b.tasks.map((t: { key: string; reason: string }) => `${t.key}:${t.reason}`)).toEqual(['You have {count} new messages:missing']);
    });

    it('an approved translation deleted later is missing, and check does not crash', () => {
      const { root, w } = sentenceApp();
      run(['review', 'approve', 'ru'], root);
      w('c/ru/common.json', { 'You have {count} new messages_one': 'x' });
      const r = run(['check', '--release'], root);
      expect(r.stderr).not.toContain('TypeError');
      expect([0, 1]).toContain(r.code);
      expect(JSON.parse(run(['review', 'brief', 'ru', '--json'], root).stdout).tasks[0]).toMatchObject({ key: 'Hello world', reason: 'missing' });
    });

    it.each([
      ['locales is an array', { schemaVersion: 1, keySource: 'ko', locales: [] }],
      ['a language is not an object', { schemaVersion: 1, keySource: 'ko', locales: { en: 5 } }],
      ['a namespace is not an object', { schemaVersion: 1, keySource: 'ko', locales: { en: { game: 7 } } }],
      ['a digest is an array', { schemaVersion: 1, keySource: 'ko', locales: { en: { game: { start: { source: ['sha256:' + 'a'.repeat(64)], text: 'sha256:' + 'a'.repeat(64), approvedAt: '2026-12-30' } } } } }],
      ['approvedAt is not a date', { schemaVersion: 1, keySource: 'ko', locales: { en: { game: { start: { source: 'sha256:' + 'a'.repeat(64), text: 'sha256:' + 'a'.repeat(64), approvedAt: 'yesterday' } } } } }],
      ['an unknown field', { schemaVersion: 1, keySource: 'ko', locales: { en: { game: { start: { source: 'sha256:' + 'a'.repeat(64), text: 'sha256:' + 'a'.repeat(64), approvedAt: '2026-12-30', extra: 1 } } } } }],
      ['by is not a string', { schemaVersion: 1, keySource: 'ko', locales: { en: { game: { start: { source: 'sha256:' + 'a'.repeat(64), text: 'sha256:' + 'a'.repeat(64), approvedAt: '2026-12-30', by: 3 } } } } }],
    ])('a lock where %s fails check (and the schema agrees)', (_, lock) => {
      const { root, write } = app();
      write('locales/review.lock.json', lock);
      expect(lockSchema(lock)).toBe(false);
      expect(run(['check'], root).code).toBe(1);
    });

    it.each([
      [['review', 'approve', 'en', '--ns']],
      [['review', 'approve', 'en', '--by', '--ns', 'game']],
      [['review', 'approve', 'en', '--namespace', 'game']],
    ])('%j is refused, nothing approved', (argv) => {
      const { root } = app();
      expect(run(argv, root).code).toBe(2);
      expect(() => readFileSync(join(root, 'locales/review.lock.json'))).toThrow();
    });

    it('--config may come before the subcommand', () => {
      const { root } = app();
      expect(run(['review', '--config', 'universal-i18n.config.json', 'brief', 'en'], root).code).toBe(0);
    });

    it('approve --ns keeps records of other namespaces, even ones the source no longer has', () => {
      const { root, write, lock } = app();
      run(['review', 'approve', 'en'], root);
      const l = lock();
      l.locales.en.gone = { k: l.locales.en.legal.terms };
      write('locales/review.lock.json', l);
      run(['review', 'approve', 'en', '--ns', 'game'], root);
      expect(lock().locales.en.gone).toEqual(l.locales.en.gone);
      run(['review', 'approve', 'en'], root);
      expect(lock().locales.en.gone).toBeUndefined();
    });

    it('keys named like object members are handled as plain keys', () => {
      const { root, write, lock } = app();
      run(['review', 'approve', 'en'], root);
      write('locales/catalogs/ko/legal.json', { terms: '약관', constructor: '생성', __proto__x: '?' });
      write('locales/catalogs/en/legal.json', { terms: 'Terms', constructor: 'Make', __proto__x: '?' });
      write('locales/catalogs/ja/legal.json', { terms: '規約', constructor: '作る', __proto__x: '?' });
      const b = JSON.parse(run(['review', 'brief', 'en', '--json'], root).stdout);
      expect(b.tasks.find((t: { key: string }) => t.key === 'constructor').reason).toBe('never-reviewed');
      run(['review', 'approve', 'en'], root);
      expect(Object.keys(lock().locales.en.legal).sort()).toEqual(['__proto__x', 'constructor', 'terms']);
    });

    it('a missing plural form of a key whose source also changed says both', () => {
      const { root, write } = app();
      run(['review', 'approve', 'en'], root);
      write('locales/catalogs/ko/game.json', { ...KO.game, item_other: '아이템 {count}개' });
      write('locales/catalogs/en/game.json', { start: 'Start', score: 'Score {n}', item_other: '{count} items' });
      const t = JSON.parse(run(['review', 'brief', 'en', '--json'], root).stdout).tasks.find((x: { key: string }) => x.key === 'item');
      expect(t).toMatchObject({ reason: 'missing', sourceChanged: true });
      expect(run(['review', 'brief', 'en'], root).stdout).toContain('game.item (missing, source changed since review)');
    });

    it('a repeated --ns is counted once', () => {
      const { root } = app();
      expect(run(['review', 'approve', 'en', '--ns', 'legal', '--ns', 'legal'], root).stdout).toContain('approved 1 key(s) of en (legal)');
    });
  });
});
