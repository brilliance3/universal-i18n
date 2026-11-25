/** Source-language fallbacks, stored preference formats, the registry and interpolation styles. */
import { describe, expect, it } from 'vitest';
import { fallbackChain } from './locale-chain';
import { resolveLocale } from './resolve';
import { explicitPreference, normalizePreference, SYSTEM_PREFERENCE } from './preference';
import { checkCritical, checkRegistry, createRegistry, type LocaleRegistry } from './registry';
import { LANGUAGES } from './languages';
import { canonicalizeLocale } from './canonicalize';
import { directionOf } from './direction';
import { interpolate } from './template';
import { analyzeNamespace, placeholdersOf } from './validate';

const feat = (payment = false) => ({ ui: true, payment, legal: payment });
const app = (extra: Partial<LocaleRegistry> = {}): LocaleRegistry => ({
  keySource: 'ko',
  translationSource: 'ko',
  fallbacks: ['ko', 'en'],
  locales: [
    { tag: 'ko', tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: feat(true) },
    { tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'reviewed', packVersion: 0, features: feat(true) },
    { tag: 'ja', tier: 'bundled', status: 'active', reviewStatus: 'draft', packVersion: 0, features: feat() },
    { tag: 'ar', tier: 'bundled', status: 'planned', reviewStatus: 'machine', packVersion: 0, features: feat() },
  ],
  ...extra,
});

describe('39-language platform list', () => {
  it('has 39 canonical, unique tags whose direction matches the script', () => {
    expect(LANGUAGES).toHaveLength(39);
    expect(new Set(LANGUAGES.map((l) => l.tag)).size).toBe(39);
    for (const l of LANGUAGES) {
      expect(canonicalizeLocale(l.tag)).toBe(l.tag);
      expect(l.direction).toBe(directionOf(l.tag));
      expect(l.nativeName.trim()).not.toBe('');
    }
  });
});

describe('source language before English (apps written in Korean)', () => {
  it('chains through the source language and ends in English', () => {
    expect(fallbackChain('ja', { fallbacks: ['ko', 'en'] })).toEqual(['ja', 'ko', 'en']);
    expect(fallbackChain('pt-AO', { fallbacks: ['ko', 'en'] })).toEqual(['pt-AO', 'pt-PT', 'pt', 'ko', 'en']);
    expect(fallbackChain('ko-KR', { fallbacks: ['ko', 'en'] })).toEqual(['ko-KR', 'ko', 'en']);
  });

  it('the source language is not a match for other device languages; English stays the last resort', () => {
    const bundled = ['ko', 'en', 'ja'];
    expect(resolveLocale({ preference: SYSTEM_PREFERENCE, deviceLocales: ['ja-JP'], bundledLocales: bundled, fallbacks: ['ko', 'en'] })).toMatchObject({ resolvedLocale: 'ja', fallbackChain: ['ja', 'ko', 'en'] });
    expect(resolveLocale({ preference: SYSTEM_PREFERENCE, deviceLocales: ['xx', 'de-DE'], bundledLocales: bundled, fallbacks: ['ko', 'en'] })).toMatchObject({ resolvedLocale: 'en', source: 'fallback' });
    expect(resolveLocale({ preference: SYSTEM_PREFERENCE, deviceLocales: ['ko-KR'], bundledLocales: bundled, fallbacks: ['ko', 'en'] })).toMatchObject({ resolvedLocale: 'ko', source: 'device' });
    expect(resolveLocale({ preference: explicitPreference('en'), deviceLocales: ['ko-KR'], bundledLocales: bundled, fallbacks: ['ko', 'en'] }).resolvedLocale).toBe('en');
  });
});

describe('stored preferences of the target apps', () => {
  it("reads a stored 'auto' as follow-the-device when configured", () => {
    expect(normalizePreference('auto', { systemValues: ['auto'] })).toEqual(SYSTEM_PREFERENCE);
    expect(normalizePreference('zh-Hant')).toEqual({ mode: 'explicit', locale: 'zh-Hant' });
    expect(normalizePreference('pt')).toEqual({ mode: 'explicit', locale: 'pt' });
  });
  it("reads a stored zh-TW as Traditional Chinese", () => {
    expect(normalizePreference('zh-TW')).toEqual({ mode: 'explicit', locale: 'zh-Hant-TW' });
  });
});

describe('app registry', () => {
  it('only active bundled languages are offered; planned ones are not', () => {
    const r = createRegistry(app());
    expect(r.bundledLocales).toEqual(['ko', 'en', 'ja']);
    expect(r.entry('ar')).toMatchObject({ nativeName: 'العربية', direction: 'rtl', status: 'planned' });
    expect(r.fallbacks).toEqual(['ko', 'en']);
  });

  it('accepts a valid registry and rejects bad ones', () => {
    expect(checkRegistry(app())).toEqual([]);
    const bad = app({ locales: [...app().locales, { tag: 'zh_TW', tier: 'bundled', status: 'active', reviewStatus: 'machine', packVersion: 0, features: feat(true) }] });
    const errors = checkRegistry(bad).join('\n');
    expect(errors).toMatch(/zh_TW: not a canonical BCP 47 tag/);
    expect(errors).toMatch(/machine translations cannot enable payment or legal/);
    expect(checkRegistry(app({ fallbacks: ['fr', 'en'] })).join()).toMatch(/fallback fr must be an active bundled locale/);
  });

  it('critical text: machine never, drafts not in a release', () => {
    const r = app();
    r.locales[2]!.features = feat(true); // ja draft with payment
    expect(checkCritical(r, false)).toEqual([]);
    expect(checkCritical(r, true)).toEqual(['ja: payment, legal enabled but the translation is a draft awaiting native review']);
  });
});

describe("i18next's {{x}} style", () => {
  it('interpolates and validates double braces', () => {
    expect(interpolate('{{count}} reviews, {{ limit }} max', { count: 3, limit: 10 }, undefined, 'double')).toBe('3 reviews, 10 max');
    expect(placeholdersOf('Hi {{name}} {x}', 'double')).toEqual(['name']);
    expect(placeholdersOf('Hi {{name}} {x}')).toEqual(['x']);
    const src = { a: 'Hello {{name}}' };
    expect(analyzeNamespace('en', 'common', src, { a: 'Hi {{name}}' }, { interpolation: 'double', scriptGuard: false }).errors).toEqual([]);
    expect(analyzeNamespace('en', 'common', src, { a: 'Hi {{who}}' }, { interpolation: 'double', scriptGuard: false }).errors[0]).toMatch(/placeholders/);
  });

  it('the Korean-text guard can be configured or turned off', () => {
    expect(analyzeNamespace('en', 'x', { a: 'x' }, { a: '한국어' }).errors[0]).toMatch(/Korean text/);
    expect(analyzeNamespace('en', 'x', { a: 'x' }, { a: '한국어' }, { scriptGuard: false }).errors).toEqual([]);
  });
});
