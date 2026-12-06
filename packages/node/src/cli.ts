/**
 * universal-i18n check [--release] [--config <file>]   CI gate (exit 1 on any problem)
 * universal-i18n generate [--config <file>]            writes key types, resources, native locale lists
 * universal-i18n audit [--strict] [--json]              hard-coded text, dynamic and unused keys, physical CSS (report only)
 * universal-i18n init [--source ko] [--all] [--interpolation single|double]   first files for an app without i18n
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { CONFIG_FILE, loadApp } from './config';
import { generatedFiles, runCheck } from './check';
import { auditApp, formatAudit } from './audit';
import { initApp } from './init';
import type { InterpolationStyle } from '@universal-i18n/core';

const USAGE = 'usage: universal-i18n <check [--release] | generate | audit [--strict] [--json] | init [--source ko] [--all] [--interpolation single|double]> [--config universal-i18n.config.json]';

export function main(argv: string[], cwd: string = process.cwd()): number {
  const [cmd, ...rest] = argv;
  const opt = (name: string) => {
    const i = rest.indexOf(`--${name}`);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  if (cmd === 'init') {
    const interpolation = opt('interpolation');
    if (interpolation && interpolation !== 'single' && interpolation !== 'double') {
      console.error('universal-i18n init: --interpolation is single or double');
      return 2;
    }
    try {
      for (const f of initApp(cwd, { source: opt('source'), all: rest.includes('--all'), interpolation: interpolation as InterpolationStyle | undefined })) console.log(`wrote ${f}`);
    } catch (e) {
      console.error(`universal-i18n init: ${(e as Error).message}`);
      return 1;
    }
    console.log('next: move the app text into the source catalog, then run audit and check');
    return 0;
  }
  const configPath = opt('config') ?? CONFIG_FILE;
  let app;
  try {
    app = loadApp(resolve(cwd, configPath));
  } catch (e) {
    console.error(`universal-i18n: ${(e as Error).message}`);
    console.error(USAGE);
    return 2;
  }
  if (cmd === 'audit') {
    const r = auditApp(app);
    console.log(rest.includes('--json') ? JSON.stringify(r, null, 2) : formatAudit(r));
    if (rest.includes('--strict') && r.blocking) {
      console.error(`\ni18n audit failed (strict): ${r.blocking} hard-coded text(s)`);
      return 1;
    }
    return 0;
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
  console.error(USAGE);
  return 2;
}
