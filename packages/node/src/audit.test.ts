import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadApp } from './config';
import { auditApp, auditSources, formatAudit } from './audit';

const feat = { ui: true, payment: false, legal: false };

/** A small app with every kind of finding. `rtl: false` leaves Arabic out of the registry. */
function auditFixture(opts: { rtl?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ui18n-audit-'));
  const write = (rel: string, data: unknown) => {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  };
  write('universal-i18n.config.json', {
    registry: 'locales/registry.json',
    catalogs: 'locales/catalogs',
    generated: { keys: 'src/generated/keys.ts' },
    audit: { ignore: ['src/legacy'] },
  });
  write('locales/registry.json', {
    keySource: 'ko',
    translationSource: 'ko',
    fallbacks: ['ko', 'en'],
    locales: [
      { tag: 'ko', tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: { ...feat, payment: true, legal: true } },
      { tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'machine', packVersion: 0, features: feat },
      ...(opts.rtl === false ? [] : [{ tag: 'ar', tier: 'remote', status: 'planned', reviewStatus: 'machine', packVersion: 0, features: feat }]),
    ],
  });
  write('locales/catalogs/ko/ui.json', { header: { title: '제목', unused: '안 쓰는 문장' }, menu: { home: '홈' } });
  write('locales/catalogs/en/ui.json', { header: { title: 'Title', unused: 'Unused' }, menu: { home: 'Home' } });
  // Generated key types mention every key: they must not count as a use.
  write('src/generated/keys.ts', 'export type UiKey = "header.title" | "header.unused" | "menu.home";\n');
  write(
    'src/components/Header.tsx',
    `import { useT } from '../i18n';

export function Header({ section }: { section: string }) {
  const t = useT();
  // <p>Commented out text</p> is not reported
  return (
    <header className="header">
      <h1>{t('header.title')}</h1>
      <p>Welcome back</p>
      <input placeholder="Search..." aria-label={t('menu.home')} aria-live="polite" aria-describedby="search-hint" />
      <button title="Close menu">x</button>
      <span>{t(\`menu.\${section}\`)}</span>
      <span>{t(section)}</span>
      <em>Brand Name</em> {/* i18n-ignore */}
      <img alt="" src="/logo.png" />
    </header>
  );
}
`,
  );
  write(
    'src/engine.ts',
    `export function toast(n: number) {
  /* '블록 주석 안의 한국어' is not reported */
  const id = 'internal-id';
  // i18n-ignore-next-line
  const debug = '개발자용 메시지';
  return \`\${n}개의 발자국을 찾았어요\` + id + debug;
}
export const label = "홈";
`,
  );
  write('src/styles/app.css', '.header { margin-left: 8px; padding-inline-start: 4px; text-align: right; }\n.icon { float: left; }\n');
  write('src/legacy/old.ts', 'export const old = "무시되는 폴더";\n');
  write(
    'src/inline.tsx',
    `export const Box = () => <div style={{ marginLeft: 4, textAlign: 'left' }} />;
export const C = () => <p className="md:ml-2 ps-4 text-right mx-auto" />;
`,
  );
  write('src/engine.test.ts', 'export const fromTest = "테스트 문장";\n');
  return loadApp(join(root, 'universal-i18n.config.json'));
}

const at = (f: { file: string; line: number }) => `${f.file}:${f.line}`;

describe('universal-i18n audit', () => {
  const r = auditApp(auditFixture());
  const of = (kind: string) => r.findings.filter((f) => f.kind === kind);

  it('finds hard-coded UI text in JSX text and user-visible attributes, with a suggested key', () => {
    expect(of('hardcoded').filter((f) => f.file.endsWith('.tsx')).map((f) => [at(f), f.text, f.suggest])).toEqual([
      ['src/components/Header.tsx:9', 'Welcome back', 'header.welcomeBack'],
      ['src/components/Header.tsx:10', 'Search...', 'header.search'],
      ['src/components/Header.tsx:11', 'Close menu', 'header.closeMenu'],
    ]);
  });

  it('finds literals in the key-source script; comments, ignore markers, tests and ignored folders excluded', () => {
    expect(of('hardcoded').filter((f) => f.file.endsWith('.ts')).map((f) => [at(f), f.text])).toEqual([
      ['src/engine.ts:6', '${n}개의 발자국을 찾았어요'],
      ['src/engine.ts:8', '홈'],
    ]);
    expect(r.findings.some((f) => /legacy|\.test\.|generated/.test(f.file))).toBe(false);
  });

  it('flags dynamic keys for a manual check', () => {
    expect(of('dynamic-key').map((f) => [at(f), f.text])).toEqual([
      ['src/components/Header.tsx:12', 't(`menu.${section}`)'],
      ['src/components/Header.tsx:13', 't(section)'],
    ]);
  });

  it('lists source keys no code uses; a dynamic prefix counts as a possible use', () => {
    expect(of('unused-key').map((f) => f.text)).toEqual(['ui:header.unused']);
  });

  it('flags physical CSS directions when the registry has a right-to-left language', () => {
    expect(of('rtl-css').map((f) => [at(f), f.text])).toEqual([
      ['src/inline.tsx:1', 'marginLeft'],
      ['src/inline.tsx:1', "textAlign: 'left'"],
      ['src/inline.tsx:2', 'md:ml-2'],
      ['src/inline.tsx:2', 'text-right'],
      ['src/styles/app.css:1', 'margin-left'],
      ['src/styles/app.css:1', 'text-align: right'],
      ['src/styles/app.css:2', 'float: left'],
    ]);
  });

  it('skips the RTL check when no right-to-left language is registered', () => {
    expect(auditApp(auditFixture({ rtl: false })).findings.some((f) => f.kind === 'rtl-css')).toBe(false);
  });

  it('only hard-coded text blocks a strict audit', () => {
    expect(r.blocking).toBe(5);
  });

  it('prints a report grouped by kind', () => {
    const text = formatAudit(r);
    expect(text).toMatch(/Hard-coded text \(5\)/);
    expect(text).toContain('src/components/Header.tsx:9  "Welcome back"  → header.welcomeBack');
    expect(text).toMatch(/Dynamic keys \(2\)/);
  });
});

describe('universal-i18n audit: ARIA settings and apps without a config', () => {
  function bareApp() {
    const root = mkdtempSync(join(tmpdir(), 'ui18n-bare-'));
    mkdirSync(join(root, 'src'));
    writeFileSync(
      join(root, 'src/App.tsx'),
      `export const App = () => (
  <section aria-live="polite" aria-hidden="false" aria-roledescription="슬라이드" aria-valuetext="Step two">
    <p>오늘의 미션</p>
  </section>
);
`,
    );
    return root;
  }

  it('reports text-carrying aria-* attributes, never token settings like aria-live="polite"', () => {
    const r = auditSources({ root: bareApp() });
    expect(r.findings.map((f) => [f.kind, at(f), f.text])).toEqual([
      ['hardcoded', 'src/App.tsx:2', '슬라이드'],
      ['hardcoded', 'src/App.tsx:2', 'Step two'],
      ['hardcoded', 'src/App.tsx:3', '오늘의 미션'],
    ]);
  });

  it('CLI audit works without a config and writes nothing', async () => {
    const { main } = await import('./cli');
    const root = bareApp();
    const out: string[] = [];
    const quiet = { log: console.log, error: console.error };
    console.log = (s: string) => out.push(s);
    console.error = (s: string) => out.push(s);
    try {
      expect(main(['audit'], root)).toBe(0);
      expect(out.join('\n')).toMatch(/note: no universal-i18n\.config\.json: scanned src as a ko app/);
      expect(out.join('\n')).toMatch(/Hard-coded text \(3\)/);
      expect(main(['audit', '--strict'], root)).toBe(1);
      expect(main(['audit', '--source', 'xx'], root)).toBe(2);
      expect(main(['audit', '--config', 'missing.json'], root)).toBe(2);
      expect(readdirSync(root).sort()).toEqual(['src']);
    } finally {
      console.log = quiet.log;
      console.error = quiet.error;
    }
  });

  it('does not report a sentence key passed to a translate function (Korean text used as keys)', () => {
    const root = mkdtempSync(join(tmpdir(), 'ui18n-keys-'));
    mkdirSync(join(root, 'src'));
    writeFileSync(
      join(root, 'src/menu.ts'),
      `export const items = [t('설정'), tk("구슬 {n}개", { n: 2 }), t(\`처음으로\`), t(\`\${kind}님 환영해요\`)];
export const notWrapped = '홈 화면';
`,
    );
    const r = auditSources({ root, audit: { functions: ['t', 'tk'] } });
    expect(r.findings.filter((f) => f.kind === 'hardcoded').map((f) => f.text)).toEqual(['${kind}님 환영해요', '홈 화면']);
    expect(r.findings.filter((f) => f.kind === 'dynamic-key').map((f) => f.text)).toEqual(['t(`${kind}님 환영해요`)']);
  });
});


describe('locale-format: dates, numbers and money that ignore the app language', () => {
  const root = mkdtempSync(join(tmpdir(), 'ui18n-format-'));
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(
    join(root, 'src/Stats.tsx'),
    [
      'export const a = (d: Date) => d.toLocaleDateString();',
      "export const b = (d: Date, l: string) => d.toLocaleDateString(l, { dateStyle: 'medium' });",
      'export const c = new Intl.NumberFormat();',
      "export const d = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });",
      'export const e = (l: string) => new Intl.DateTimeFormat(l);',
      "export const f = (x: number) => '$' + x.toFixed(2);",
      'export const g = (x: number) => `₩${x}`;',
      'export const h = (x: number) => `${x}원`;',
      "export const i = (x: number) => x.toLocaleString(); // i18n-ignore",
      'export const j = (n: number) => n.toString();',
      '// d.toLocaleString() in a comment is not reported',
    ].join('\n'),
  );
  const r = auditSources({ root, keySource: 'ko' });
  const found = r.findings.filter((f) => f.kind === 'locale-format').map((f) => [f.line, f.text]);

  it('flags toLocale*String() and Intl without a locale, and currency symbols glued to numbers', () => {
    expect(found).toEqual([
      [1, 'toLocaleDateString()'],
      [3, 'new Intl.NumberFormat()'],
      [4, 'new Intl.NumberFormat(undefined'],
      [6, "'$' +"],
      [7, '₩${'],
      [8, '}원'],
    ]);
  });

  it('never blocks a strict audit', () => {
    expect(r.blocking).toBe(r.findings.filter((f) => f.kind === 'hardcoded').length);
    expect(formatAudit(r)).toContain('Dates, numbers and money formatted without the app locale (6)');
  });
});
