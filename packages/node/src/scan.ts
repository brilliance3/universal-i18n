/**
 * Zero-configuration, read-only localization audit for an app that has no `universal-i18n.config.json`.
 * It finds the translation files, guesses the base language and says why, and applies the same rules as
 * `check` (missing keys, placeholders, plural forms, empty values, foreign script) plus broken characters,
 * long translations that may not fit, and right-to-left readiness; `audit` supplies hard-coded text and
 * unused keys. Every guess carries a confidence. Nothing is written: the report is the only output.
 *
 * Detected layouts: `<dir>/<lang>.json`, `<dir>/<lang>/<ns>.json` and `<dir>/<ns>.<lang>.json`, where
 * `<lang>` is a language tag that `Intl.DisplayNames` knows. Sibling folders with the same layout and
 * disjoint languages (`bundled/`, `remote/`) are one catalog in parts.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { analyzeNamespace, directionOf, flattenTree, pluralCategories, type InterpolationStyle, type Tree } from '@universal-i18n/core';
import { auditSources, stripComments, type AuditResult } from './audit';
import { toolVersion } from './report';

export const SCAN_REPORT_SCHEMA_VERSION = '1.0';
export type Confidence = 'high' | 'medium' | 'low';
export type ScanLayout = 'file-per-language' | 'folders' | 'flat';
export type ScanFindingKind = 'missing' | 'empty' | 'extra-key' | 'placeholder' | 'plural' | 'script' | 'broken-text' | 'long-text' | 'plural-candidate';

export type ScanFinding = { kind: ScanFindingKind; locale: string | null; file: string | null; key: string | null; message: string; severity: 'error' | 'warning' | 'info'; confidence: Confidence };
export type ScanLanguage = {
  tag: string;
  /** Folder part the files came from (`bundled`, `remote`), or null for a one-part catalog. */
  part: string | null;
  direction: 'ltr' | 'rtl';
  /** From a registry next to the catalogs; `unknown` without one. */
  status: string;
  shipped: boolean;
  reviewStatus: string;
  files: number;
  keys: number;
  translated: number;
  missing: number;
  /** Percent of the base keys present; null when the base has no keys (never 100 by default). */
  completion: number | null;
  problems: number;
  broken: number;
  sameAsBase: number;
  longer: number;
  criticalMissing: null;
};
export type ScanReport = {
  schemaVersion: string;
  kind: 'universal-i18n.scan';
  producer: { toolId: 'universal-i18n'; version: string };
  mode: 'zero-config';
  readOnly: true;
  targetCommit: string | null;
  status: 'pass' | 'fail' | 'unknown';
  errors: string[];
  catalogs: Array<{ dir: string; parts: string[]; layout: ScanLayout; languages: string[]; namespaces: string[]; keys: number; confidence: Confidence; evidence: string[]; analysed: boolean }>;
  baseLanguage: { tag: string | null; confidence: Confidence; evidence: string[]; alternatives: string[] };
  interpolation: { style: InterpolationStyle; icu: number; confidence: Confidence };
  plurals: { style: 'suffix' | 'icu' | 'mixed' | 'none'; keys: number; candidates: number };
  coverage: ScanLanguage[];
  findings: ScanFinding[];
  audit: AuditResult & { sources: string[]; unusedConfidence: Confidence; dataText: { count: number; files: Array<{ file: string; count: number }>; confidence: Confidence } };
  rtl: { languages: string[]; handlesDirection: boolean | null; evidence: string[]; physicalCss: number; confidence: Confidence };
  otherResources: string[];
  thresholds: { longText: { ratio: number; minExtra: number } };
  limitations: string[];
  generatedAt: string;
  contentDigest: string;
};
export type ScanOptions = { root: string; catalogs?: string; source?: string; sources?: string[]; now?: Date };

/** Folders that never hold an app's own catalogs (builds, dependencies, native projects, tests). */
const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', 'Pods', 'android', 'ios', 'www', 'public', 'tests', 'test', '__tests__', '__fixtures__', 'fixtures', 'e2e', 'playwright-report', 'test-results', 'tmp', 'temp']);
const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/;
const MAX_FILES = 20_000;
const MAX_JSON = 5 * 1024 * 1024;
const LONG = { ratio: 1.4, minExtra: 6 };

const names = new Intl.DisplayNames(['en'], { type: 'language' });
/** A language tag Intl knows (`en`, `pt-BR`, `zh-Hans`, `pt_BR`), canonical form; null otherwise (`ui`, `common`). */
export function languageTag(s: string): string | null {
  const t = s.replace(/_/g, '-');
  if (!/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(t)) return null;
  try {
    const c = Intl.getCanonicalLocales(t)[0]!;
    const n = names.of(c);
    return n && n.toLowerCase() !== c.toLowerCase() ? c : null;
  } catch {
    return null;
  }
}

