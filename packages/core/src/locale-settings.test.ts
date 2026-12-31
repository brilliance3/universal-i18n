import { describe, expect, it } from 'vitest';
import { explicitPreference, SYSTEM_PREFERENCE } from './preference';
import { formatDateTime, formatMoney } from './format';
import { formattingLocale, normalizeRegion, regionOf, resolveLocaleSettings } from './locale-settings';

const bundled = ['ko', 'en', 'ja', 'zh-Hant', 'pt-BR', 'ar'];

describe('UI language, content language and region are separate', () => {
  it('English UI in Korea: words in English, Korean date and number conventions', () => {
    const s = resolveLocaleSettings({ preference: explicitPreference('en'), deviceLocales: ['ko-KR'], deviceRegion: 'KR', bundledLocales: bundled });
    expect(s.ui.resolvedLocale).toBe('en');
    expect(s).toMatchObject({ region: 'KR', regionSource: 'device', formatLocale: 'en-KR' });
    expect(s.content).toEqual({ locale: 'en', source: 'ui' });
    // The region changes formatting, not the words: an English month name, Korean day-month order rules.
    expect(formatDateTime('2026-12-31T03:00:00Z', s.formatLocale, { dateStyle: 'medium' }, 'Asia/Seoul')).toBe(new Intl.DateTimeFormat('en-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' }).format(new Date('2026-12-31T03:00:00Z')));
  });

  it('a chosen region wins over the device; the UI locale keeps its script', () => {
    const s = resolveLocaleSettings({ preference: SYSTEM_PREFERENCE, deviceLocales: ['zh-TW'], deviceRegion: 'TW', regionPreference: { mode: 'explicit', region: 'hk' }, bundledLocales: bundled });
    expect(s.ui.resolvedLocale).toBe('zh-Hant');
    expect(s).toMatchObject({ region: 'HK', regionSource: 'explicit', formatLocale: 'zh-Hant-HK' });
  });

  it('no device region: the UI locale\'s own region, else none (format with the UI locale)', () => {
    expect(resolveLocaleSettings({ preference: SYSTEM_PREFERENCE, deviceLocales: ['pt-BR'], bundledLocales: bundled })).toMatchObject({ region: 'BR', regionSource: 'ui', formatLocale: 'pt-BR' });
    expect(resolveLocaleSettings({ preference: SYSTEM_PREFERENCE, deviceLocales: ['ja'], bundledLocales: bundled })).toMatchObject({ region: null, regionSource: 'none', formatLocale: 'ja' });
  });

  it('Brazilian Portuguese UI in Portugal formats as pt-PT; Arabic UI keeps its direction', () => {
    const pt = resolveLocaleSettings({ preference: explicitPreference('pt-BR'), deviceLocales: [], deviceRegion: 'PT', bundledLocales: bundled });
    expect(pt.formatLocale).toBe('pt-PT');
    const ar = resolveLocaleSettings({ preference: explicitPreference('ar'), deviceLocales: [], deviceRegion: 'AE', bundledLocales: bundled });
    expect(ar).toMatchObject({ formatLocale: 'ar-AE', ui: { direction: 'rtl' } });
  });

  it('content language stays its own setting: a Japanese post summarised for a Korean UI', () => {
    const s = resolveLocaleSettings({
      preference: explicitPreference('ko'),
      deviceLocales: [],
      bundledLocales: bundled,
      content: { preference: { mode: 'follow-ui' }, supported: ['ko', 'ja', 'en'], dataLocale: 'ja' },
    });
    expect(s.ui.resolvedLocale).toBe('ko');
    expect(s.content).toEqual({ locale: 'ja', source: 'data' });
  });

  it('currency is the price\'s currency, never the region\'s', () => {
    const s = resolveLocaleSettings({ preference: explicitPreference('en'), deviceLocales: [], deviceRegion: 'KR', bundledLocales: bundled });
    expect(formatMoney(499, s.formatLocale, 'USD')).toBe(new Intl.NumberFormat('en-KR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(4.99));
  });

  it('regions are ISO 3166 or UN M49; anything else is ignored', () => {
    expect(normalizeRegion(' kr ')).toBe('KR');
    expect(normalizeRegion('419')).toBe('419');
    expect(normalizeRegion('Korea')).toBeNull();
    expect(regionOf('zh-Hant-TW')).toBe('TW');
    expect(regionOf('es-419')).toBe('419');
    expect(regionOf('sr-Latn')).toBeNull();
    expect(formattingLocale('es', '419')).toBe('es-419');
    expect(formattingLocale('en', 'nonsense')).toBe('en');
    const bad = resolveLocaleSettings({ preference: explicitPreference('en'), deviceLocales: [], deviceRegion: 'Korea', regionPreference: { mode: 'explicit', region: '' }, bundledLocales: bundled });
    expect(bad).toMatchObject({ region: null, regionSource: 'none', formatLocale: 'en' });
  });
});
