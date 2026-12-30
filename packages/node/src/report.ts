import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeNamespace } from '@universal-i18n/core';
import type { LoadedApp } from './config';
import { runCheck, validateOptions } from './check';

export const CHECK_REPORT_SCHEMA_VERSION = '1.0';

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
};

/** `universal-i18n check --json`. Described by `schemas/check-report.schema.json`. */
export type CheckReport = {
  schemaVersion: typeof CHECK_REPORT_SCHEMA_VERSION;
  kind: 'universal-i18n.check';
  producer: { toolId: 'universal-i18n'; version: string };
  targetCommit: string | null;
  worktreeDirty: boolean | null;
  mode: 'actual';
  release: boolean;
  status: 'pass' | 'fail' | 'error';
  errors: string[];
  notes: string[];
  locales: { registered: number; shipped: string[]; remoteActive: string[]; planned: string[]; disabled: string[] } | null;
  coverage: LocaleCoverage[];
  critical: string[];
  runtime: { screens: 'not-run'; devices: 'not-run' };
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

/** Per-language counts against the key source. The source language counts as fully translated. */
export function localeCoverage(app: LoadedApp): LocaleCoverage[] {
  const vopts = validateOptions(app);
  const source = app.rawRegistry.keySource;
  const critical = new Set(app.config.critical ?? []);
  return app.registry.locales.map((entry) => {
    const files = app.listNs(entry.tag) ?? [];
    let keys = 0;
    let missing = 0;
    let criticalMissing = 0;
    let problems = 0;
    for (const ns of app.namespaces) {
      const src = app.readNs(source, ns) ?? {};
      if (entry.tag === source) {
        keys += analyzeNamespace(source, ns, src, src, vopts).total;
        continue;
      }
      const tgt = files.includes(ns) ? app.readNs(entry.tag, ns) : undefined;
      const a = analyzeNamespace(entry.tag, ns, src, tgt ?? {}, vopts);
      keys += a.total;
      missing += a.missing.length;
      if (critical.has(ns)) criticalMissing += a.missing.length;
      if (tgt) problems += a.errors.length;
    }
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
    };
  });
}

/** git HEAD and dirty state of the checkout holding `dir`; null when it is not one or git is unavailable. */
function gitState(dir: string): { commit: string | null; dirty: boolean | null } {
  const git = (args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000 }).trim();
  try {
    const commit = git(['rev-parse', 'HEAD']);
    let dirty: boolean | null = null;
    try {
      dirty = git(['status', '--porcelain', '--', '.']) !== '';
    } catch {
      dirty = null;
    }
    return { commit: /^[0-9a-f]{40,64}$/.test(commit) ? commit : null, dirty };
  } catch {
    return { commit: null, dirty: null };
  }
}

function finish(body: Omit<CheckReport, 'generatedAt' | 'contentDigest'>, now: Date): CheckReport {
  const digest = createHash('sha256').update(JSON.stringify(body)).digest('hex');
  return { ...body, generatedAt: now.toISOString(), contentDigest: `sha256:${digest}` };
}

const RUNTIME = { screens: 'not-run', devices: 'not-run' } as const;
const RUNTIME_NOTE = 'check reads catalog files only: screens, layout and devices were not run';

/** The machine-readable result of `check`: the same errors and exit decision, plus coverage and provenance. */
export function checkReport(app: LoadedApp, opts: { release?: boolean; now?: Date } = {}): CheckReport {
  const release = opts.release ?? false;
  const { errors, notes } = runCheck(app, { release });
  const reg = app.registry.locales;
  const tags = (f: (l: (typeof reg)[number]) => boolean) => reg.filter(f).map((l) => l.tag);
  const git = gitState(app.root);
  const limitations = [RUNTIME_NOTE];
  if (git.commit === null) limitations.push('not a git checkout (or git unavailable): no commit recorded');
  else if (git.dirty) limitations.push('uncommitted changes: the report does not describe targetCommit exactly');
  else if (git.dirty === null) limitations.push('could not tell whether the checkout has uncommitted changes');
  return finish(
    {
      schemaVersion: CHECK_REPORT_SCHEMA_VERSION,
      kind: 'universal-i18n.check',
      producer: { toolId: 'universal-i18n', version: toolVersion() },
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
      },
      coverage: localeCoverage(app),
      critical: app.config.critical ?? [],
      runtime: RUNTIME,
      limitations,
    },
    opts.now ?? new Date(),
  );
}

/** The report for a config that could not be read (exit 2). */
export function checkErrorReport(message: string, opts: { release?: boolean; now?: Date } = {}): CheckReport {
  return finish(
    {
      schemaVersion: CHECK_REPORT_SCHEMA_VERSION,
      kind: 'universal-i18n.check',
      producer: { toolId: 'universal-i18n', version: toolVersion() },
      targetCommit: null,
      worktreeDirty: null,
      mode: 'actual',
      release: opts.release ?? false,
      status: 'error',
      errors: [message],
      notes: [],
      locales: null,
      coverage: [],
      critical: [],
      runtime: RUNTIME,
      limitations: [RUNTIME_NOTE, 'the config could not be read: nothing was checked'],
    },
    opts.now ?? new Date(),
  );
}