type Walked = { dirs: string[]; json: string[]; code: string[]; native: string[]; truncated: boolean };
function walk(root: string): Walked {
  const out: Walked = { dirs: [], json: [], code: [], native: [], truncated: false };
  let n = 0;
  const go = (d: string) => {
    let entries: string[];
    try {
      entries = readdirSync(d);
    } catch {
      return;
    }
    for (const f of entries.sort()) {
      if (++n > MAX_FILES) {
        out.truncated = true;
        return;
      }
      const p = join(d, f);
      let st;
      try {
        // Linked folders are not followed (loops, other trees); a broken link is skipped.
        if (lstatSync(p).isSymbolicLink() && statSync(p).isDirectory()) continue;
        st = statSync(p);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (f.startsWith('.')) continue;
        if (SKIP.has(f)) {
          out.dirs.push(p);
          if ((f === 'android' || f === 'ios') && out.native.length < 50) nativeIn(p, out.native);
          continue;
        }
        go(p);
      } else if (f.endsWith('.json') && st.size <= MAX_JSON) out.json.push(p);
      else if (CODE.test(f) && !/\.(test|spec)\.[cm]?[jt]sx?$/.test(f) && !f.endsWith('.d.ts')) out.code.push(p);
    }
  };
  go(root);
  return out;
}
/** Android `values-*` and iOS `*.lproj` folders: listed, not analysed. */
function nativeIn(d: string, out: string[], depth = 0) {
  if (depth > 6 || out.length >= 50) return;
  let entries: string[];
  try {
    entries = readdirSync(d);
  } catch {
    return;
  }
  for (const f of entries.sort()) {
    const p = join(d, f);
    try {
      if (!statSync(p).isDirectory() || f === 'build' || f === 'Pods' || f.startsWith('.')) continue;
    } catch {
      continue;
    }
    if (/^values(?:-[a-z]{2,3}(?:-r[A-Z]{2})?|-b\+.+)?$/.test(f) && existsSync(join(p, 'strings.xml'))) out.push(join(p, 'strings.xml'));
    else if (/\.lproj$/.test(f)) out.push(p);
    else nativeIn(p, out, depth + 1);
  }
}

type Part = { name: string | null; dir: string; languages: Map<string, Map<string, string>> };
type CatalogSet = { dir: string; layout: ScanLayout; parts: Part[]; evidence: string[] };

const readJson = (p: string): unknown => {
  try {
    return JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return undefined;
  }
};
const isObject = (v: unknown): v is Tree => !!v && typeof v === 'object' && !Array.isArray(v);
const hasText = (v: unknown) => isObject(v) && flattenTree(v).size > 0;
/** Folder names that say "translations": a catalog with one language is accepted under them. */
const CATALOG_DIR = /^(?:locales?|i18n|l10n|lang|langs|languages|translations?|messages|catalogs?|strings|dictionaries)$/i;

function detect(root: string, json: string[], only?: string): CatalogSet[] {
  const by = new Map<string, Part & { layout: ScanLayout }>();
  const put = (key: string, layout: ScanLayout, dir: string, tag: string, ns: string, file: string) => {
    let s = by.get(key);
    if (!s) by.set(key, (s = { name: null, dir, layout, languages: new Map() }));
    if (!s.languages.has(tag)) s.languages.set(tag, new Map());
    s.languages.get(tag)!.set(ns, file);
  };
  for (const f of json) {
    const rel = relative(root, f);
    if (only && !(rel === only || rel.startsWith(only.replace(/\/$/, '') + sep))) continue;
    const stem = basename(f, '.json');
    const d = dirname(f);
    const direct = languageTag(stem);
    const folder = languageTag(basename(d));
    const dotted = /^([^.]+)\.([^.]+)$/.exec(stem);
    if (direct) put(`L|${d}`, 'file-per-language', d, direct, '', f);
    else if (folder) put(`F|${dirname(d)}`, 'folders', dirname(d), folder, stem, f);
    else if (dotted && languageTag(dotted[2]!)) put(`D|${d}`, 'flat', d, languageTag(dotted[2]!)!, dotted[1]!, f);
  }
  // Keep JSON objects (an empty file is a language not translated yet); some file of the set must hold text.
  // A set needs two languages, or one under a folder named like a catalog (locales/, i18n/…), or the caller's folder.
  const parts: Array<Part & { layout: ScanLayout }> = [];
  for (const s of by.values()) {
    for (const [tag, files] of s.languages) {
      for (const [ns, file] of files) if (!isObject(readJson(file))) files.delete(ns);
      if (!files.size) s.languages.delete(tag);
    }
    if (s.languages.size) parts.push(s);
  }
  const named = (s: Part) => CATALOG_DIR.test(basename(s.dir)) || CATALOG_DIR.test(basename(dirname(s.dir)));
  // Sibling folders with the same layout, disjoint languages and shared namespaces are one catalog (bundled/ + remote/).
  const sets: CatalogSet[] = [];
  const used = new Set<Part>();
  for (const p of parts.sort((a, b) => a.dir.localeCompare(b.dir))) {
    if (used.has(p)) continue;
    used.add(p);
    const nsOf = (x: Part) => new Set([...x.languages.values()].flatMap((m) => [...m.keys()]));
    const mates = parts.filter((q) => !used.has(q) && q.layout === p.layout && dirname(q.dir) === dirname(p.dir) && [...q.languages.keys()].every((t) => !p.languages.has(t)) && [...nsOf(q)].some((n) => nsOf(p).has(n)));
    const group = [p, ...mates];
    for (const q of mates) used.add(q);
    // Some part holds text; two languages in all, or one under a folder named like a catalog (locales/, i18n/…), or the caller's folder.
    const count = group.reduce((n, q) => n + q.languages.size, 0);
    const text = group.some((q) => [...q.languages.values()].some((m) => [...m.values()].some((f) => hasText(readJson(f)))));
    if (!text || count < (only || group.some(named) ? 1 : 2)) continue;
    if (group.length > 1) for (const q of group) q.name = basename(q.dir);
    sets.push({ dir: group.length > 1 ? dirname(p.dir) : p.dir, layout: p.layout, parts: group, evidence: [] });
  }
  return sets;
}

