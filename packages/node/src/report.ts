import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeNamespace, flattenTree, placeholdersOf, type InterpolationStyle, type Tree } from '@universal-i18n/core';
import type { LoadedApp } from './config';
import { runCheck, validateOptions } from './check';
import { readReviewLock, reviewState } from './review';
import { renderBlocked, renderErrors, type RenderEvidence } from './render-evidence';

export const CHECK_REPORT_SCHEMA_VERSION = '1.1';

/** Why a registered language cannot be released yet (see localeCoverage). */
export type ReleaseBlocker =
  | 'not-active'
  | 'unreviewed'
  | 'missing-keys'
  | 'critical-missing'
  | 'broken-text'
  | 'review-outdated'
  | 'catalog-files'
  | 'release-check-failed';

export type LocaleCoverage = {
  tag: string;
  tier: string;
  status: string;
  reviewStatus: string;
  /** bundled and active: offered by the app. */
  shipped: boolean;
  keys: number;
  translated: number;
  missing: number;
  /** Missing keys in critical namespaces, which never fall back at runtime. */
  criticalMissing: number;
  /** Broken texts: placeholders, plural forms, empty values, foreign script. */
  problems: number;
  /** Translations identical to the source text that has words in it (loanwords and brand names are often fine: see `universal-i18n report <lang>`). */
  sameAsSource: number;
  /** Source texts used by several keys and translated differently between them. */
  inconsistent: number;
  /** Active, reviewed (or the source), complete, without broken text and, with a review lock, not changed since review. */
  releaseReady: boolean;
  /** Empty when releaseReady. */
  releaseBlockers: ReleaseBlocker[];
};

/** `universal-i18n check --json`. Described by `schemas/check-report.schema.json`. */
export type CheckReport = {
  schemaVersion: typeof CHECK_REPORT_SCHEMA_VERSION;
  kind: 'universal-i18n.check';
  /** version is "unknown" only when the installed files have no package.json (also in limitations). */
  producer: { toolId: 'universal-i18n'; version: string };
  targetCommit: string | null;
  worktreeDirty: boolean | null;
  mode: 'actual';
  release: boolean;
  status: 'pass' | 'fail' | 'error';
  errors: string[];
  notes: string[];
  /** registered is every language in the registry; releaseReady the ones verified for release (coverage[].releaseBlockers says why the others are not). */
  locales: { registered: number; shipped: string[]; remoteActive: string[]; planned: string[]; disabled: string[]; releaseReady: string[] } | null;
  /** Source texts used by more than one key (each may need the same translation). */
  sourceDuplicates: number;
  coverage: LocaleCoverage[];
  critical: string[];
  /** screens: not-run, or with `--render` the layout result of a design-system render (devices are never run here). */
  runtime: { screens: 'not-run' | 'pass' | 'fail'; devices: 'not-run'; render?: RenderEvidence };
  limitations: string[];
  generatedAt: string;
  contentDigest: string;
};

let cachedVersion: string | undefined;
/** The version of this installed package: the nearest package.json named universal-i18n above this module. */
export function toolVersion(): string {
  if (cachedVersion) return cachedVersion;
  let dir = dirname(fileURLToPath(import.meta.url));
  for (;;) {
    const p = join(dir, 'package.json');
    if (existsSync(p)) {
      const pkg = JSON.parse(readFileSync(p, 'utf8')) as { name?: string; version?: string };
      if (pkg.name === 'universal-i18n' && pkg.version) return (cachedVersion = pkg.version);
    }
    const up = dirname(dir);
    if (up === dir) throw new Error('universal-i18n: package.json not found next to the installed files');
    dir = up;
  }
}

/** Text with at least two letters outside its placeholders (a bare "{n} / {total}" is never "untranslated"). */
function hasWords(text: string, style: InterpolationStyle): boolean {
  let rest = text;
  for (const p of placeholdersOf(text, style)) rest = rest.split(style === 'double' ? `{{${p}}}` : `{${p}}`).join(' ');
  return /\p{L}{2,}/u.test(rest.replace(/\{\{?[^}]*\}?\}/g, ' '));
}

