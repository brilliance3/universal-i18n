import { describe, expect, it, vi } from 'vitest';
import { createI18n } from './index';

describe('translator for Korean-source apps', () => {
  // Sentence keys: the Korean sentence is the key, and it may contain '.' and ':'.
  const resources = {
    ko: { game: { '다시 하기': '다시 하기', '장애물 {n}개.': '장애물 {n}개.', '시간: {time}': '시간: {time}' } },
    en: { game: { '다시 하기': 'Retry', '장애물 {n}개.': '{n} obstacles.', '시간: {time}': 'Time: {time}' } },
    ja: { game: { '다시 하기': 'もう一度' } },
  };
  const i18n = createI18n({ resources, keySource: 'ko', fallbacks: ['ko', 'en'], keySeparator: false, nsSeparator: false });

  it('keeps sentence keys with dots and colons intact', () => {
    const { t } = i18n.createTranslator('en');
    expect(t('장애물 {n}개.', { n: 3 })).toBe('3 obstacles.');
    expect(t('시간: {time}', { time: '1:02' })).toBe('Time: 1:02');
  });

  it('a missing Japanese text falls back to the source language first and is reported', () => {
    const onMissing = vi.fn();
    const { t } = i18n.createTranslator('ja', { onMissing });
    expect(t('다시 하기')).toBe('もう一度');
    expect(t('시간: {time}', { time: '1:02' })).toBe('시간: 1:02');
    expect(onMissing).toHaveBeenCalledWith({ locale: 'ja', key: '시간: {time}', reason: 'fallback' });
  });

  it('a key that exists nowhere is visible, never silently empty', () => {
    const { t } = i18n.createTranslator('en');
    expect(t('없는 문장')).toBe('⟦없는 문장⟧');
  });
});

describe("translator with i18next's {{x}} ", () => {
  const i18n = createI18n({
    resources: { en: { common: { runs: { left_one: '{{count}} run left', left_other: '{{count}} runs left' } } }, ko: { common: { runs: { left_other: '{{count}}회 남음' } } } },
    keySource: 'en',
    interpolation: 'double',
  });
  it('interpolates double braces with plurals', () => {
    expect(i18n.createTranslator('en').t('runs.left', { count: 1 })).toBe('1 run left');
    expect(i18n.createTranslator('en').t('runs.left', { count: 4 })).toBe('4 runs left');
    expect(i18n.createTranslator('ko').t('runs.left', { count: 4 })).toBe('4회 남음');
  });
});

describe('critical namespaces (sign-in, payment): a missing text never borrows another language', () => {
  // Source #E/#F (gravity_tetris #55): sign-in failures need their own text in every language.
  const i18n = createI18n({
    resources: {
      ko: { 'sign-in': { network: '인터넷 연결을 확인해 주세요.', refused: '이 계정으로는 로그인할 수 없어요.' }, game: { retry: '다시 하기' } },
      en: { 'sign-in': { network: 'Check your internet connection.', refused: "You can't sign in with this account." }, game: { retry: 'Retry' } },
      ja: { 'sign-in': { network: 'インターネット接続を確認してください。' }, game: {} },
    },
    keySource: 'ko',
    fallbacks: ['ko', 'en'],
    critical: ['sign-in'],
  });

  it('shows a visible ⟦key⟧ and reports it, instead of falling back to Korean or English', () => {
    const onMissing = vi.fn();
    const { t } = i18n.createTranslator('ja', { onMissing });
    expect(t('refused')).toBe('⟦refused⟧');
    expect(onMissing).toHaveBeenCalledWith({ locale: 'ja', key: 'refused', reason: 'key' });
    expect(t('network')).toBe('インターネット接続を確認してください。');
  });

  it('non-critical text still falls back along the chain', () => {
    expect(i18n.createTranslator('ja').t('retry')).toBe('다시 하기');
  });
});
