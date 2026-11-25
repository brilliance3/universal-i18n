// CI: dist/ must be exactly what `pnpm dist` produces from packages/*/src (never edited by hand).
import { execSync } from 'node:child_process';

execSync('pnpm dist', { stdio: 'inherit' });
try {
  execSync('git diff --exit-code --stat -- dist', { stdio: 'inherit' });
  execSync('git ls-files --others --exclude-standard --error-unmatch dist >/dev/null 2>&1 && exit 1 || exit 0', { stdio: 'inherit', shell: '/bin/bash' });
  console.log('dist is up to date');
} catch {
  console.error('dist/ is out of date: run pnpm dist and commit dist/');
  process.exit(1);
}
