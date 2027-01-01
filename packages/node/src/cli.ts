/**
 * universal-i18n check [--release] [--json] [--config <file>]   CI gate (exit 1 on any problem; --json: one report on stdout)
 * universal-i18n --version                            the installed version
 * universal-i18n generate [--config <file>]            writes key types, resources, native locale lists
 * universal-i18n audit [--strict] [--json]              hard-coded text, dynamic and unused keys, physical CSS (report only)
 *   without a config: audit [--source ko] [--dir src]... scans source files only, writes nothing
 * universal-i18n review brief <locale> [--json]          what needs translation or review (needs "reviewLock")
 * universal-i18n review approve <locale> [--ns <ns>]... [--by <name>]   a person approves the current text
 * universal-i18n scan [--json] [--dir <catalogs>] [--source <lang>] [--src <dir>]...   no config: finds the catalogs, guesses the base language, reports (read-only)
 * universal-i18n init [--source ko] [--all] [--interpolation single|double]   first files for an app without i18n
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { CONFIG_FILE, loadApp, type LoadedApp } from './config';
import { generatedFiles, runCheck } from './check';
import { auditApp, auditSources, formatAudit, type AuditResult } from './audit';
import { languageFacts, pseudoCatalog } from '@universal-i18n/core';
import { initApp } from './init';
import { readRenderEvidence, renderErrors, RenderEvidenceError, type RenderEvidence } from './render-evidence';
import { exportStoreListings, storeBrief } from './store';
import { DeltaSetupError, formatDelta, sourceDelta } from './delta';
import { checkErrorReport, checkReport, formatLocaleDetail, formatLocaleReport, toolVersion } from './report';
import { formatScan, languageTag, scanApp } from './scan';
import { approveReview, readReviewLock, ReviewSetupError, reviewState } from './review';
import type { InterpolationStyle } from '@universal-i18n/core';

const USAGE = 'usage: universal-i18n <--version | check [--release] [--json] [--render <bds-report.json>] | pseudo --out <dir> [--rtl] | store export --out <dir> | store brief [--json] | generate | audit [--strict] [--json] [--source ko] [--dir src] | report [--release] [<locale>] | delta --since <git-ref> [--json] [<locale>] | review brief <locale> [--json] | review approve <locale> [--ns <ns>]... [--by <name>] | scan [--json] [--dir <catalogs>] [--source <lang>] [--src <dir>]... | init [--source ko] [--all] [--interpolation single|double]> [--config universal-i18n.config.json]';

export function main(argv: string[], cwd: string = process.cwd()): number {
  const [cmd, ...rest] = argv;
  if (cmd === '--version') {
    try {
      console.log(toolVersion());
      return 0;
    } catch (e) {
      console.error((e as Error).message);
      return 2;
    }
  }
  // Paths in error messages relative to where the command ran, so a report does not depend on the checkout path.
  const relativeTo = (m: string) => m.split(`${resolve(cwd)}/`).join('');
  const usage = (m: string) => {
    console.error(`universal-i18n ${m}`);
    console.error(USAGE);
    return 2;
  };
  const opt = (name: string) => {
    const i = rest.indexOf(`--${name}`);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  if (cmd === 'init') {
    const interpolation = opt('interpolation');
    if (interpolation && interpolation !== 'single' && interpolation !== 'double') {
      console.error('universal-i18n init: --interpolation is single or double');
      return 2;
    }
    try {
      for (const f of initApp(cwd, { source: opt('source'), all: rest.includes('--all'), interpolation: interpolation as InterpolationStyle | undefined })) console.log(`wrote ${f}`);
    } catch (e) {
      console.error(`universal-i18n init: ${(e as Error).message}`);
      return 1;
    }
    console.log('next: move the app text into the source catalog, then run audit and check');
    return 0;
  }
  if (cmd === 'scan') {
    // Read-only, no config needed: finds the catalogs itself. Exit 0 pass, 1 problems in shipped languages, 2 nothing to compare.
    const source = opt('source');
    if (source && !languageTag(source)) return usage(`scan: --source ${source} is not a language tag`);
    const dir = opt('dir');
    if (dir && !existsSync(resolve(cwd, dir))) return usage(`scan: --dir ${dir} does not exist`);
    const sources = rest.flatMap((a, i) => (a === '--src' && rest[i + 1] ? [rest[i + 1]!] : []));
    const r = scanApp({ root: cwd, catalogs: dir, source, sources });
    if (rest.includes('--json')) console.log(JSON.stringify(r, null, 2));
    else console.log(formatScan(r));
    return r.status === 'pass' ? 0 : r.status === 'fail' ? 1 : 2;
  }
  const configPath = opt('config') ?? CONFIG_FILE;
  if (cmd === 'audit' && !opt('config') && !existsSync(resolve(cwd, configPath))) {
    // An app that has no i18n files yet: scan its sources without creating anything.
    const source = opt('source') ?? 'ko';
    if (!languageFacts(source)) {
      console.error(`universal-i18n audit: --source ${source} is not in the 39-language list`);
      return 2;
    }
    const dirs = rest.flatMap((a, i) => (a === '--dir' && rest[i + 1] ? [rest[i + 1]!] : []));
    const r = auditSources({ root: cwd, keySource: source, audit: dirs.length ? { dirs } : undefined });
    const note = `no ${CONFIG_FILE}: scanned ${dirs.length ? dirs.join(', ') : 'src'} as a ${source} app; unused keys and right-to-left CSS need the config (npx universal-i18n init)`;
    return printAudit(r, rest, note);
  }
  const json = cmd === 'check' && rest.includes('--json');
  let app;
  try {
    app = loadApp(resolve(cwd, configPath));
  } catch (e) {
    console.error(`universal-i18n: ${(e as Error).message}`);
    if (json) console.log(JSON.stringify(checkErrorReport(relativeTo((e as Error).message), { release: rest.includes('--release') }), null, 2));
    console.error(USAGE);
    return 2;
  }
  if (cmd === 'audit') return printAudit(auditApp(app), rest);
  if (cmd === 'review') return review(app, rest);
  if (cmd === 'delta') {
    // Informational: exit 0 whatever changed; 2 for a bad ref, option or language.
    const args = rest.filter((a, i) => a !== '--config' && rest[i - 1] !== '--config');
    let since: string | undefined;
    let asJson = false;
    const tags: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i]!;
      if (a === '--json') asJson = true;
      else if (a === '--since') {
        since = args[++i];
        if (!since || since.startsWith('--')) since = undefined;
        if (since === undefined) return usage('delta: --since needs a git ref (a commit, branch or tag)');
      } else if (a.startsWith('--')) return usage(`delta: unknown option ${a}`);
      else tags.push(a);
    }
    if (!since) return usage('delta: --since <git-ref> is required');
    if (tags.length > 1) return usage('delta: one language at most');
    if (tags[0] && (!app.registry.entry(tags[0]) || tags[0] === app.rawRegistry.keySource)) return usage(`delta: ${tags[0]} is not a translated language in the registry`);
    try {
      const d = sourceDelta(app, since);
      if (tags[0]) d.languages = d.languages.filter((l) => l.tag === tags[0]);
      console.log(asJson ? JSON.stringify(d, null, 2) : formatDelta(d));
      return 0;
    } catch (e) {
      console.error(`universal-i18n ${e instanceof DeltaSetupError ? 'delta' : ''}: ${relativeTo((e as Error).message)}`.replace(' :', ':'));
      return 2;
    }
  }
  if (cmd === 'report') {
    // Informational: exit 0 whatever it finds (check is the gate). A language lists the texts behind its counts.
    const args = rest.filter((a, i) => a !== '--config' && rest[i - 1] !== '--config');
    const unknown = args.filter((a) => a.startsWith('--') && a !== '--release');
    const tags = args.filter((a) => !a.startsWith('--'));
    if (unknown.length || tags.length > 1) {
      console.error(`universal-i18n report: ${unknown.length ? `unknown option ${unknown[0]}` : 'one language at most'}`);
      console.error(USAGE);
      return 2;
    }
    if (tags[0] && !app.registry.entry(tags[0])) {
      console.error(`universal-i18n report: ${tags[0]} is not in the registry`);
      return 2;
    }
    try {
      console.log(tags[0] ? formatLocaleDetail(app, tags[0]) : formatLocaleReport(checkReport(app, { release: rest.includes('--release') })));
    } catch (e) {
      console.error(`universal-i18n: ${relativeTo((e as Error).message)}`);
      return 2;
    }
    return 0;
  }
  if (cmd === 'store') {
    const sub = rest[0];
    if (!app.config.storeListing) {
      console.error('universal-i18n store: set "storeListing": { "dir": "store/listing" } in the config first');
      return 2;
    }
    try {
      if (sub === 'export') {
        const out = opt('out');
        if (!out || out.startsWith('--')) return usage('store export: --out <dir> is required (e.g. fastlane/metadata)');
        const r = exportStoreListings(app, resolve(cwd, out));
        if (r.errors.length) {
          console.error(r.errors.join('\n'));
          console.error(`\nnothing written: fix the ${r.errors.length} problem(s) above first`);
          return 1;
        }
        for (const f of r.files) console.log(`wrote ${out}/${f}`);
        return 0;
      }
      if (sub === 'brief') {
        const b = storeBrief(app);
        if (rest.includes('--json')) console.log(JSON.stringify(b, null, 2));
        else {
          console.log(`store listings to write or fix: ${b.languages.length}${b.sourceListing ? '' : ` (no ${b.source} listing to translate from)`}`);
          for (const l of b.languages) console.log(`- ${l.tag} (App Store ${l.appStore ?? 'none'}, Google Play ${l.googlePlay ?? 'none'}): ${l.missing ? 'missing' : l.errors.join('; ')}`);
        }
        return 0;
      }
    } catch (e) {
      console.error(`universal-i18n store: ${(e as Error).message}`);
      return 2;
    }
    return usage('store: export --out <dir> | brief [--json]');
  }
  if (cmd === 'pseudo') {
    // Test catalogs for layout checks before real translations exist: accented, about 40% longer,
    // bracketed (⟦…⟧) so cut-off or hard-coded text shows; --rtl also writes a right-to-left one.
    // Written outside the catalog folder (never registered, never shipped).
    const oi = rest.indexOf('--out');
    const out = oi >= 0 ? rest[oi + 1] : undefined;
    const unknown = rest.filter((a, i) => a.startsWith('--') && !['--out', '--rtl', '--config'].includes(a) && rest[i - 1] !== '--config');
    if (!out || out.startsWith('--') || unknown.length) {
      console.error(`universal-i18n pseudo: ${unknown.length ? `unknown option ${unknown[0]}` : '--out <dir> is required'}`);
      return 2;
    }
    const dir = resolve(cwd, out);
    if (dir === app.catalogDir || dir.startsWith(app.catalogDir + '/')) {
      console.error('universal-i18n pseudo: --out must be outside the catalog folder (pseudo text is never shipped)');
      return 2;
    }
    const source = app.rawRegistry.keySource;
    const sets: Array<[string, boolean]> = [['en-XA', false], ...(rest.includes('--rtl') ? [['ar-XB', true] as [string, boolean]] : [])];
    for (const [tag, rtl] of sets) {
      for (const ns of app.namespaces) {
        // The app's own layout, so the files can be loaded like its catalogs.
        const p = app.config.catalogLayout === 'flat' ? join(dir, `${ns}.${tag}.json`) : join(dir, tag, `${ns}.json`);
        mkdirSync(dirname(p), { recursive: true });
        writeFileSync(p, JSON.stringify(pseudoCatalog((app.readNs(source, ns) ?? {}) as Record<string, string>, { rtl }), null, 2) + '\n');
      }
      console.log(`wrote ${out} ${tag} (${app.namespaces.length} namespace(s)${rtl ? ', right-to-left' : ''})`);
    }
    return 0;
  }
  if (cmd === 'generate') {
    for (const f of generatedFiles(app)) {
      const p = app.path(f.path);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, f.content);
      console.log(`wrote ${f.path}`);
    }
    return 0;
  }
  if (cmd === 'check') {
    const release = rest.includes('--release');
    let render: RenderEvidence | undefined;
    const ri = rest.indexOf('--render');
    if (ri >= 0) {
      const file = rest[ri + 1];
      try {
        if (!file || file.startsWith('--')) throw new RenderEvidenceError('--render needs the file holding bds render --json output');
        render = readRenderEvidence(app, resolve(cwd, file));
        render.report = file;
      } catch (e) {
        if (!(e instanceof RenderEvidenceError)) throw e;
        console.error(`universal-i18n check: ${e.message}`);
        if (json) console.log(JSON.stringify(checkErrorReport(e.message, { release }), null, 2));
        return 2;
      }
    }
    if (json) {
      // One JSON document on stdout, nothing else; the exit code is the same as without --json.
      let report;
      try {
        report = checkReport(app, { release, render });
      } catch (e) {
        // A catalog that is not JSON: still one JSON document, as a config error (exit 2).
        console.error(`universal-i18n: ${(e as Error).message}`);
        console.log(JSON.stringify(checkErrorReport(relativeTo((e as Error).message), { release }), null, 2));
        return 2;
      }
      console.log(JSON.stringify(report, null, 2));
      return report.status === 'pass' ? 0 : 1;
    }
    let result;
    try {
      result = runCheck(app, { release });
    } catch (e) {
      // A catalog that is not JSON: name the file instead of a stack trace (as check --json, exit 2).
      console.error(`universal-i18n: ${relativeTo((e as Error).message)}`);
      return 2;
    }
    const { notes } = result;
    const errors = render ? [...result.errors, ...renderErrors(render)] : result.errors;
    if (render) console.log(`note: screens rendered by ${render.tool}${render.browser ? ` (${render.browser})` : ''}: ${render.locales.map((l) => `${l.locale} ${l.screens} screen(s), ${l.findings} layout finding(s)`).join('; ') || 'none'}${render.notRendered.length ? `; not rendered: ${render.notRendered.join(', ')}` : ''}`);
    for (const n of notes) console.log(`note: ${n}`);
    if (errors.length) {
      console.error(errors.join('\n'));
      console.error(`\ni18n check failed${release ? ' (release)' : ''}: ${errors.length} problem(s)`);
      return 1;
    }
    console.log(`i18n check passed${release ? ' (release)' : ''}: ${app.registry.bundledLocales.length} shipped languages × ${app.namespaces.length} namespaces, registry ${app.registry.locales.length} languages`);
    return 0;
  }
  console.error(USAGE);
  return 2;
}

function printAudit(r: AuditResult, rest: string[], note?: string): number {
  if (rest.includes('--json')) console.log(JSON.stringify(note ? { ...r, note } : r, null, 2));
  else console.log(`${note ? `note: ${note}\n` : ''}${formatAudit(r)}`);
  if (rest.includes('--strict') && r.blocking) {
    console.error(`\ni18n audit failed (strict): ${r.blocking} hard-coded text(s)`);
    return 1;
  }
  return 0;
}

function review(app: LoadedApp, rest: string[]): number {
  // --config was used to load the app; everything else is parsed strictly (a wrong flag must not widen an approval).
  const args = rest.filter((a, i) => a !== '--config' && rest[i - 1] !== '--config');
  const [sub, tag, ...flags] = args;
  const bad = (m: string) => {
    console.error(`universal-i18n review: ${m}`);
    console.error(USAGE);
    return 2;
  };
  if ((sub !== 'brief' && sub !== 'approve') || !tag || tag.startsWith('--')) return bad('expected brief <locale> or approve <locale>');
  const namespaces: string[] = [];
  let by: string | undefined;
  let json = false;
  for (let i = 0; i < flags.length; i++) {
    const f = flags[i]!;
    if (sub === 'brief' && f === '--json') json = true;
    else if (sub === 'approve' && (f === '--ns' || f === '--by')) {
      const v = flags[++i];
      if (!v || v.startsWith('--')) return bad(`${f} needs a value`);
      if (f === '--ns') {
        if (!namespaces.includes(v)) namespaces.push(v);
      }
      else if (by !== undefined) return bad('--by given twice');
      else by = v;
    } else return bad(`unknown option ${f}`);
  }
  try {
    if (sub === 'brief') {
      if (!app.registry.entry(tag)) throw new ReviewSetupError(`${tag} is not in the registry`);
      const st = reviewState(app, tag, readReviewLock(app));
      if (json) {
        console.log(JSON.stringify({ schemaVersion: '1.0', kind: 'universal-i18n.review-brief', locale: tag, keySource: app.rawRegistry.keySource, reviewed: st.reviewed, tasks: st.tasks, obsolete: st.obsolete }, null, 2));
      } else {
        console.log(`${tag}: ${st.tasks.length} key(s) to translate or review, ${st.reviewed} reviewed`);
        const forms = (f: Record<string, string>) => Object.entries(f).map(([k, v]) => `${k}: ${v}`).join(' | ');
        for (const t of st.tasks) {
          const why = [t.reason, ...(t.reason === 'missing' && t.sourceChanged ? ['source changed since review'] : []), ...(t.critical ? ['critical'] : [])].join(', ');
          console.log(`- ${t.ns}.${t.key} (${why})${t.placeholders.length ? ` keep {${t.placeholders.join('} {')}}` : ''}\n    source: ${forms(t.source)}${t.current ? `\n    now:    ${forms(t.current)}` : ''}`);
        }
        if (st.obsolete.length) console.log(`obsolete review records: ${st.obsolete.join(', ')}`);
      }
      return 0;
    }
    const r = approveReview(app, tag, { namespaces, by });
    if (r.errors.length) {
      console.error(r.errors.join('\n'));
      console.error(`\nnothing approved: fix the ${r.errors.length} problem(s) above first`);
      return 1;
    }
    console.log(`approved ${r.approved} key(s) of ${tag}${namespaces.length ? ` (${namespaces.join(', ')})` : ''} in ${app.config.reviewLock}`);
    const status = app.registry.entry(tag)!.reviewStatus;
    if (status !== 'reviewed') console.log(`note: ${tag} is still "${status}" in the registry; set reviewStatus to "reviewed" there when the whole language has been reviewed`);
    return 0;
  } catch (e) {
    console.error(`universal-i18n review: ${(e as Error).message}`);
    return e instanceof ReviewSetupError ? 2 : 1;
  }
}
