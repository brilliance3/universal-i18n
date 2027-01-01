/**
 * Source audit for an app moving onto (or living on) the platform. Report only: it never edits code
 * or catalogs. Ideas taken from public Claude i18n skills (hard-coded string search over JSX text and
 * user-visible attributes, dynamic `t(var)` keys flagged for a manual check, unused keys, logical
 * CSS for RTL) and fitted to this package's config, registry and placeholder rules.
 *
 * - `hardcoded`: JSX text and `placeholder`/`title`/`alt`/`label` and text-carrying `aria-*` values
 *   (`aria-label`, `aria-description`, `aria-placeholder`, `aria-roledescription`, `aria-valuetext`;
 *   token attributes such as `aria-live="polite"` are settings, not text) in .tsx/.jsx, and
 *   string literals in any scanned file written in the key-source script (Hangul for `ko`, kana for
 *   `ja`, …). Blocks `audit --strict`.
 * - `dynamic-key`: a translate call whose key is not a literal; the check cannot see those keys.
 * - `unused-key`: a source key no scanned file mentions (a dynamic prefix counts as a possible use).
 * - `rtl-css`: physical directions (margin-left, textAlign: 'right', Tailwind `ml-2`) when the
 *   registry lists a right-to-left language.
 *
 * Silence one line with `i18n-ignore` on it, or `i18n-ignore-next-line` on the line above.
 * Test files, generated files, the catalog folder and `audit.ignore` paths are skipped.
 *
 * `auditSources` needs no config, so an app can be checked before it has any i18n files: then there
 * are no catalog keys (no `unused-key`) and no registry (no `rtl-css`).
 */
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { flattenTree, PLURAL_SUFFIX } from '@universal-i18n/core';
import type { AppConfig, LoadedApp } from './config';

export type AuditKind = 'hardcoded' | 'dynamic-key' | 'unused-key' | 'rtl-css' | 'locale-format';
export type AuditFinding = { kind: AuditKind; file: string; line: number; text: string; suggest?: string };
export type AuditResult = { findings: AuditFinding[]; files: number; blocking: number };

const KIND_ORDER: AuditKind[] = ['hardcoded', 'dynamic-key', 'unused-key', 'rtl-css', 'locale-format'];
const DEFAULT_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.css', '.scss', '.less'];
const CSS = /\.(css|scss|less)$/;
const JSX = /\.(tsx|jsx)$/;

/** Script of the language the app is written in; Latin text cannot be told apart from code. */
const SOURCE_SCRIPTS: Record<string, RegExp> = {
  ko: /[ㄱ-ㆎ가-힣]/,
  ja: /[぀-ヿ]/,
  zh: /[一-鿿]/,
  ru: /[Ѐ-ӿ]/,
  uk: /[Ѐ-ӿ]/,
  ar: /[؀-ۿ]/,
  fa: /[؀-ۿ]/,
  ur: /[؀-ۿ]/,
  he: /[֐-׿]/,
  el: /[Ͱ-Ͽ]/,
  th: /[฀-๿]/,
  hi: /[ऀ-ॿ]/,
};

/** Blanks out comments, keeping line numbers and string contents. `css` has no line comments. */
export function stripComments(text: string, css = false): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    const n = text[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') out += text[++i] ?? '';
      else if (c === quote || (c === '\n' && quote !== '`')) quote = null;
      continue;
    }
    if (c === '/' && n === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end < 0 ? text.length : end + 2;
      out += text.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop - 1;
      continue;
    }
    if (!css && c === '/' && n === '/') {
      const end = text.indexOf('\n', i);
      const stop = end < 0 ? text.length : end;
      out += ' '.repeat(stop - i);
      i = stop - 1;
      continue;
    }
    if (!css && (c === '"' || c === "'" || c === '`')) quote = c;
    out += c;
  }
  return out;
}

const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;

function suggestKey(file: string, text: string): string | undefined {
  const words = text.match(/[A-Za-z][A-Za-z0-9]*/g)?.slice(0, 4);
  if (!words?.length) return undefined;
  const base = file.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, '');
  const ns = base.charAt(0).toLowerCase() + base.slice(1);
  const key = words.map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join('');
  return `${ns}.${key}`;
}

