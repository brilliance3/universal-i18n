// CI: install the packed package into an empty npm project and typecheck an app that uses every entry.
// Catches declarations that point at internal workspace names (types silently becoming any).
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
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
