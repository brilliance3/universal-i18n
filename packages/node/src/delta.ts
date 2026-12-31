import { execFileSync } from 'node:child_process';
import { placeholdersOf, type Tree } from '@universal-i18n/core';
import type { LoadedApp } from './config';
import { digest, groups, missingKeys, usableTree } from './catalog-groups';

export const DELTA_SCHEMA_VERSION = '1.0';

/**
 * What a language needs for one changed source key.
 * - `translate`: the language lacks the key (a new key, or a plural form) or its text predates the source change
 * - `review`: source and translation both changed since the ref: someone translated it, a person should check it
 */
export type DeltaAction = 'translate' | 'review';
export type DeltaTask = {
  ns: string;
  key: string;
  /** added: the key is new since the ref; changed: its source text changed. */
  change: 'added' | 'changed';
  action: DeltaAction;
  critical: boolean;
  /** The source forms now (a plural key has several) and at the ref (null for an added key). */
  source: Record<string, string>;
  sourceBefore: Record<string, string> | null;
  /** The language's forms now, or null when it has none. */
  current: Record<string, string> | null;
  placeholders: string[];
};
export type DeltaLanguage = {
  tag: string;
  status: string;
  reviewStatus: string;
  tasks: DeltaTask[];
  /** Characters of source text to send for translation (the translate tasks), and of the whole source catalog. */
  translateChars: number;
  fullChars: number;
};
/** `universal-i18n delta --since <ref> --json`. Described by `schemas/delta.schema.json`. */
export type DeltaReport = {
  schemaVersion: typeof DELTA_SCHEMA_VERSION;
  kind: 'universal-i18n.delta';
  /** The ref as given and the commit it named. The other side is the working tree (uncommitted changes included). */
  since: { ref: string; commit: string };
  keySource: string;
  source: { added: string[]; changed: string[]; removed: string[] };
  languages: DeltaLanguage[];
};

export class DeltaSetupError extends Error {}

/** git in `cwd` without the caller's GIT_DIR and friends. */
function git(cwd: string, args: string[]): string {
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_COMMON_DIR']) delete env[k];
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000, maxBuffer: 256 * 1024 * 1024 });
}

/** The catalogs as they were at `commit`: a reader with the same shape as LoadedApp.readNs, and the source namespaces then. */
function catalogsAt(app: LoadedApp, commit: string): { readNs: (tag: string, ns: string) => Tree | undefined; namespaces: string[] } {
  const cwd = app.catalogDir;
  const flat = app.config.catalogLayout === 'flat';
  const source = app.rawRegistry.keySource;
  let listing: string[] = [];
  try {
    listing = git(cwd, ['ls-tree', '--name-only', commit, '--', flat ? './' : `./${source}/`]).split('\n').filter(Boolean);
  } catch {
    // The catalog folder did not exist at that commit: every key is new.
  }
  const namespaces = listing
    .map((p) => p.split('/').pop()!)
    .map((f) => (flat ? new RegExp(`^([^.]+)\\.${source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.json$`).exec(f)?.[1] : f.endsWith('.json') ? f.slice(0, -5) : undefined))
    .filter((n): n is string => !!n)
    .sort();
  const readNs = (tag: string, ns: string): Tree | undefined => {
    let text: string;
    try {
      text = git(cwd, ['show', `${commit}:./${app.catalogFile(tag, ns)}`]);
    } catch {
      return undefined;
    }
    try {
      return JSON.parse(text) as Tree;
    } catch {
      // Not JSON at that commit: no usable text then.
      return undefined;
    }
  };
  return { readNs, namespaces };
}

const chars = (forms: Record<string, string>) => Object.values(forms).reduce((n, v) => n + [...v].length, 0);

/**
 * Source keys added, changed and removed since `ref`, and per language what each needs: only the changed
 * text goes to translation (`translate`), translations made in the same change go to a person (`review`).
 * Compares with the working tree. Plural forms count as one key. Disabled languages are left out.
 */
