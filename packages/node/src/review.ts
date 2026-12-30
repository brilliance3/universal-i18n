import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { analyzeNamespace, flattenTree, PLURAL_SUFFIX, placeholdersOf, pluralCategories, type Tree } from '@universal-i18n/core';
import type { LoadedApp } from './config';
import { validateOptions } from './check';

/**
 * `reviewLock` file: what a person approved, per language, namespace and key (a plural group is one key).
 * `source` and `text` are sha256 digests of the key's forms when it was approved, so a later change to the
 * source text or to the approved translation is visible. Written only by `universal-i18n review approve`.
 */
export type ReviewLock = {
  schemaVersion: 1;
  keySource: string;
  locales: Record<string, Record<string, Record<string, ReviewRecord>>>;
};
export type ReviewRecord = { source: string; text: string; approvedAt: string; by?: string };

/** Why a key needs work, most urgent first. */
export type ReviewReason = 'missing' | 'source-changed' | 'edited' | 'never-reviewed';
export type ReviewTask = {
  ns: string;
  key: string;
  reason: ReviewReason;
  /** The source changed since this key was approved (also when reason is missing: the remaining forms are stale). */
  sourceChanged: boolean;
  critical: boolean;
  /** The source forms (a plural key has several). */
  source: Record<string, string>;
  /** The current translation forms, or null when there are none. */
  current: Record<string, string> | null;
  /** Placeholders every form must keep. */
  placeholders: string[];
};
export type ReviewState = { tasks: ReviewTask[]; reviewed: number; obsolete: string[] };

const DIGEST = /^sha256:[0-9a-f]{64}$/;
const base = (k: string) => k.replace(PLURAL_SUFFIX, '');

/** Forms of each key, grouped by key (plural forms under their base key), in key order. */
function groups(tree: Tree): Map<string, Record<string, string>> {
  const out = new Map<string, Record<string, string>>();
  for (const [k, v] of [...flattenTree(tree)].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const g = out.get(base(k)) ?? bare<string>();
    g[k] = v;
    out.set(base(k), g);
  }
  return out;
}
const digest = (forms: Record<string, string>) => `sha256:${createHash('sha256').update(JSON.stringify(Object.entries(forms).sort(([a], [b]) => (a < b ? -1 : 1)))).digest('hex')}`;

const usableTree = (t: unknown): Tree => (t && typeof t === 'object' && !Array.isArray(t) ? (t as Tree) : {});

/**
 * Keys of the source group that `tag` lacks, or lacks a plural form of (the forms its own language needs).
 * Decided from the keys themselves: keys may contain spaces (sentence keys), so messages are never parsed.
 */
function missingKeys(tag: string, src: Map<string, Record<string, string>>, tgt: Map<string, Record<string, string>>): Set<string> {
  const categories = pluralCategories(tag);
  const out = new Set<string>();
  for (const [key, forms] of src) {
    const have = tgt.get(key);
    const plural = Object.keys(forms).some((k) => PLURAL_SUFFIX.test(k));
    const complete = !!have && (plural ? categories.every((c) => Object.hasOwn(have, `${key}_${c}`)) : Object.hasOwn(have, key));
    if (!complete) out.add(key);
  }
  return out;
}

/** The record of a key, looked up on own properties only (a key may be called `constructor`). */
const recordOf = (lock: ReviewLock, tag: string, ns: string, key: string): ReviewRecord | undefined => {
  const l = Object.hasOwn(lock.locales, tag) ? lock.locales[tag]! : undefined;
  const n = l && Object.hasOwn(l, ns) ? l[ns]! : undefined;
  return n && Object.hasOwn(n, key) ? n[key] : undefined;
};
const bare = <T>(): Record<string, T> => Object.create(null) as Record<string, T>;

function lockPath(app: LoadedApp): string {
  const rel = app.config.reviewLock;
  if (!rel) throw new ReviewSetupError('review needs "reviewLock" in the config, e.g. "reviewLock": "locales/review.lock.json"');
  return rel;
}
export class ReviewSetupError extends Error {}

