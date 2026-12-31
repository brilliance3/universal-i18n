import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { canonicalizeLocale } from '@universal-i18n/core';
import type { LoadedApp } from './config';

/**
 * Layout results of a real render by design-system (`bds render --locales … --json`), read into check.
 * Only the rules where translated text breaks a screen count here; contrast, target size and names stay
 * with design-system.
 */
export const LAYOUT_RULES = ['render/overflow-x', 'render/text-clipped', 'render/load-failed', 'render/page-error'] as const;

export type RenderFinding = { locale: string; route: string | null; viewport: string; rule: string; severity: string; selector: string | null; detail: string | null };

export type RenderEvidence = {
  tool: string;
  toolVersion: string | null;
  report: string;
  reportSha256: string;
  status: 'pass' | 'fail' | 'not-run';
  browser: string | null;
  /** Per rendered locale: screens and layout findings (high or medium severity). */
  locales: Array<{ locale: string; registered: boolean; screens: number; findings: number }>;
  /** Shipped languages with no rendered screen. */
  notRendered: string[];
  findings: RenderFinding[];
};

export class RenderEvidenceError extends Error {}

type BdsScreen = { route?: string | null; viewport?: { width?: number; height?: number }; locale?: string | null; findings?: Array<{ rule?: string; severity?: string; selector?: string; detail?: string }> };
type BdsReport = { schemaVersion?: string; kind?: string; status?: string; tool?: { id?: string; version?: string }; screens?: BdsScreen[]; evidence?: { browser?: string | null } };

export function readRenderEvidence(app: LoadedApp, file: string): RenderEvidence {
  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch {
    throw new RenderEvidenceError(`${file}: cannot be read`);
  }
  let r: BdsReport;
  try {
    r = JSON.parse(raw);
  } catch {
    throw new RenderEvidenceError(`${file}: not JSON (save the output of bds render --json)`);
  }
  if (r?.kind !== 'bds.render' || typeof r.schemaVersion !== 'string' || !/^1\./.test(r.schemaVersion) || !Array.isArray(r.screens)) {
    throw new RenderEvidenceError(`${file}: not a design-system render report (kind bds.render, schemaVersion 1.x)`);
  }
  const tags = new Map(app.registry.locales.map((l) => [canonicalizeLocale(l.tag) ?? l.tag, l.tag]));
  const per = new Map<string, { locale: string; registered: boolean; screens: number; findings: number }>();
  const findings: RenderFinding[] = [];
  for (const s of r.screens) {
    // design-system sets the browser locale; map it back to the registry tag (en-US → en when only en is registered).
    // Pseudo locales (en-XA, ar-XB) stay themselves: never registered, never folded into a language.
    const c = canonicalizeLocale(s.locale ?? '') ?? s.locale ?? 'unknown';
    const tag = tags.get(c) ?? (/-X[A-Z]$/.test(c) ? c : tags.get(c.split('-')[0]!)) ?? c;
    const row = per.get(tag) ?? { locale: tag, registered: tags.has(canonicalizeLocale(tag) ?? tag), screens: 0, findings: 0 };
    row.screens += 1;
    for (const f of s.findings ?? []) {
      if (!LAYOUT_RULES.includes(f.rule as (typeof LAYOUT_RULES)[number]) || (f.severity !== 'high' && f.severity !== 'medium')) continue;
      row.findings += 1;
      findings.push({ locale: tag, route: s.route ?? null, viewport: `${s.viewport?.width ?? '?'}x${s.viewport?.height ?? '?'}`, rule: f.rule!, severity: f.severity, selector: f.selector ?? null, detail: f.detail ?? null });
    }
    per.set(tag, row);
  }
  const locales = [...per.values()].sort((a, b) => a.locale.localeCompare(b.locale));
  const rendered = r.status === 'pass' || r.status === 'fail';
  return {
    tool: r.tool?.id ?? 'design-system',
    toolVersion: r.tool?.version ?? null,
    report: file,
    reportSha256: createHash('sha256').update(raw).digest('hex'),
    status: !rendered ? 'not-run' : findings.length ? 'fail' : 'pass',
    browser: r.evidence?.browser ?? null,
    locales,
    notRendered: app.registry.bundledLocales.filter((t) => !per.has(t)),
    findings,
  };
}

/**
 * check errors for the layout findings of registered languages, named by language (`ar: …`) like the other
 * per-language errors. Findings of unregistered locales (pseudo en-XA) are in the evidence, not errors.
 */
export function renderErrors(e: RenderEvidence): string[] {
  const registered = new Set(e.locales.filter((l) => l.registered).map((l) => l.locale));
  return e.findings.filter((f) => registered.has(f.locale)).map((f) => `${f.locale}: ${f.rule} on ${f.route ?? '(page)'} at ${f.viewport}${f.selector ? ` (${f.selector})` : ''}${f.detail ? `: ${f.detail}` : ''}`);
}