const langs = (s: CatalogSet) => s.parts.flatMap((p) => [...p.languages.keys()]);
const filesOf = (s: CatalogSet, tag: string) => s.parts.find((p) => p.languages.has(tag))?.languages.get(tag) ?? new Map<string, string>();
const keysOf = (s: CatalogSet, tag: string) => {
  const out = new Set<string>();
  for (const [ns, f] of filesOf(s, tag)) for (const k of flattenTree((readJson(f) as Tree) ?? {}).keys()) out.add(`${ns}:${k.replace(/_(?:zero|one|two|few|many|other)$/, '')}`);
  return out;
};

type Registry = { keySource?: string; locales?: Array<{ tag: string; tier?: string; status?: string; reviewStatus?: string }> };
/** A universal-i18n style `registry.json` in the catalog folder or the one above it. */
function nearRegistry(set: CatalogSet, root: string): { file: string; reg: Registry } | null {
  for (const d of [set.dir, dirname(set.dir)]) {
    if (!relative(root, d).split(sep).every((x) => x !== '..')) continue;
    const f = join(d, 'registry.json');
    const r = existsSync(f) ? (readJson(f) as Registry) : null;
    if (r && typeof r.keySource === 'string' && Array.isArray(r.locales)) return { file: relative(root, f), reg: r };
  }
  return null;
}

