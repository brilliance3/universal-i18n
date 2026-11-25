import { type LocaleTag } from './canonicalize.js';
export type TextDirection = 'ltr' | 'rtl';
export declare function directionOf(tag: LocaleTag): TextDirection;
