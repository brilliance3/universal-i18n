import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const pkg = (name: string) => fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  // Workspace packages resolve to their sources (the root package.json must stay installable by npm,
  // which does not understand pnpm's workspace: protocol).
  resolve: { alias: { '@universal-i18n/core': pkg('core'), '@universal-i18n/i18next': pkg('i18next'), '@universal-i18n/react': pkg('react') } },
  test: { include: ['packages/*/src/**/*.test.ts', 'packages/*/src/**/*.test.tsx'] },
});