/** The base language and why; several weak signals are reported as such, never as certainty. */
function baseLanguage(set: CatalogSet, root: string, code: Array<{ rel: string; text: string }>, source: string | undefined, reg: { file: string; reg: Registry } | null, configKeySource: string | null) {
  const tags = langs(set);
  const score = new Map(tags.map((t) => [t, 0]));
  const why = new Map<string, string[]>(tags.map((t) => [t, []]));
  const add = (t: string, n: number, e: string) => {
    if (!score.has(t)) return;
    score.set(t, score.get(t)! + n);
    why.get(t)!.push(e);
  };
  if (source) {
    const t = languageTag(source);
    if (t && score.has(t)) return { tag: t, confidence: 'high' as Confidence, evidence: [`given with --source ${source}`], alternatives: [] };
  }
  if (reg?.reg.keySource) add(languageTag(reg.reg.keySource) ?? reg.reg.keySource, 3, `${reg.file}: keySource "${reg.reg.keySource}"`);
  if (configKeySource && !reg) add(configKeySource, 3, `universal-i18n.config.json registry: keySource "${configKeySource}"`);
  // Code: a catalog imported statically (others lazily), or named as the fallback / default language.
  for (const t of tags) {
    const file = [...filesOf(set, t).values()][0];
    if (!file) continue;
    const name = set.layout === 'folders' ? `/${basename(dirname(file))}/` : set.layout === 'flat' ? `.${t}.json` : `/${t}.json`;
    const hit = code.find((c) => new RegExp(`^\\s*import\\s+\\w+\\s+from\\s+['"][^'"]*${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}`, 'm').test(c.text));
    if (hit) add(t, 2, `${hit.rel}: imports the ${t} catalog statically`);
  }
  const fb = /\b(fallbackLng|fallbackLocale|defaultLocale|defaultLanguage|sourceLocale|sourceLanguage|baseLocale|FALLBACK_LOCALE|DEFAULT_LOCALE)\b\s*[:=]\s*\[?\s*['"]([A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*)['"]/g;
  const seenFb = new Set<string>();
  for (const c of code) {
    for (const m of c.text.matchAll(fb)) {
      const t = languageTag(m[2]!);
      if (t && !seenFb.has(t)) {
        seenFb.add(t);
        add(t, 2, `${c.rel}: ${m[1]} "${m[2]}"`);
      }
    }
  }
  // Catalogs: the one every other is measured against tends to be the fullest.
  const sizes = tags.map((t) => [t, keysOf(set, t).size] as const).sort((a, b) => b[1] - a[1]);
  if (sizes.length > 1 && sizes[0]![1] > sizes[1]![1]) add(sizes[0]![0], 1, `the fullest catalog (${sizes[0]![1]} keys; next ${sizes[1]![1]})`);
  // Keys written as sentences of one language (Korean sentences as keys).
  for (const t of tags) {
    const script = t === 'ko' ? /[가-힣]/ : t === 'ja' ? /[぀-ヿ]/ : t.startsWith('zh') ? /[一-鿿]/ : null;
    if (!script) continue;
    const keys = [...keysOf(set, t)];
    if (keys.length && keys.filter((k) => script.test(k)).length / keys.length > 0.5) add(t, 2, `most keys are ${t} sentences`);
  }
  const ranked = [...score].sort((a, b) => b[1] - a[1] || (a[0] === 'en' ? -1 : b[0] === 'en' ? 1 : a[0].localeCompare(b[0])));
  const [top, next] = ranked;
  if (!top) return { tag: null, confidence: 'low' as Confidence, evidence: ['no language found'], alternatives: [] };
  const margin = top[1] - (next?.[1] ?? 0);
  const confidence: Confidence = top[1] >= 3 && margin >= 2 ? 'high' : top[1] >= 2 && margin >= 1 ? 'medium' : 'low';
  const evidence = why.get(top[0])!.length ? why.get(top[0])! : ['no signal: chosen because it is English or first in order; pass --source to decide'];
  return { tag: top[0], confidence, evidence, alternatives: ranked.slice(1).filter((r) => r[1] > 0 && r[1] >= top[1] - 1).map((r) => r[0]) };
}

const ICU = /\{\s*\w+\s*,\s*(plural|selectordinal)\s*,/;
const ICU_ANY = /\{\s*\w+\s*,\s*(?:plural|select|selectordinal)\s*,/;
/** Mojibake (UTF-8 read as Latin-1/Windows-1252), the replacement character, control characters, lone surrogates. */
const BROKEN: Array<[RegExp, string]> = [
  [/\uFFFD/, 'replacement character (U+FFFD): the text was decoded with the wrong encoding'],
  // Only shapes that real text does not make: Ã/Â before a Latin-1 symbol, â€ (from ’ “ ” –), or a Korean/CJK
  // lead byte (ê ë ì í …) before two continuation bytes. Czech "íž" or French "â" alone are real letters.
  [/[ÃÂ][\u0080-\u00BF]|â€|[ãäåæçèéêëìíî][\u0080-\u00BF\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u2039\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u203A]{2}/, 'looks like UTF-8 read as Latin-1 (mojibake)'],
  [/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/, 'control character'],
  [/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/, 'broken surrogate pair'],
  [/.\uFEFF/, 'byte order mark inside the text'],
];
const wide = (cp: number) => (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) || cp >= 0x20000;
/** Display width without placeholders: CJK and Hangul count two columns. */
function width(s: string): number {
  let w = 0;
  for (const ch of s.replace(/\{\{[^}]*\}\}|\{[^{}]*\}|<[^>]+>/g, '')) w += wide(ch.codePointAt(0)!) ? 2 : 1;
  return w;
}

/** The key a `check` message names. */
const keyIn = (m: string) => /(?:missing key|missing plural|empty|extra key|interpolation in|text in|placeholders|: ) ?(\S+?)(?: is plural| \[|$)/.exec(m.slice(m.indexOf(': ') + 2))?.[1] ?? null;

function kindOf(msg: string): ScanFindingKind {
  if (/: missing plural /.test(msg) || /is plural but source is not/.test(msg)) return 'plural';
  if (/: missing key /.test(msg)) return 'missing';
  if (/: empty /.test(msg)) return 'empty';
  if (/: extra key /.test(msg)) return 'extra-key';
  if (/placeholders|double-brace/.test(msg)) return 'placeholder';
  return 'script';
}

function gitCommit(root: string): string | null {
  try {
    const c = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000 }).trim();
    return /^[0-9a-f]{40,64}$/.test(c) ? c : null;
  } catch {
    return null;
  }
}

export function scanApp(opts: ScanOptions): ScanReport {
  const root = opts.root;
  const w = walk(root);
  const limitations: string[] = ['read-only: no file of the app was written', 'screens and devices were not run; long-text findings are candidates for a screen check, not layout results'];
  if (w.truncated) limitations.push(`stopped after ${MAX_FILES} files: the rest of the tree was not read`);
  const sets = detect(root, w.json, opts.catalogs?.replace(/^\.\//, ''));
  const sourceDirs = opts.sources?.length ? opts.sources : ['src', 'app', 'apps', 'packages', 'lib', 'components', 'pages', 'screens', 'functions'].filter((d) => existsSync(join(root, d)));
  const codeFiles = w.code.filter((f) => !sets.some((s) => f.startsWith(s.dir + sep)));
  const code = codeFiles.map((f) => ({ rel: relative(root, f), text: stripComments(readFileSync(f, 'utf8')) }));
  let configKeySource: string | null = null;
  if (existsSync(join(root, 'universal-i18n.config.json'))) {
    limitations.push('the app has universal-i18n.config.json: `check` and `audit` with it are the gate; this scan is a second opinion');
    const c = readJson(join(root, 'universal-i18n.config.json')) as { registry?: string } | undefined;
    const r = c?.registry ? (readJson(join(root, c.registry)) as Registry | undefined) : undefined;
    if (r?.keySource) configKeySource = languageTag(r.keySource);
  }

  const ranked = sets.map((s) => ({ s, size: langs(s).length * Math.max(1, ...langs(s).map((t) => keysOf(s, t).size)) })).sort((a, b) => b.size - a.size);
  const main = ranked[0]?.s ?? null;
  const reg = main ? nearRegistry(main, root) : null;
  const base = main ? baseLanguage(main, root, code, opts.source, reg, configKeySource) : { tag: null, confidence: 'low' as Confidence, evidence: ['no translation files found'], alternatives: [] };
  const baseTag = base.tag;

  const findings: ScanFinding[] = [];
  const errors: string[] = [];
  const coverage: ScanLanguage[] = [];
  let style: InterpolationStyle = 'single';
  let icu = 0;
  let suffixPlurals = 0;
  let icuPlurals = 0;
  let candidates = 0;
  let styleConfidence: Confidence = 'low';
  const catalogs: ScanReport['catalogs'] = [];

  for (const { s } of ranked) {
    const tags = langs(s);
    const namespaces = [...new Set(tags.flatMap((t) => [...filesOf(s, t).keys()]))].sort();
    const baseKeys = baseTag && s === main ? keysOf(s, baseTag) : keysOf(s, tags.slice().sort((a, b) => keysOf(s, b).size - keysOf(s, a).size)[0]!);
    // An empty language is untranslated, not a sign of a wrong guess: only languages with keys count.
    const overlaps = tags.filter((t) => keysOf(s, t).size > 0).map((t) => {
      const k = keysOf(s, t);
      const both = [...k].filter((x) => baseKeys.has(x)).length;
      return baseKeys.size ? both / baseKeys.size : 0;
    });
    const low = overlaps.filter((o) => o < 0.5).length;
    const evidence0: string[] = [];
    const confidence: Confidence = tags.length >= 2 && !low ? 'high' : tags.length >= 2 && low < overlaps.length / 2 ? 'medium' : 'low';
    if (tags.length === 1) evidence0.push(`one language only; accepted because the folder is named ${basename(s.dir)}`);
    const evidence = [...evidence0, `${tags.length} language(s) named by ${s.layout === 'folders' ? 'folder' : 'file'}: ${tags.join(', ')}`];
    if (s.parts.length > 1) evidence.push(`sibling folders with the same layout and different languages: ${s.parts.map((p) => p.name).join(', ')}`);
    if (low) evidence.push(`${low} language(s) share less than half of the base keys`);
    catalogs.push({ dir: relative(root, s.dir) || '.', parts: s.parts.map((p) => p.name ?? '.'), layout: s.layout, languages: tags, namespaces: namespaces.map((n) => n || '(file)'), keys: baseKeys.size, confidence, evidence, analysed: s === main });
  }
  if (sets.length > 1) limitations.push(`${sets.length} catalog sets found; only the largest (${catalogs[0]!.dir}) is analysed`);

  if (main && baseTag) {
    const baseFiles = filesOf(main, baseTag);
    const trees = new Map([...baseFiles].map(([ns, f]) => [ns, (readJson(f) as Tree) ?? {}]));
    const values = [...trees.values()].flatMap((t) => [...flattenTree(t).values()]);
    const dbl = values.filter((v) => /\{\{\s*\w+/.test(v)).length;
    const sgl = values.filter((v) => /(^|[^{])\{\w+\}(?!\})/.test(v)).length;
    icu = values.filter((v) => ICU_ANY.test(v)).length;
    style = dbl > sgl ? 'double' : 'single';
    styleConfidence = dbl + sgl === 0 ? 'low' : Math.min(dbl, sgl) === 0 ? 'high' : 'medium';
    const vopts = { interpolation: style };
    const regBy = new Map((reg?.reg.locales ?? []).map((l) => [languageTag(l.tag) ?? l.tag, l]));
    const rel = (f: string) => relative(root, f);
    // Plural style of the base, and counted sentences without plural forms.
    for (const [ns, t] of trees) {
      for (const [k, v] of flattenTree(t)) {
        if (/_other$/.test(k)) suffixPlurals++;
        if (ICU.test(v)) icuPlurals++;
        else if (!/_(?:zero|one|two|few|many|other)$/.test(k) && /\{\{?\s*(n|count|num|number|total|qty|quantity|amount)\s*\}?\}/i.test(v) && pluralCategories(baseTag).includes('one')) {
          candidates++;
          if (candidates <= 10) findings.push({ kind: 'plural-candidate', locale: baseTag, file: rel(baseFiles.get(ns)!), key: k, message: `"${v.slice(0, 80)}" counts something without plural forms: 1 and 2 may need different words`, severity: 'info', confidence: 'low' });
        }
      }
    }
    for (const tag of langs(main)) {
      const files = filesOf(main, tag);
      const part = main.parts.find((p) => p.languages.has(tag))!.name;
      const r = regBy.get(tag);
      let total = 0;
      let missing = 0;
      let problems = 0;
      let broken = 0;
      let same = 0;
      let longer = 0;
      for (const [ns, baseTree] of trees) {
        const file = files.get(ns);
        const tgt = file ? (readJson(file) as Tree | undefined) : undefined;
        const label = ns || '*';
        const a0 = analyzeNamespace(tag, label, baseTree, tgt ?? {}, vopts);
        // One file per language: messages say `de: …`, not `de/*: …`.
        const fix = (m: string) => (ns ? m : m.replace(`${tag}/*:`, `${tag}:`));
        const a = { ...a0, errors: a0.errors.map(fix), missing: a0.missing.map(fix) };
        total += a.total;
        missing += a.missingKeys;
        const where = file ? rel(file) : `${rel(main.dir)}${ns ? ` (${ns})` : ''}`;
        if (tag !== baseTag) {
          for (const m of [...a.errors, ...a.missing]) {
            const kind = kindOf(m);
            if (kind !== 'missing') problems++;
            errors.push(m);
            if (findings.filter((f) => f.locale === tag && f.kind === kind).length < 20) findings.push({ kind, locale: tag, file: where, key: keyIn(m), message: m, severity: 'error', confidence: 'high' });
          }
          if (!file) continue;
        }
        const tv = flattenTree(tgt ?? {});
        const bv = flattenTree(baseTree);
        for (const [k, v] of tv) {
          for (const [re, why] of BROKEN) {
            if (!re.test(v)) continue;
            broken++;
            errors.push(`${ns ? `${tag}/${ns}` : tag}: broken text in ${k} (${why})`);
            if (findings.filter((f) => f.locale === tag && f.kind === 'broken-text').length < 20) findings.push({ kind: 'broken-text', locale: tag, file: where, key: k, message: why, severity: 'error', confidence: why.startsWith('looks like') ? 'medium' : 'high' });
            break;
          }
          if (/\?{3,}/.test(v) && !/\?{3,}/.test(bv.get(k) ?? '') && tag !== baseTag) {
            broken++;
            errors.push(`${ns ? `${tag}/${ns}` : tag}: broken text in ${k} (question marks where characters were lost)`);
            findings.push({ kind: 'broken-text', locale: tag, file: where, key: k, message: 'question marks where characters were lost in an encoding step', severity: 'error', confidence: 'medium' });
          }
          if (tag === baseTag) continue;
          const b = bv.get(k);
          if (b === undefined) continue;
          if (v === b && /\p{L}{3,}/u.test(b) && width(b) > 3) same++;
          const [wb, wt] = [width(b), width(v)];
          if (wb > 0 && wt > wb * LONG.ratio && wt - wb >= LONG.minExtra) {
            longer++;
            if (findings.filter((f) => f.locale === tag && f.kind === 'long-text').length < 10) findings.push({ kind: 'long-text', locale: tag, file: where, key: k, message: `${wt} columns against ${wb} in ${baseTag} (${Math.round((wt / wb) * 100)}%): check that it fits`, severity: 'warning', confidence: 'low' });
          }
          if (ICU.test(b) && !ICU.test(v)) {
            problems++;
            errors.push(`${ns ? `${tag}/${ns}` : tag}: ${k} has no plural forms although ${baseTag} has them`);
            findings.push({ kind: 'plural', locale: tag, file: where, key: k, message: `the ${baseTag} text chooses words by number; this translation does not`, severity: 'error', confidence: 'high' });
          } else if (ICU.test(v)) {
            const has = new Set([...v.matchAll(/(?:^|[\s,}])(zero|one|two|few|many|other|=\d+)\s*\{/g)].map((m) => m[1]!));
            const need = pluralCategories(tag).filter((c) => c !== 'other' && !has.has(c));
            if (need.length && findings.filter((f) => f.locale === tag && f.kind === 'plural').length < 20) findings.push({ kind: 'plural', locale: tag, file: where, key: k, message: `plural forms ${need.join(', ')} of ${tag} fall back to "other"`, severity: 'warning', confidence: 'medium' });
          }
        }
      }
      const translated = total - missing;
      coverage.push({
        tag,
        part,
        direction: directionOf(tag),
        status: r?.status ?? 'unknown',
        shipped: r ? r.tier !== 'remote' && r.status === 'active' : true,
        reviewStatus: r?.reviewStatus ?? 'unknown',
        files: files.size,
        keys: total,
        translated,
        missing,
        completion: total ? Math.round((translated / total) * 1000) / 10 : null,
        problems,
        broken,
        sameAsBase: same,
        longer,
        criticalMissing: null,
      });
    }
    if (!reg) limitations.push('no registry next to the catalogs: every detected language is treated as shipped; status and review are unknown');
    else limitations.push(`shipped languages and review status from ${reg.file}`);
  } else if (main) limitations.push('no base language could be chosen: nothing compared');

  const rtlLangs = coverage.filter((c) => c.direction === 'rtl').map((c) => c.tag);
  const skipDirs = [...sets.map((s) => relative(root, s.dir)), ...w.dirs.map((d) => relative(root, d))];
  const baseKeysForAudit = main && baseTag ? [...keysOf(main, baseTag)].map((k) => ({ ns: k.slice(0, k.indexOf(':')), key: k.slice(k.indexOf(':') + 1) })) : [];
  const audited = auditSources({ root, audit: { dirs: sourceDirs.length ? sourceDirs : ['.'], functions: ['t', '$t', 'i18n.t', 'i18next.t', 'translate'] }, skip: skipDirs, keySource: baseTag ?? 'en', rtl: true, keys: baseKeysForAudit });
  const physical = audited.findings.filter((f) => f.kind === 'rtl-css');
  // Source-script literals in a file that neither renders JSX nor translates anything are data (lesson content,
  // seed data), not forgotten UI text: counted apart, since without a config the scan cannot tell them apart for sure.
  // A file that defines its own `t` (a data helper) does not translate with it.
  const translates = (text: string) => /(?:^|[^\w.$])(?:\$t|i18n\.t|i18next\.t|translate)\(\s*['"`]/.test(text) || (/(?:^|[^\w.$])t\(\s*['"`]/.test(text) && !/(?:\b(?:const|let|var)\s+t\s*=|\bfunction\s+t\s*[(<])/.test(text));
  const ui = new Set(code.filter((c) => /\.[jt]sx$/.test(c.rel) || translates(c.text)).map((c) => c.rel));
  const dataText = audited.findings.filter((f) => f.kind === 'hardcoded' && !ui.has(f.file));
  const kept = audited.findings.filter((f) => (f.kind !== 'rtl-css' || rtlLangs.length) && !(f.kind === 'hardcoded' && !ui.has(f.file)));
  const dataFiles = [...dataText.reduce((m, f) => m.set(f.file, (m.get(f.file) ?? 0) + 1), new Map<string, number>())].sort((x, y) => y[1] - x[1]);
  if (dataText.length) limitations.push(`${dataText.length} ${baseTag ?? ''} text(s) in ${dataFiles.length} file(s) that neither render JSX nor call t() are counted as data, not as hard-coded UI text`);
  const dynamic = audited.findings.filter((f) => f.kind === 'dynamic-key').length;
  const dirEvidence: string[] = [];
  const dirRe = /\bdir\s*=\s*\{|\bdir\s*=\s*["'](?:rtl|auto)["']|document\.(?:documentElement\.)?dir\b|\.setAttribute\(\s*['"]dir['"]|I18nManager\.(?:forceRTL|allowRTL|isRTL)|\bdirectionOf\(|\bgetDirection\(|writingDirection|i18n\.dir\(/;
  for (const c of code) if (dirRe.test(c.text) && dirEvidence.length < 5) dirEvidence.push(c.rel);
  if (!baseTag) limitations.push('unused keys were not looked for: no base catalog');
  if (baseTag && baseTag !== 'ko' && baseTag !== 'ja' && !baseTag.startsWith('zh')) limitations.push(`hard-coded text: only JSX text and user-visible attributes are found in a ${baseTag} app (${baseTag} string literals look like code)`);
  const otherResources = w.native.map((p) => relative(root, p));
  if (otherResources.length) limitations.push(`native resources found (${otherResources.length}) are listed, not analysed`);

  const shippedTags = new Set(coverage.filter((c) => c.shipped).map((c) => c.tag));
  const gating = errors.filter((e) => [...shippedTags].some((t) => e.startsWith(`${t}/`) || e.startsWith(`${t}:`)));
  const status: ScanReport['status'] = !main || !baseTag ? 'unknown' : gating.length ? 'fail' : 'pass';
  const body = {
    schemaVersion: SCAN_REPORT_SCHEMA_VERSION,
    kind: 'universal-i18n.scan' as const,
    producer: { toolId: 'universal-i18n' as const, version: (() => { try { return toolVersion(); } catch { return 'unknown'; } })() },
    mode: 'zero-config' as const,
    readOnly: true as const,
    targetCommit: gitCommit(root),
    status,
    errors: gating,
    catalogs,
    baseLanguage: base,
    interpolation: { style, icu, confidence: styleConfidence },
    plurals: { style: (suffixPlurals && icuPlurals ? 'mixed' : suffixPlurals ? 'suffix' : icuPlurals ? 'icu' : 'none') as ScanReport['plurals']['style'], keys: suffixPlurals + icuPlurals, candidates },
    coverage,
    findings,
    audit: { findings: kept, files: audited.files, blocking: kept.filter((f) => f.kind === 'hardcoded').length, sources: sourceDirs, unusedConfidence: (dynamic ? 'low' : 'medium') as Confidence, dataText: { count: dataText.length, files: dataFiles.slice(0, 10).map(([file, count]) => ({ file, count })), confidence: 'low' as Confidence } },
    rtl: { languages: rtlLangs, handlesDirection: dirEvidence.length ? true : rtlLangs.length ? false : null, evidence: dirEvidence, physicalCss: physical.length, confidence: 'low' as Confidence },
    otherResources,
    thresholds: { longText: LONG },
    limitations,
  };
  if (status === 'fail' && errors.length > gating.length) body.limitations.push(`${errors.length - gating.length} problem(s) in languages the registry does not ship are reported in findings but do not fail the scan`);
  const digest = createHash('sha256').update(JSON.stringify(body)).digest('hex');
  return { ...body, generatedAt: (opts.now ?? new Date()).toISOString(), contentDigest: `sha256:${digest}` };
}

const pct = (c: ScanLanguage) => (c.completion === null ? 'n/a (no base keys)' : `${c.completion}%`);
export function formatScan(r: ScanReport): string {
  const out: string[] = [];
  if (!r.catalogs.length) out.push('no translation files found (looked for <lang>.json, <lang>/<ns>.json and <ns>.<lang>.json)');
  for (const c of r.catalogs) out.push(`catalog ${c.dir} (${c.layout}${c.parts.length > 1 ? `, parts ${c.parts.join(' + ')}` : ''}): ${c.languages.length} languages, ${c.keys} keys — confidence ${c.confidence}${c.analysed ? '' : ' (not analysed)'}`);
  const b = r.baseLanguage;
  out.push(`base language: ${b.tag ?? 'unknown'} — confidence ${b.confidence}${b.alternatives.length ? ` (also possible: ${b.alternatives.join(', ')})` : ''}`);
  for (const e of b.evidence) out.push(`  evidence: ${e}`);
  out.push(`placeholders: ${r.interpolation.style === 'double' ? '{{name}}' : '{name}'} (confidence ${r.interpolation.confidence})${r.interpolation.icu ? `, ICU messages ${r.interpolation.icu}` : ''}; plurals: ${r.plurals.style} (${r.plurals.keys} keys, ${r.plurals.candidates} counted sentences without plural forms)`);
  if (r.coverage.length) {
    out.push('', '| Language | Part | Status | Keys | Complete | Missing | Broken / wrong | Same as base | Longer |', '|---|---|---|---|---|---|---|---|---|');
    for (const c of r.coverage) out.push(`| ${c.tag}${c.direction === 'rtl' ? ' (rtl)' : ''} | ${c.part ?? '—'} | ${c.status}${c.shipped ? ', shipped' : ''} | ${c.keys} | ${pct(c)} | ${c.missing} | ${c.broken} / ${c.problems} | ${c.sameAsBase} | ${c.longer} |`);
  }
  const by = (k: ScanFindingKind) => r.findings.filter((f) => f.kind === k);
  for (const k of ['broken-text', 'placeholder', 'plural', 'empty', 'extra-key', 'script', 'long-text', 'plural-candidate'] as ScanFindingKind[]) {
    const l = by(k);
    if (!l.length) continue;
    out.push('', `${k} (${l.length} shown):`);
    for (const f of l.slice(0, 8)) out.push(`  ${f.locale ?? ''} ${f.file ?? ''}${f.key ? ` ${f.key}` : ''}: ${f.message}`);
  }
  const a = r.audit;
  const n = (k: string) => a.findings.filter((f) => f.kind === k).length;
  out.push('', `sources (${a.sources.join(', ') || '.'}; ${a.files} files): hard-coded text ${n('hardcoded')}, unused keys ${n('unused-key')} (confidence ${a.unusedConfidence}), dynamic keys ${n('dynamic-key')}${a.dataText.count ? `; text in data files ${a.dataText.count} (${a.dataText.files.slice(0, 3).map((f) => f.file).join(', ')}…)` : ''}`);
  out.push(`right-to-left: ${r.rtl.languages.length ? r.rtl.languages.join(', ') : 'no right-to-left language'}; direction handled in code: ${r.rtl.handlesDirection === null ? 'not needed yet' : r.rtl.handlesDirection ? `yes (${r.rtl.evidence.join(', ')})` : 'no evidence'}; physical CSS directions ${r.rtl.physicalCss}`);
  if (r.otherResources.length) out.push(`native resources (listed, not analysed): ${r.otherResources.length}`);
  out.push('', `scan: ${r.status}${r.errors.length ? ` (${r.errors.length} problem(s) in shipped languages)` : ''}`);
  for (const l of r.limitations) out.push(`note: ${l}`);
  return out.join('\n');
}
