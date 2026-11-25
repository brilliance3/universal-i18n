/**
 * universal-i18n check [--release] [--config <file>]   CI gate (exit 1 on any problem)
 * universal-i18n generate [--config <file>]            writes key types, resources, native locale lists
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CONFIG_FILE, loadApp } from './config';
import { generatedFiles, runCheck } from './check';

export function main(argv: string[]): number {
  const [cmd, ...rest] = argv;
  const at = rest.indexOf('--config');
  const configPath = at >= 0 ? rest[at + 1] : CONFIG_FILE;
  let app;
  try {
    app = loadApp(configPath);
  } catch (e) {
    console.error(`universal-i18n: ${(e as Error).message}`);
    console.error('usage: universal-i18n <check [--release] | generate> [--config universal-i18n.config.json]');
    return 2;
  }
  if (cmd === 'generate') {
    for (const f of generatedFiles(app)) {
      const p = app.path(f.path);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, f.content);
      console.log(`wrote ${f.path}`);
    }
    return 0;
  }
  if (cmd === 'check') {
    const release = rest.includes('--release');
    const { errors, notes } = runCheck(app, { release });
    for (const n of notes) console.log(`note: ${n}`);
    if (errors.length) {
      console.error(errors.join('\n'));
      console.error(`\ni18n check failed${release ? ' (release)' : ''}: ${errors.length} problem(s)`);
      return 1;
    }
    console.log(`i18n check passed${release ? ' (release)' : ''}: ${app.registry.bundledLocales.length} shipped languages × ${app.namespaces.length} namespaces, registry ${app.registry.locales.length} languages`);
    return 0;
  }
  console.error('usage: universal-i18n <check [--release] | generate> [--config universal-i18n.config.json]');
  return 2;
}