/** The review lock, an empty one when the file does not exist yet, or an error describing what is wrong. */
export function readReviewLock(app: LoadedApp): ReviewLock {
  const rel = lockPath(app);
  const file = app.path(rel);
  const empty: ReviewLock = { schemaVersion: 1, keySource: app.rawRegistry.keySource, locales: {} };
  if (!existsSync(file)) return empty;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`${rel}: not JSON (${(e as Error).message})`);
  }
  const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  const fail = (what: string) => new Error(`${rel}: ${what}`);
  if (!obj(raw) || raw.schemaVersion !== 1) throw fail('schemaVersion must be 1');
  for (const k of Object.keys(raw)) if (!['schemaVersion', 'keySource', 'locales'].includes(k)) throw fail(`unknown field ${k}`);
  if (raw.keySource !== app.rawRegistry.keySource) throw fail(`keySource ${String(raw.keySource)} is not the registry's ${app.rawRegistry.keySource}`);
  if (!obj(raw.locales)) throw fail('locales must be an object');
  for (const [tag, nss] of Object.entries(raw.locales)) {
    if (!obj(nss)) throw fail(`${tag} must be an object`);
    for (const [ns, keys] of Object.entries(nss)) {
      if (!obj(keys)) throw fail(`${tag}/${ns} must be an object`);
      for (const [key, r] of Object.entries(keys)) {
        const ok =
          obj(r) &&
          typeof r.source === 'string' && DIGEST.test(r.source) &&
          typeof r.text === 'string' && DIGEST.test(r.text) &&
          typeof r.approvedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.approvedAt) &&
          (r.by === undefined || typeof r.by === 'string') &&
          Object.keys(r).every((f) => ['source', 'text', 'approvedAt', 'by'].includes(f));
        if (!ok) throw fail(`bad record ${tag}/${ns}: ${key}`);
      }
    }
  }
  const l = raw as unknown as ReviewLock;
  return l as ReviewLock;
}

/** What a language needs before its text can be called reviewed. */
export function reviewState(app: LoadedApp, tag: string, lock: ReviewLock = readReviewLock(app)): ReviewState {
  const source = app.rawRegistry.keySource;
  const style = app.config.interpolation ?? 'single';
  const critical = new Set(app.config.critical ?? []);
  const tasks: ReviewTask[] = [];
  const obsolete: string[] = [];
  let reviewed = 0;
  for (const ns of app.namespaces) {
    const srcTree = app.readNs(source, ns) ?? {};
    const src = groups(srcTree);
    const tgt = groups(usableTree(app.readNs(tag, ns)));
    const lacking = missingKeys(tag, src, tgt);
    for (const [key, forms] of src) {
      const current = tgt.get(key) ?? null;
      const rec = recordOf(lock, tag, ns, key);
      let reason: ReviewReason | null = null;
      if (lacking.has(key) || !current) reason = 'missing';
      else if (!rec) reason = 'never-reviewed';
      else if (rec.source !== digest(forms)) reason = 'source-changed';
      else if (rec.text !== digest(current!)) reason = 'edited';
      if (reason) tasks.push({ ns, key, reason, sourceChanged: !!rec && rec.source !== digest(forms), critical: critical.has(ns), source: forms, current, placeholders: placeholdersOf(Object.values(forms).join(' '), style).filter((p) => p !== 'count') });
      else reviewed++;
    }
  }
  const records = Object.hasOwn(lock.locales, tag) ? lock.locales[tag]! : {};
  for (const ns of Object.keys(records)) {
    const src = app.namespaces.includes(ns) ? groups(app.readNs(source, ns) ?? {}) : new Map();
    for (const key of Object.keys(records[ns]!)) if (!src.has(key)) obsolete.push(`${ns}.${key}`);
  }
  tasks.sort((x, y) => (x.ns === y.ns ? (x.key < y.key ? -1 : 1) : x.ns < y.ns ? -1 : 1));
  return { tasks, reviewed, obsolete };
}

/**
 * `check` with a review lock: a language the registry calls `reviewed` must have every present key
 * approved against the current source. Errors with `release`, one summary note otherwise. Missing keys
 * are `check`'s own errors and are not repeated here.
 */
