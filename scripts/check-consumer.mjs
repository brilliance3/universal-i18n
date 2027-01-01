// CI: install the packed package into an empty npm project and typecheck an app that uses every entry.
// Catches declarations that point at internal workspace names (types silently becoming any).
import { execFileSync, execSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit' });
const dir = mkdtempSync(join(tmpdir(), 'ui18n-consumer-'));
run(`npm pack --pack-destination ${dir}`, process.cwd());
writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }));
run('npm install --no-audit --no-fund ./universal-i18n-*.tgz i18next@26.4.2 react@19.2.3 @types/react@19.2.7 typescript@6.0.3', dir);
writeFileSync(
  join(dir, 'app.ts'),
  `import { createRegistry, resolveLocale, SYSTEM_PREFERENCE } from 'universal-i18n/core';
import { createI18n } from 'universal-i18n/i18next';
import { buildLanguageOptions, I18nProvider, useI18n } from 'universal-i18n/react';
import { expoPackFiles } from 'universal-i18n/expo';
type Key = 'start' | 'score';
const app = createI18n<Key>({ resources: { en: { game: { start: 'Start', score: 'Score {n}' } } }, keySource: 'en' });
const registry = createRegistry({ keySource: 'en', translationSource: 'en', locales: [{ tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: { ui: true, payment: false, legal: false } }] });
const r = resolveLocale({ preference: SYSTEM_PREFERENCE, deviceLocales: ['en-US'], bundledLocales: registry.bundledLocales });
const text: string = app.createTranslator(r.resolvedLocale).t('score', { n: 1 });
// @ts-expect-error unknown key must be a type error (types are real, not any)
app.createTranslator('en').t('nope');
void [text, I18nProvider<Key>, useI18n<Key>, buildLanguageOptions, expoPackFiles];
`,
);
writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, noEmit: true, module: 'esnext', moduleResolution: 'bundler', target: 'es2022', skipLibCheck: false, types: [] }, files: ['app.ts'] }));
run('npx tsc -p tsconfig.json', dir);
console.log('consumer typecheck passed');

// The installed CLI: --version is the packed version, check --json and scan --json are one parseable report each (npm and pnpm installs).
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const tgz = join(dir, readdirSync(dir).find((f) => f.startsWith('universal-i18n-') && f.endsWith('.tgz')));
const fixture = mkdtempSync(join(tmpdir(), 'ui18n-consumer-app-'));
const put = (rel, data) => {
  mkdirSync(join(fixture, rel, '..'), { recursive: true });
  writeFileSync(join(fixture, rel), JSON.stringify(data));
};
put('universal-i18n.config.json', { registry: 'locales/registry.json', catalogs: 'locales/catalogs' });
put('locales/registry.json', { keySource: 'en', translationSource: 'en', fallbacks: ['en'], locales: [{ tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: { ui: true, payment: false, legal: false } }] });
put('locales/catalogs/en/game.json', { start: 'Start' });
const pnpmDir = mkdtempSync(join(tmpdir(), 'ui18n-consumer-pnpm-'));
writeFileSync(join(pnpmDir, 'package.json'), JSON.stringify({ name: 'consumer-pnpm', private: true, type: 'module' }));
execFileSync('pnpm', ['add', tgz], { cwd: pnpmDir, stdio: 'inherit' });
for (const [manager, bin] of [['npm', join(dir, 'node_modules/.bin/universal-i18n')], ['pnpm', join(pnpmDir, 'node_modules/.bin/universal-i18n')]]) {
  const v = execFileSync(bin, ['--version'], { encoding: 'utf8' }).trim();
  if (v !== version) throw new Error(`${manager} install: --version printed ${v}, package.json says ${version}`);
  const report = JSON.parse(execFileSync(bin, ['check', '--json'], { cwd: fixture, encoding: 'utf8' }));
  if (report.status !== 'pass' || report.producer.version !== version || report.kind !== 'universal-i18n.check') throw new Error(`${manager} install: unexpected check --json report ${JSON.stringify(report).slice(0, 300)}`);
  // scan: the same app with the config moved away is a zero-config app; nothing in it may change.
  const bare = mkdtempSync(join(tmpdir(), 'ui18n-consumer-bare-'));
  mkdirSync(join(bare, 'locales/de'), { recursive: true });
  mkdirSync(join(bare, 'locales/en'), { recursive: true });
  writeFileSync(join(bare, 'locales/en/game.json'), JSON.stringify({ start: 'Start' }));
  writeFileSync(join(bare, 'locales/de/game.json'), JSON.stringify({ start: 'Los' }));
  const scan = JSON.parse(execFileSync(bin, ['scan', '--json', '--source', 'en'], { cwd: bare, encoding: 'utf8' }));
  if (scan.status !== 'pass' || scan.producer.version !== version || scan.kind !== 'universal-i18n.scan' || readdirSync(bare).join() !== 'locales') throw new Error(`${manager} install: unexpected scan --json report ${JSON.stringify(scan).slice(0, 300)}`);
  console.log(`${manager} install: --version ${v}, check --json ${report.status}, scan --json ${scan.status}`);
}
