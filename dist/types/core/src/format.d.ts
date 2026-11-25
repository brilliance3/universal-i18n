import { type LocaleTag } from './canonicalize.js';
/**
 * The UI language only decides how numbers and dates look. The currency and the clock come from the
 * business context (a booking's country and time zone), never from the UI language or the device:
 * a Japanese UI in Germany shows EUR. Callers pass them; there are no service defaults here
 * Amounts are never converted.
 */
/** Digits after the decimal point of a currency's minor unit (KRW and JPY 0, USD 2). */
export declare function currencyDigits(currency: string): number;
/**
 * `amount` is an integer in the currency's minor unit (KRW has none, so won; USD cents).
 * Korean UI with KRW keeps the familiar `32,000원`.
 */
export declare function formatMoney(amount: number, locale: LocaleTag, currency: string): string;
export type DateTimeOptions = Omit<Intl.DateTimeFormatOptions, 'timeZone'>;
export declare const DEFAULT_DATE_TIME_OPTIONS: DateTimeOptions;
/** Formats in the given (business) time zone. Never the device zone. */
export declare function formatDateTime(value: Date | string, locale: LocaleTag, options: DateTimeOptions | undefined, timeZone: string): string;
/**
 * True when the device is in a different zone from the service. Screens then add an
 * auxiliary note so a 14:00 booking isn't misread as device-local time.
 */
export declare function deviceTimeZoneDiffers(deviceTimeZone: string | undefined, serviceTimeZone: string): boolean;
/**
 * Offset of a time zone from UTC at an instant, in minutes (Asia/Seoul → 540). Works on Hermes, which
 * has no Temporal; an unknown zone counts as UTC.
 */
export declare function zoneOffsetMinutes(timeZone: string, at: Date | string): number;
