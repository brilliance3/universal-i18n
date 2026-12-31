import { useSyncExternalStore } from 'react';
import { regionOf, type TextDirection } from '@universal-i18n/core';

/** The browser's preferred languages in order (`navigator.languages`), never empty when known. */
export function browserLocales(): string[] {
  const n = (globalThis as { navigator?: { languages?: readonly string[]; language?: string } }).navigator;
  if (!n) return [];
  if (n.languages?.length) return [...n.languages];
  return n.language ? [n.language] : [];
}

/** The region of the first browser language that names one (`en-GB` → GB), for formatting; null when none does. */
export function browserRegion(): string | null {
  for (const l of browserLocales()) {
    const r = regionOf(l);
    if (r) return r;
  }
  return null;
}

const subscribe = (cb: () => void) => {
  const w = globalThis as unknown as { addEventListener?: Window['addEventListener']; removeEventListener?: Window['removeEventListener'] };
  w.addEventListener?.('languagechange', cb);
  return () => w.removeEventListener?.('languagechange', cb);
};
const snapshot = () => browserLocales().join('|');

/** Browser languages, re-read when the user changes them (`languagechange`). */
export function useBrowserLocales(): string[] {
  const joined = useSyncExternalStore(subscribe, snapshot, () => '');
  return joined ? joined.split('|') : [];
}

/** Sets `<html lang dir>` so screen readers, fonts and CSS logical properties follow the language. */
export function applyToDocument(locale: string, direction: TextDirection): void {
  const d = (globalThis as { document?: Document }).document;
  if (!d?.documentElement) return;
  d.documentElement.lang = locale;
  d.documentElement.dir = direction;
}