const usableTree = (t: unknown): Tree | null => (t && typeof t === 'object' && !Array.isArray(t) ? (t as Tree) : null);

const PLURAL_FORM = /_(?:zero|one|two|few|many|other)$/;

/**
 * Source texts used by more than one key, as text → `ns:key` list. The plural forms of one key are one
 * key, compared by their `_other` form (`x_one` and `x_other` sharing a text is not a duplicate).
 */
export function sourceDuplicates(app: LoadedApp): Map<string, string[]> {
  const source = app.rawRegistry.keySource;
  const byText = new Map<string, string[]>();
  for (const ns of app.namespaces) {
    const flat = flattenTree(usableTree(app.readNs(source, ns)) ?? {});
    for (const [k, v] of flat) {
      if (!v.trim()) continue;
      if (PLURAL_FORM.test(k) && !k.endsWith('_other') && flat.has(k.replace(PLURAL_FORM, '_other'))) continue;
      const list = byText.get(v) ?? [];
      list.push(`${ns}:${k}`);
      byText.set(v, list);
    }
  }
  return new Map([...byText].filter(([, keys]) => keys.length > 1));
}

/** Findings that need a person to judge: translations equal to the source, and one source text translated differently. */
export function translationQuality(app: LoadedApp, tag: string, duplicates = sourceDuplicates(app)): { sameAsSource: string[]; inconsistent: Array<{ source: string; translations: Record<string, string> }> } {
  const source = app.rawRegistry.keySource;
  const style = validateOptions(app).interpolation ?? 'single';
  const values = new Map<string, string>();
  const sameAsSource: string[] = [];
  if (tag === source) return { sameAsSource, inconsistent: [] };
  for (const ns of app.namespaces) {
    const src = flattenTree(usableTree(app.readNs(source, ns)) ?? {});
    const tgt = usableTree(app.listNs(tag)?.includes(ns) ? app.readNs(tag, ns) : undefined);
    if (!tgt) continue;
    for (const [k, v] of flattenTree(tgt)) {
      values.set(`${ns}:${k}`, v);
      const s = src.get(k);
      if (s !== undefined && v === s && hasWords(s, style)) sameAsSource.push(`${ns}:${k}`);
    }
  }
  const inconsistent: Array<{ source: string; translations: Record<string, string> }> = [];
  for (const [text, keys] of duplicates) {
    const translations: Record<string, string> = {};
    for (const k of keys) if (values.has(k)) translations[k] = values.get(k)!;
    if (new Set(Object.values(translations)).size > 1) inconsistent.push({ source: text, translations });
  }
  return { sameAsSource, inconsistent };
}

/**
 * Per-language counts against the key source. The source language counts as fully translated.
 * releaseReady separates a registered language from one verified for release: it must be active, its
 * text the source or reviewed (machine and draft never are), complete, without broken text, and with a
 * review lock, unchanged since a person approved it.
 */