export function sourceDelta(app: LoadedApp, ref: string): DeltaReport {
  let commit: string;
  try {
    commit = git(app.root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).trim();
  } catch {
    throw new DeltaSetupError(`${ref} is not a commit in the git checkout holding ${app.config.catalogs}`);
  }
  const then = catalogsAt(app, commit);
  const source = app.rawRegistry.keySource;
  const critical = new Set(app.config.critical ?? []);
  const style = app.config.interpolation ?? 'single';
  const namespaces = [...new Set([...app.namespaces, ...then.namespaces])].sort();
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  const changes: Array<{ ns: string; key: string; change: 'added' | 'changed'; forms: Record<string, string>; before: Record<string, string> | null }> = [];
  for (const ns of namespaces) {
    const now = groups(usableTree(app.namespaces.includes(ns) ? app.readNs(source, ns) : undefined));
    const before = groups(usableTree(then.namespaces.includes(ns) ? then.readNs(source, ns) : undefined));
    for (const [key, forms] of now) {
      const b = before.get(key);
      if (!b) {
        added.push(`${ns}:${key}`);
        changes.push({ ns, key, change: 'added', forms, before: null });
      } else if (digest(b) !== digest(forms)) {
        changed.push(`${ns}:${key}`);
        changes.push({ ns, key, change: 'changed', forms, before: b });
      }
    }
    for (const key of before.keys()) if (!now.has(key)) removed.push(`${ns}:${key}`);
  }
  let fullChars = 0;
  for (const ns of app.namespaces) for (const forms of groups(usableTree(app.readNs(source, ns))).values()) fullChars += chars(forms);

  const languages: DeltaLanguage[] = [];
  for (const entry of app.registry.locales) {
    if (entry.tag === source || entry.status === 'disabled') continue;
    const tasks: DeltaTask[] = [];
    const nowByNs = new Map<string, Map<string, Record<string, string>>>();
    const thenByNs = new Map<string, Map<string, Record<string, string>>>();
    const lackingByNs = new Map<string, Set<string>>();
    for (const c of changes) {
      if (!nowByNs.has(c.ns)) {
        const tgt = groups(usableTree(app.listNs(entry.tag)?.includes(c.ns) ? app.readNs(entry.tag, c.ns) : undefined));
        nowByNs.set(c.ns, tgt);
        thenByNs.set(c.ns, groups(usableTree(then.readNs(entry.tag, c.ns))));
        lackingByNs.set(c.ns, missingKeys(entry.tag, groups(usableTree(app.readNs(source, c.ns))), tgt));
      }
      const current = nowByNs.get(c.ns)!.get(c.key) ?? null;
      const was = thenByNs.get(c.ns)!.get(c.key);
      let action: DeltaAction;
      if (!current || lackingByNs.get(c.ns)!.has(c.key)) action = 'translate';
      else if (c.change === 'changed' && was && digest(was) === digest(current)) action = 'translate';
      else action = 'review';
      tasks.push({
        ns: c.ns,
        key: c.key,
        change: c.change,
        action,
        critical: critical.has(c.ns),
        source: c.forms,
        sourceBefore: c.before,
        current,
        placeholders: placeholdersOf(Object.values(c.forms).join(' '), style).filter((p) => p !== 'count'),
      });
    }
    languages.push({
      tag: entry.tag,
      status: entry.status,
      reviewStatus: entry.reviewStatus,
      tasks,
      translateChars: tasks.filter((t) => t.action === 'translate').reduce((n, t) => n + chars(t.source), 0),
      fullChars,
    });
  }
  return { schemaVersion: DELTA_SCHEMA_VERSION, kind: 'universal-i18n.delta', since: { ref, commit }, keySource: source, source: { added, changed, removed }, languages };
}

/** Plain-text summary of a delta. */
export function formatDelta(d: DeltaReport): string {
  const short = (list: string[]) => (list.length > 5 ? `${list.slice(0, 5).join(', ')}, …` : list.join(', '));
  const out = [
    `source (${d.keySource}) since ${d.since.ref} (${d.since.commit.slice(0, 12)}), compared with the working tree: ${d.source.added.length} added, ${d.source.changed.length} changed, ${d.source.removed.length} removed`,
  ];
  if (d.source.added.length) out.push(`  added: ${short(d.source.added)}`);
  if (d.source.changed.length) out.push(`  changed: ${short(d.source.changed)}`);
  if (d.source.removed.length) out.push(`  removed: ${short(d.source.removed)}`);
  for (const l of d.languages) {
    const t = l.tasks.filter((x) => x.action === 'translate').length;
    const r = l.tasks.length - t;
    const share = l.fullChars ? ` = ${Math.round((l.translateChars / l.fullChars) * 1000) / 10}% of retranslating everything` : '';
    out.push(`${l.tag} (${l.status}, ${l.reviewStatus}): ${t} to translate, ${r} to review — ${l.translateChars} of ${l.fullChars} source characters${share}`);
  }
  if (!d.source.added.length && !d.source.changed.length) out.push('no source text to translate');
  return out.join('\n');
}