/** Source files under `dir` (node_modules, dot folders and test files skipped). */
function walk(dir: string, exts: string[], out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    // A broken link (Capacitor's ios/App/CapApp-SPM/symlinks) or an unreadable entry is skipped; linked folders are not followed (loops).
    let st;
    try {
      st = lstatSync(p).isSymbolicLink() ? statSync(p) : lstatSync(p);
      if (st.isDirectory() && lstatSync(p).isSymbolicLink()) continue;
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (f !== 'node_modules' && !f.startsWith('.')) walk(p, exts, out);
    } else if (exts.some((e) => f.endsWith(e)) && !/\.(test|spec)\.[cm]?[tj]sx?$/.test(f) && !f.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

/** What an audit needs. `auditApp` fills it from a loaded app; without a config, give only `root`. */
export type AuditInput = {
  root: string;
  /** Folders, extensions, ignored paths, translate functions. */
  audit?: AppConfig['audit'];
  /** Paths skipped besides `audit.ignore` (catalog folder, generated files). */
  skip?: string[];
  /** Language the app is written in; picks the script for string literals. Default `ko`. */
  keySource?: string;
  /** A right-to-left language is registered: report physical CSS directions. */
  rtl?: boolean;
  /** Source catalog keys, for `unused-key`. */
  keys?: Array<{ ns: string; key: string }>;
};

/** Every key of the key source as `ns:key`, plural groups once. */
function sourceKeys(app: LoadedApp): Array<{ ns: string; key: string }> {
  const out: Array<{ ns: string; key: string }> = [];
  for (const ns of app.namespaces) {
    const tree = app.readNs(app.rawRegistry.keySource, ns) ?? {};
    for (const key of new Set([...flattenTree(tree).keys()].map((k) => k.replace(PLURAL_SUFFIX, '')))) out.push({ ns, key });
  }
  return out;
}

const hasWord = (s: string) => /\p{L}{2,}/u.test(s);

export function auditApp(app: LoadedApp): AuditResult {
  const { config, registry, root } = app;
  const generated = Object.values(config.generated ?? {}).filter((p): p is string => typeof p === 'string');
  return auditSources({
    root,
    audit: config.audit,
    skip: [config.catalogs, ...generated],
    keySource: app.rawRegistry.keySource,
    rtl: registry.locales.some((l) => l.direction === 'rtl'),
    keys: sourceKeys(app),
  });
}

/** Text-carrying ARIA attributes; the others hold tokens (`polite`, `true`) or element ids. */
const TEXT_ATTRS = 'placeholder|title|alt|label|aria-(?:label|description|placeholder|roledescription|valuetext)';

export function auditSources(input: AuditInput): AuditResult {
  const { root, audit, rtl = false, keys = [] } = input;
  const dirs = audit?.dirs ?? ['src'];
  const exts = audit?.extensions ?? DEFAULT_EXTENSIONS;
  const skip = [...(input.skip ?? []), ...(audit?.ignore ?? [])].map((p) => p.replace(/^\.\//, '').split(/[\\/]/).join(sep));
  const files = dirs
    .flatMap((d) => walk(join(root, d), exts))
    .map((abs) => ({ abs, rel: relative(root, abs) }))
    .filter(({ rel }) => !skip.some((s) => rel === s || rel.startsWith(s + sep)))
    .sort((a, b) => a.rel.localeCompare(b.rel));

  const script = SOURCE_SCRIPTS[(input.keySource ?? 'ko').split('-')[0]!];
  const fns = (audit?.functions ?? ['t']).map((f) => f.replace(/[.$]/g, '\\$&')).join('|');
  const callRe = new RegExp(`(?:^|[^\\w.$])(${fns})\\(\\s*`, 'g');

  const findings: AuditFinding[] = [];
  const seen = new Set<string>();
  const texts: string[] = [];
  const dynamicPrefixes: string[] = [];

  for (const { abs, rel } of files) {
    const original = readFileSync(abs, 'utf8');
    const isCss = CSS.test(rel);
    const code = stripComments(original, isCss);
    texts.push(code);
    const lines = original.split('\n');
    const ignored = (line: number) => lines[line - 1]!.includes('i18n-ignore') || (line > 1 && lines[line - 2]!.includes('i18n-ignore-next-line'));
    const add = (kind: AuditKind, index: number, text: string, suggest?: string) => {
      const line = lineAt(code, index);
      const id = `${kind}|${rel}|${line}|${text}`;
      if (ignored(line) || seen.has(id)) return;
      seen.add(id);
      findings.push({ kind, file: rel, line, text, ...(suggest ? { suggest } : {}), _i: index } as AuditFinding);
    };

    if (JSX.test(rel)) {
      for (const m of code.matchAll(/(?<![=\-])>([^<>{}]+)</g)) {
        const raw = m[1]!;
        const text = raw.trim();
        if (!hasWord(text) || /[=;&|]|^[,)]/.test(text)) continue;
        add('hardcoded', m.index! + 1 + raw.indexOf(text), text, suggestKey(rel, text));
      }
      for (const m of code.matchAll(new RegExp(`(?<![\\w-])(${TEXT_ATTRS})\\s*=\\s*(["'])((?:(?!\\2)[^\\n])*)\\2`, 'g'))) {
        if (hasWord(m[3]!)) add('hardcoded', m.index!, m[3]!, suggestKey(rel, m[3]!));
      }
    }
    // Start of every literal that is a translate call's key: `t('홈')` in an app whose keys are sentences.
    const keyLiterals = new Set<number>();
    if (!isCss) {
      for (const m of code.matchAll(callRe)) {
        const at = m.index! + m[0].length;
        if (code[at] === "'" || code[at] === '"' || code[at] === '`') keyLiterals.add(at);
      }
    }
    if (script && !isCss) {
      for (const m of code.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
        if (keyLiterals.has(m.index!) && !(m[1] === '`' && m[2]!.includes('${'))) continue;
        if (script.test(m[2]!)) add('hardcoded', m.index!, m[2]!);
      }
    }
    if (!isCss) {
      for (const m of code.matchAll(callRe)) {
        const at = m.index! + m[0].length;
        const first = code[at];
        if (first === "'" || first === '"' || first === ')') continue;
        if (first === '`') {
          const end = code.indexOf('`', at + 1);
          const body = code.slice(at + 1, end < 0 ? undefined : end);
          if (!body.includes('${')) continue;
          dynamicPrefixes.push(body.slice(0, body.indexOf('${')));
          add('dynamic-key', at, `${m[1]}(\`${body}\`)`);
        } else {
          const arg = /^[^,)\n]*/.exec(code.slice(at))![0].trim();
          add('dynamic-key', at, `${m[1]}(${arg})`);
        }
      }
    }
    if (!isCss) {
      // Formatting that ignores the app's language: toLocale*String() and Intl without a locale use the
      // device's, so an English UI on a Korean phone shows Korean dates. A currency symbol glued to a number
      // puts it on the wrong side or with the wrong separators in other languages.
      for (const m of code.matchAll(/\.toLocale(?:Date|Time)?String\(\s*\)/g)) add('locale-format', m.index! + 1, m[0].slice(1), 'formatDateTime(value, formatLocale, options, timeZone), or pass the locale');
      for (const m of code.matchAll(/\bnew\s+Intl\.(?:NumberFormat|DateTimeFormat|RelativeTimeFormat|PluralRules|ListFormat|DisplayNames)\(\s*(?:\)|undefined\b|\[\s*\])/g)) add('locale-format', m.index!, m[0], 'pass the app locale as the first argument');
      for (const re of [/(["'`])[$€£¥₩]\1\s*\+/g, /\+\s*(["'`])\s*(?:[€£¥₩$]|원|円|元)\s*\1/g, /[$€£¥₩]\$\{/g, /\}(?:원|円|元)/g]) {
        for (const m of code.matchAll(re)) add('locale-format', m.index!, m[0], 'formatMoney(minorUnits, formatLocale, currency)');
      }
    }
    if (rtl) {
      const pats = isCss
        ? [/\b(?:margin|padding|border)-(?:left|right)\b/g, /\btext-align\s*:\s*(?:left|right)\b/g, /\bfloat\s*:\s*(?:left|right)\b/g]
        : [/\b(?:margin|padding|border)(?:Left|Right)\b/g, /\btextAlign\s*:\s*(['"])(?:left|right)\1/g, /\bfloat\s*:\s*(['"])(?:left|right)\1/g];
      for (const re of pats) for (const m of code.matchAll(re)) add('rtl-css', m.index!, m[0]);
      if (!isCss) {
        for (const m of code.matchAll(/\bclass(?:Name)?\s*=\s*(["'`])([^"'`]*)\1/g)) {
          let offset = m.index! + m[0].indexOf(m[2]!);
          for (const token of m[2]!.split(/(\s+)/)) {
            if (/^(?:[a-z0-9]+:)*(?:-?m[lr]-|p[lr]-|left-|right-|border-[lr](?:-|$)|rounded-[lr](?:-|$)|text-(?:left|right)$|float-(?:left|right)$)/.test(token)) {
              add('rtl-css', offset, token);
            }
            offset += token.length;
          }
        }
      }
    }
  }

  const corpus = texts.join('\n');
  const quoted = (k: string) => ["'", '"', '`'].some((q) => corpus.includes(`${q}${k}${q}`));
  for (const { ns, key } of keys) {
    const maybe = dynamicPrefixes.some((p) => p && (key.startsWith(p) || `${ns}:${key}`.startsWith(p)));
    if (!quoted(key) && !quoted(`${ns}:${key}`) && !maybe) findings.push({ kind: 'unused-key', file: '', line: 0, text: ns ? `${ns}:${key}` : key });
  }

  findings.sort((a, b) => {
    const k = KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
    if (k) return k;
    if (a.file !== b.file) return a.file.localeCompare(b.file);
    if (a.line !== b.line) return a.line - b.line;
    return ((a as { _i?: number })._i ?? 0) - ((b as { _i?: number })._i ?? 0);
  });
  for (const f of findings) delete (f as { _i?: number })._i;
  return { findings, files: files.length, blocking: findings.filter((f) => f.kind === 'hardcoded').length };
}

const TITLES: Record<AuditKind, string> = {
  hardcoded: 'Hard-coded text',
  'dynamic-key': 'Dynamic keys',
  'unused-key': 'Unused keys',
  'rtl-css': 'Physical CSS directions',
  'locale-format': 'Dates, numbers and money formatted without the app locale',
};
const HINTS: Record<AuditKind, string> = {
  hardcoded: 'move to the source catalog and call t(); add i18n-ignore for brand names or internal text',
  'dynamic-key': 'the check cannot see these keys: confirm every possible key exists in the source catalog',
  'unused-key': 'not referenced as a literal anywhere scanned: delete only after confirming no other code builds it',
  'rtl-css': 'a right-to-left language is registered: prefer margin-inline-start, text-align: start, Tailwind ms-/me-/ps-/pe-',
  'locale-format': 'these follow the device, not the language the app shows; pass the app\'s formatLocale (resolveLocaleSettings) to Intl, formatDateTime or formatMoney',
};

export function formatAudit(r: AuditResult, app?: string): string {
  const out: string[] = [`${app ? `${app}: ` : ''}audited ${r.files} files`];
  for (const kind of KIND_ORDER) {
    const list = r.findings.filter((f) => f.kind === kind);
    if (!list.length) continue;
    out.push('', `${TITLES[kind]} (${list.length}) — ${HINTS[kind]}`);
    for (const f of list) {
      const where = f.file ? `${f.file}:${f.line}  ` : '';
      out.push(`  ${where}"${f.text}"${f.suggest ? `  → ${f.suggest}` : ''}`);
    }
  }
  if (!r.findings.length) out.push('nothing to report');
  return out.join('\n');
}