export function localeCoverage(app: LoadedApp, opts: { releaseErrors?: string[]; duplicates?: Map<string, string[]>; blocked?: string[] } = {}): LocaleCoverage[] {
  const vopts = validateOptions(app);
  const source = app.rawRegistry.keySource;
  const critical = new Set(app.config.critical ?? []);
  const duplicates = opts.duplicates ?? sourceDuplicates(app);
  const lock = app.config.reviewLock ? safe(() => readReviewLock(app)) : null;
  // Release-ready always means the release check passes for that language, with or without --release.
  const releaseErrors = opts.releaseErrors ?? runCheck(app, { release: true }).errors;
  const tags = app.registry.locales.map((l) => l.tag);
  const named = releaseErrors.map((e) => tags.filter((t) => namesTag(e, t)));
  return app.registry.locales.map((entry) => {
    const files = app.listNs(entry.tag) ?? [];
    let keys = 0;
    let missing = 0;
    let criticalMissing = 0;
    let problems = 0;
    for (const ns of app.namespaces) {
      const raw = app.readNs(source, ns);
      const src = usableTree(raw) ?? {};
      // Keys always come from the source, so every language has the same denominator.
      const nsKeys = analyzeNamespace(source, ns, src, src, vopts).total;
      keys += nsKeys;
      if (entry.tag === source) {
        if (!usableTree(raw)) problems += 1;
        continue;
      }
      const tgt: unknown = files.includes(ns) ? app.readNs(entry.tag, ns) : undefined;
      const usable = !!tgt && typeof tgt === 'object' && !Array.isArray(tgt);
      const a = analyzeNamespace(entry.tag, ns, src, usable ? (tgt as Tree) : {}, vopts);
      missing += a.missingKeys;
      if (critical.has(ns)) criticalMissing += a.missingKeys;
      if (usable) problems += a.errors.length;
      else if (tgt !== undefined) problems += 1;
    }
    const q = translationQuality(app, entry.tag, duplicates);
    const blockers: ReleaseBlocker[] = [];
    if (entry.status !== 'active') blockers.push('not-active');
    if (entry.reviewStatus !== 'source' && entry.reviewStatus !== 'reviewed') blockers.push('unreviewed');
    if (missing) blockers.push('missing-keys');
    if (criticalMissing) blockers.push('critical-missing');
    if (problems) blockers.push('broken-text');
    // Every namespace file of the source, and nothing else (an empty namespace still needs its file).
    if (!app.namespaces.length || app.namespaces.some((ns) => !files.includes(ns)) || files.some((f) => !app.namespaces.includes(f))) blockers.push('catalog-files');
    if (app.config.reviewLock && entry.tag !== source && entry.reviewStatus === 'reviewed') {
      // An unreadable lock cannot vouch for anything (check reports it as an error).
      const outdated = lock ? safe(() => reviewState(app, entry.tag, lock).tasks.some((t) => t.reason !== 'missing')) : true;
      if (outdated !== false) blockers.push('review-outdated');
    }
    // An error naming this language, or naming no registered language (it may concern any of them).
    // blocked: languages failing a check outside the files, such as layout findings of a render (check --render).
    if (named.some((n) => n.length === 0 || n.includes(entry.tag)) || opts.blocked?.includes(entry.tag)) blockers.push('release-check-failed');
    return {
      tag: entry.tag,
      tier: entry.tier,
      status: entry.status,
      reviewStatus: entry.reviewStatus,
      shipped: entry.tier === 'bundled' && entry.status === 'active',
      keys,
      translated: keys - missing,
      missing,
      criticalMissing,
      problems,
      sameAsSource: q.sameAsSource.length,
      inconsistent: q.inconsistent.length,
      releaseReady: blockers.length === 0,
      releaseBlockers: blockers,
    };
  });
}

