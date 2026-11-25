// After `tsc -p tsconfig.dts.json`: point @universal-i18n/* imports at the emitted declarations and add
// .js to relative specifiers, so the types resolve in any app (bundler or node16 resolution).
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const ROOT = 'dist/types';
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const file of walk(ROOT).filter((f) => f.endsWith('.d.ts'))) {
  let s = readFileSync(file, 'utf8');
  s = s.replace(/(from\s+|import\()(['"])@universal-i18n\/([a-z0-9-]+)\2/g, (_, pre, q, pkg) => {
    let rel = relative(dirname(file), join(ROOT, pkg, 'src', 'index.js')).replace(/\\/g, '/');
    if (!rel.startsWith('.')) rel = `./${rel}`;
    return `${pre}${q}${rel}${q}`;
  });
  s = s.replace(/(from\s+|import\()(['"])(\.{1,2}\/[^'"]+?)\2/g, (m, pre, q, spec) => (/\.(js|json)$/.test(spec) ? m : `${pre}${q}${spec}.js${q}`));
  writeFileSync(file, s);
}
console.log('declarations fixed');
