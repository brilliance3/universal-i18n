import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PackFiles } from '@universal-i18n/core';

/** Pack files in a folder (servers, CLIs, tests). Writes are atomic: temp file, then rename. */
export function fsPackFiles(dir: string): PackFiles {
  return {
    read(name) {
      const f = join(dir, name);
      return existsSync(f) ? readFileSync(f, 'utf8') : null;
    },
    write(name, text) {
      mkdirSync(dir, { recursive: true });
      const tmp = join(dir, `${name}.tmp`);
      writeFileSync(tmp, text);
      renameSync(tmp, join(dir, name));
    },
    remove(name) {
      rmSync(join(dir, name), { force: true });
    },
  };
}