/** Whether a check error is about this language: `ko: …`, `…/ko/…`, `…/ko.json`, `ui.ko.json`, `has no ko text`, `for ko (`, `lacks …, ko`. */
function namesTag(error: string, tag: string): boolean {
  const t = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${t}[:/]|/${t}(?:[/ ]|\\.json)|\\.${t}\\.json|has no ${t} text|for ${t} \\(|lacks (?:[^ ,]+, )*${t}(?:,|$)`).test(error);
}

function safe<T>(f: () => T): T | null {
  try {
    return f();
  } catch {
    return null;
  }
}

/** git without GIT_DIR and friends from the caller's environment (a hook of another repo must not decide). */
function git(cwd: string, args: string[]): string {
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_COMMON_DIR']) delete env[k];
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000 }).trim();
}

/**
 * The commit holding the app's files and whether they differ from it. null when unknown: no git, no
 * checkout, or the registry is not tracked there (an enclosing repo that ignores the app is not its commit).
 */
function gitState(app: LoadedApp): { commit: string | null; dirty: boolean | null } {
  const cwd = app.root;
  try {
    const commit = git(cwd, ['rev-parse', 'HEAD']);
    if (!/^[0-9a-f]{40,64}$/.test(commit)) return { commit: null, dirty: null };
    git(cwd, ['ls-files', '--error-unmatch', '--', app.path(app.config.registry)]);
    let dirty: boolean | null = null;
    try {
      const g = app.config.generated ?? {};
      const paths = [app.root, app.path(app.config.registry), app.catalogDir, ...Object.values(g).filter((v): v is string => typeof v === 'string').map(app.path)];
      const n = app.config.nativeStrings;
      if (n) for (const p of [n.dir, n.iosInfoPlist, n.iosProject, n.androidRes]) if (p) paths.push(app.path(p));
      if (app.config.reviewLock) paths.push(app.path(app.config.reviewLock));
      if (app.config.storeListing) paths.push(app.path(app.config.storeListing.dir));
      dirty = git(cwd, ['status', '--porcelain', '--', ...new Set(paths)]) !== '';
    } catch {
      dirty = null;
    }
    return { commit, dirty };
  } catch {
    return { commit: null, dirty: null };
  }
}

/** toolVersion, or null when the installed files have no package.json (reported, never invented). */
function versionOrNull(): string | null {
  try {
    return toolVersion();
  } catch {
    return null;
  }
}

function finish(body: Omit<CheckReport, 'generatedAt' | 'contentDigest'>, now: Date): CheckReport {
  const digest = createHash('sha256').update(JSON.stringify(body)).digest('hex');
  return { ...body, generatedAt: now.toISOString(), contentDigest: `sha256:${digest}` };
}

const RUNTIME = { screens: 'not-run', devices: 'not-run' } as const;
const RUNTIME_NOTE = 'check reads catalog files only: screens, layout and devices were not run';
const RENDER_NOTE = 'screens: layout results of a design-system render in headless Chromium (bds render), read from its report; devices were not run';

/** The machine-readable result of `check`: the same errors and exit decision, plus coverage and provenance. */
export function checkReport(app: LoadedApp, opts: { release?: boolean; now?: Date; render?: RenderEvidence } = {}): CheckReport {
  const release = opts.release ?? false;
  const { errors: fileErrors, notes } = runCheck(app, { release });
  const r0 = opts.render;
  const errors = r0 ? [...fileErrors, ...renderErrors(r0)] : fileErrors;
  const reg = app.registry.locales;
  const tags = (f: (l: (typeof reg)[number]) => boolean) => reg.filter(f).map((l) => l.tag);
  const git = gitState(app);
  const version = versionOrNull();
  const duplicates = sourceDuplicates(app);
  const coverage = localeCoverage(app, { releaseErrors: release ? fileErrors : undefined, duplicates, blocked: r0 ? renderBlocked(r0) : undefined });
  const r = opts.render;
  const limitations = [r ? RENDER_NOTE : RUNTIME_NOTE];
  if (r?.status === 'not-run') limitations.push('the render report has no rendered screens (no browser, or device screenshots only)');
  if (r?.unmatched.length) limitations.push(`rendered locales that match no registered language (their findings gate nothing): ${r.unmatched.join(', ')}`);
  if (r?.notRendered.length) limitations.push(`shipped languages with no rendered screen: ${r.notRendered.join(', ')}`);
  if (version === null) limitations.push('the installed package has no package.json: version unknown');
  if (git.commit === null) limitations.push('not a git checkout holding the registry (or git unavailable): no commit recorded');
  else if (git.dirty) limitations.push('uncommitted changes in the app, registry, catalogs or generated files: the report does not describe targetCommit exactly');
  else if (git.dirty === null) limitations.push('could not tell whether the checkout has uncommitted changes');
  return finish(
    {
      schemaVersion: CHECK_REPORT_SCHEMA_VERSION,
      kind: 'universal-i18n.check',
      producer: { toolId: 'universal-i18n', version: version ?? 'unknown' },
      targetCommit: git.commit,
      worktreeDirty: git.dirty,
      mode: 'actual',
      release,
      status: errors.length ? 'fail' : 'pass',
      errors,
      notes,
      locales: {
        registered: reg.length,
        shipped: app.registry.bundledLocales,
        remoteActive: app.registry.remoteLocales,
        planned: tags((l) => l.status === 'planned'),
        disabled: tags((l) => l.status === 'disabled'),
        releaseReady: coverage.filter((c) => c.releaseReady).map((c) => c.tag),
      },
      sourceDuplicates: duplicates.size,
      coverage,
      critical: app.config.critical ?? [],
      runtime: r ? { screens: r.status, devices: 'not-run', render: r } : RUNTIME,
      limitations,
    },
    opts.now ?? new Date(),
  );
}

/** The report for a config that could not be read (exit 2). */
export function checkErrorReport(message: string, opts: { release?: boolean; now?: Date } = {}): CheckReport {
  const version = versionOrNull();
  return finish(
    {
      schemaVersion: CHECK_REPORT_SCHEMA_VERSION,
      kind: 'universal-i18n.check',
      producer: { toolId: 'universal-i18n', version: version ?? 'unknown' },
      targetCommit: null,
      worktreeDirty: null,
      mode: 'actual',
      release: opts.release ?? false,
      status: 'error',
      errors: [message],
      notes: [],
      locales: null,
      sourceDuplicates: 0,
      coverage: [],
      critical: [],
      runtime: RUNTIME,
      limitations: [RUNTIME_NOTE, 'the config or a file it names could not be read: nothing was checked', ...(version === null ? ['the installed package has no package.json: version unknown'] : [])],
    },
    opts.now ?? new Date(),
  );
}

const BLOCKER_TEXT: Record<ReleaseBlocker, string> = {
  'not-active': 'not active',
  unreviewed: 'machine or draft text',
  'missing-keys': 'missing keys',
  'critical-missing': 'critical keys missing',
  'broken-text': 'broken text',
  'review-outdated': 'not approved since its last change (review lock)',
  'catalog-files': 'namespace files missing or unknown',
  'release-check-failed': 'release check errors',
};

/** The per-language completeness table of `universal-i18n report` (Markdown). */
export function formatLocaleReport(r: CheckReport): string {
  const pct = (c: LocaleCoverage) => (c.keys ? `${Math.floor((c.translated / c.keys) * 1000) / 10}%` : '-');
  const out = [
    `# Languages (${r.release ? 'release' : 'check'}): ${r.locales?.registered ?? 0} registered, ${r.locales?.shipped.length ?? 0} shipped, ${r.locales?.releaseReady.length ?? 0} release-ready`,
    '',
    `check: ${r.status}${r.errors.length ? ` (${r.errors.length} problem(s): run universal-i18n check)` : ''} · commit ${r.targetCommit?.slice(0, 12) ?? 'unknown'}${r.worktreeDirty ? ' (uncommitted changes)' : ''} · universal-i18n ${r.producer.version}`,
    '',
    '| Language | Tier / status | Text | Translated | Missing (critical) | Broken | Same as source | Inconsistent | Release-ready |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  for (const c of r.coverage) {
    out.push(`| ${c.tag} | ${c.tier} / ${c.status} | ${c.reviewStatus} | ${pct(c)} (${c.translated}/${c.keys}) | ${c.missing} (${c.criticalMissing}) | ${c.problems} | ${c.sameAsSource} | ${c.inconsistent} | ${c.releaseReady ? 'yes' : `no: ${c.releaseBlockers.map((b) => BLOCKER_TEXT[b]).join(', ')}`} |`);
  }
  out.push('', `Source texts used by more than one key: ${r.sourceDuplicates}. Same as source and inconsistent are for a person to judge (\`universal-i18n report <language>\` lists them); they never fail check.`);
  out.push(`Not checked here: ${r.limitations.join('; ')}.`);
  return out.join('\n');
}

/** `universal-i18n report <language>`: the texts behind the counts, for a reviewer. */
export function formatLocaleDetail(app: LoadedApp, tag: string): string {
  const q = translationQuality(app, tag);
  const out = [`# ${tag}: texts to look at`, '', `## Same as the source (${q.sameAsSource.length})`];
  const source = app.rawRegistry.keySource;
  const srcText = (k: string) => {
    const [ns, ...rest] = k.split(':');
    return flattenTree(usableTree(app.readNs(source, ns!)) ?? {}).get(rest.join(':')) ?? '';
  };
  for (const k of q.sameAsSource) out.push(`- ${k}: ${JSON.stringify(srcText(k))}`);
  out.push('', `## One source text, different translations (${q.inconsistent.length})`);
  for (const i of q.inconsistent) {
    out.push(`- ${JSON.stringify(i.source)}`);
    for (const [k, v] of Object.entries(i.translations)) out.push(`  - ${k}: ${JSON.stringify(v)}`);
  }
  return out.join('\n');
}
