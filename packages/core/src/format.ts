import { languageOf, type LocaleTag } from './canonicalize';

/**
 * The UI language only decides how numbers and dates look. The currency and the clock come from the
 * business context (a booking's country and time zone), never from the UI language or the device:
 * a Japanese UI in Germany shows EUR. Callers pass them; there are no service defaults here
 * Amounts are never converted.
 */

/** Digits after the decimal point of a currency's minor unit (KRW and JPY 0, USD 2). */
export function currencyDigits(currency: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    throw new Error(`Unknown currency ${currency}`);
  }
}

/**
 * `amount` is an integer in the currency's minor unit (KRW has none, so won; USD cents).
 * Korean UI with KRW keeps the familiar `32,000원`.
 */
export function formatMoney(amount: number, locale: LocaleTag, currency: string): string {
  if (!Number.isSafeInteger(amount)) {
    throw new Error(`Money amounts must be integers in minor units, got ${amount}`);
  }
  const digits = currencyDigits(currency);
  const major = amount / 10 ** digits;
  if (currency === 'KRW' && languageOf(locale) === 'ko') {
    return `${new Intl.NumberFormat(locale).format(major)}원`;
  }
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(major);
}

export type DateTimeOptions = Omit<Intl.DateTimeFormatOptions, 'timeZone'>;

const DEFAULT_DATE_TIME: DateTimeOptions = {
  month: 'long',
  day: 'numeric',
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
};

export const DEFAULT_DATE_TIME_OPTIONS: DateTimeOptions = DEFAULT_DATE_TIME;

/** Formats in the given (business) time zone. Never the device zone. */
export function formatDateTime(value: Date | string, locale: LocaleTag, options: DateTimeOptions | undefined, timeZone: string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date: ${String(value)}`);
  return new Intl.DateTimeFormat(locale, { ...(options ?? DEFAULT_DATE_TIME), timeZone }).format(date);
}

/**
 * True when the device is in a different zone from the service. Screens then add an
 * auxiliary note so a 14:00 booking isn't misread as device-local time.
 */
export function deviceTimeZoneDiffers(deviceTimeZone: string | undefined, serviceTimeZone: string): boolean {
  return deviceTimeZone !== undefined && deviceTimeZone !== serviceTimeZone;
}

/**
 * Offset of a time zone from UTC at an instant, in minutes (Asia/Seoul → 540). Works on Hermes, which
 * has no Temporal; an unknown zone counts as UTC.
 */
export function zoneOffsetMinutes(timeZone: string, at: Date | string): number {
  const date = typeof at === 'string' ? new Date(at) : at;
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(date);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'));
    return Math.round((wall - Math.floor(date.getTime() / 60_000) * 60_000) / 60_000);
  } catch {
    return 0;
  }
}