export function checkReviewLock(app: LoadedApp, release: boolean): { errors: string[]; notes: string[] } {
  const errors: string[] = [];
  const notes: string[] = [];
  if (!app.config.reviewLock) return { errors, notes };
  let lock: ReviewLock;
  try {
    lock = readReviewLock(app);
  } catch (e) {
    return { errors: [(e as Error).message], notes };
  }
  for (const entry of app.registry.locales) {
    if (entry.tag === app.rawRegistry.keySource) continue;
    const st = entry.reviewStatus === 'reviewed' ? reviewState(app, entry.tag, lock) : null;
    if (st) {
      const open = st.tasks.filter((t) => t.reason !== 'missing');
      const n = (r: ReviewReason) => open.filter((t) => t.reason === r).length;
      const text: Record<string, string> = { 'source-changed': 'source changed since review', edited: 'edited after review', 'never-reviewed': 'never reviewed' };
      if (release) for (const t of open) errors.push(`${entry.tag}/${t.ns}: ${t.key} ${text[t.reason]}`);
      else if (open.length) notes.push(`${entry.tag}: ${open.length} key(s) need review (${n('source-changed')} source changed, ${n('edited')} edited after review, ${n('never-reviewed')} never reviewed): universal-i18n review brief ${entry.tag}`);
    }
    const obsolete = st ? st.obsolete : reviewState(app, entry.tag, lock).obsolete;
    if (obsolete.length) notes.push(`${entry.tag}: ${obsolete.length} review record(s) for keys no longer in the source (${obsolete.join(', ')}): run universal-i18n review approve ${entry.tag}`);
  }
  return { errors, notes };
}

/**
 * A person approves the current translation of `tag` (all namespaces, or `namespaces`). Refuses the whole
 * approval when any text in scope is broken (placeholders, plural forms, empty, foreign script). Keys out of
 * scope and keys already approved with unchanged text keep their record; obsolete records of `tag` are dropped.
 */
export function approveReview(app: LoadedApp, tag: string, opts: { namespaces?: string[]; by?: string; today?: string } = {}): { approved: number; errors: string[] } {
  const source = app.rawRegistry.keySource;
  if (tag === source) throw new ReviewSetupError(`${tag} is the key source: there is nothing to review`);
  if (!app.registry.entry(tag)) throw new ReviewSetupError(`${tag} is not in the registry`);
  const scope = opts.namespaces?.length ? [...new Set(opts.namespaces)] : app.namespaces;
  for (const ns of scope) if (!app.namespaces.includes(ns)) throw new ReviewSetupError(`${ns} is not a namespace of the key source`);
  const lock = readReviewLock(app);
  const errors: string[] = [];
  for (const ns of scope) {
    const tgt = app.readNs(tag, ns);
    if (tgt) errors.push(...analyzeNamespace(tag, ns, app.readNs(source, ns) ?? {}, tgt, validateOptions(app)).errors);
  }
  if (errors.length) return { approved: 0, errors };
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const prev = Object.hasOwn(lock.locales, tag) ? lock.locales[tag]! : {};
  const next = bare<Record<string, ReviewRecord>>();
  let approved = 0;
  // Out of scope stays exactly as it was, including namespaces the source no longer has; a full approval drops those.
  if (opts.namespaces?.length) for (const ns of Object.keys(prev)) if (!scope.includes(ns)) next[ns] = prev[ns]!;
  for (const ns of scope) {
    const srcTree = app.readNs(source, ns) ?? {};
    const src = groups(srcTree);
    const tgt = groups(usableTree(app.readNs(tag, ns)));
    const lacking = missingKeys(tag, src, tgt);
    const recs = bare<ReviewRecord>();
    for (const [key, forms] of src) {
      const current = tgt.get(key);
      // Only complete translations are approved; a missing key or plural form stays a task.
      if (!current || lacking.has(key)) continue;
      const rec = { source: digest(forms), text: digest(current) };
      const old = recordOf(lock, tag, ns, key);
      recs[key] = old && old.source === rec.source && old.text === rec.text ? old : { ...rec, approvedAt: today, ...(opts.by ? { by: opts.by } : {}) };
      approved++;
    }
    if (Object.keys(recs).length) next[ns] = recs;
  }
  lock.locales[tag] = next;
  const file = app.path(lockPath(app));
  mkdirSync(dirname(file), { recursive: true });
  // Sorted at every level, so the file only changes where an approval did.
  const sorted = (o: Record<string, unknown>, depth: number): unknown =>
    depth === 0 ? o : Object.fromEntries(Object.keys(o).sort().map((k) => [k, sorted(o[k] as Record<string, unknown>, depth - 1)]));
  writeFileSync(file, `${JSON.stringify({ schemaVersion: 1, keySource: lock.keySource, locales: sorted(lock.locales, 3) }, null, 2)}\n`);
  return { approved, errors };
}
