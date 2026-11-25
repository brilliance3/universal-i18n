import { normalizePreference, type NormalizeOptions, type PackFiles } from '@universal-i18n/core';
import { localStorageStore, type PreferenceStore } from '@universal-i18n/react';
import { loadFileSystem, loadReactNative, type FileSystemModule } from './modules';

/**
 * The language choice in a file in the app's document directory, read synchronously at start so the
 * first frame is already in the right language; the browser's local storage on Expo web. Any
 * failure means "follow the device".
 */
export function expoPreferenceStore(fileName: string, options: NormalizeOptions & { fs?: FileSystemModule | null; os?: string; /** Web only: storage format (see localStorageStore). */ format?: 'json' | 'plain' } = {}): PreferenceStore | null {
  const os = options.os ?? loadReactNative()?.Platform.OS;
  if (os === 'web') return localStorageStore(fileName, options);
  const fs = options.fs === undefined ? loadFileSystem() : options.fs;
  if (!fs?.File) return null;
  const file = () => new fs.File(fs.Paths.document, fileName);
  return {
    load() {
      try {
        const f = file();
        if (!f.exists) return null;
        return normalizePreference((JSON.parse(f.textSync()) as { language?: unknown })?.language, options);
      } catch {
        return null;
      }
    },
    save(preference) {
      try {
        file().write(JSON.stringify({ version: 1, language: preference }));
      } catch {
        // Not fatal: the choice still applies for this session.
      }
    },
  };
}

/** Pack files under the document directory; writes are atomic (temp file, then move). Null on web. */
export function expoPackFiles(dirName = 'locale-packs', options: { fs?: FileSystemModule | null; os?: string } = {}): PackFiles | null {
  const os = options.os ?? loadReactNative()?.Platform.OS;
  if (os === 'web') return null;
  const fs = options.fs === undefined ? loadFileSystem() : options.fs;
  if (!fs?.File || !fs?.Directory) return null;
  const dir = new fs.Directory(fs.Paths.document, dirName);
  const ensure = () => {
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  };
  return {
    read(name) {
      try {
        const f = new fs.File(dir, name);
        return f.exists ? f.textSync() : null;
      } catch {
        return null;
      }
    },
    write(name, text) {
      ensure();
      const tmp = new fs.File(dir, `${name}.tmp`);
      tmp.write(text);
      tmp.moveSync(new fs.File(dir, name), { overwrite: true });
    },
    remove(name) {
      try {
        const f = new fs.File(dir, name);
        if (f.exists) f.delete();
      } catch {
        // best effort
      }
    },
  };
}
