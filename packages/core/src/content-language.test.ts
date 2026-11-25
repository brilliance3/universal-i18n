import { describe, expect, it } from 'vitest';
import { FOLLOW_UI, resolveContentLanguage } from './index';

describe('content language is separate from the UI language', () => {
  const supported = ['ko', 'en', 'ja', 'zh-Hans'];
  it('follows the UI by default, along its fallback chain', () => {
    expect(resolveContentLanguage({ preference: FOLLOW_UI, uiLocale: 'ja', supported })).toEqual({ locale: 'ja', source: 'ui' });
    expect(resolveContentLanguage({ preference: FOLLOW_UI, uiLocale: 'zh-Hans-SG', supported })).toEqual({ locale: 'zh-Hans', source: 'ui' });
  });
  it('an explicit content language wins; then the data language', () => {
    expect(resolveContentLanguage({ preference: { mode: 'explicit', locale: 'en' }, uiLocale: 'ko', supported, dataLocale: 'ja' })).toEqual({ locale: 'en', source: 'explicit' });
    expect(resolveContentLanguage({ preference: FOLLOW_UI, uiLocale: 'ko', supported, dataLocale: 'ja-JP' })).toEqual({ locale: 'ja', source: 'data' });
  });
  it('a UI language the AI feature does not support falls back instead of being sent to the model', () => {
    expect(resolveContentLanguage({ preference: FOLLOW_UI, uiLocale: 'th', supported })).toEqual({ locale: 'en', source: 'fallback' });
    expect(resolveContentLanguage({ preference: { mode: 'explicit', locale: 'not a tag' }, uiLocale: 'th', supported, fallback: 'ko' })).toEqual({ locale: 'ko', source: 'fallback' });
  });
});
