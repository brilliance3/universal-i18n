# Changelog

Apps pin an exact tag (`github:brilliance3/universal-i18n#vX.Y.Z`). Bump each app's pin in its own PR.

## 0.5.0 — 2027-01-01 (tag pending owner approval)

Added:

- `universal-i18n scan [--json] [--dir <catalogs>] [--source <lang>] [--src <dir>]...`: a read-only localization audit for an app without `universal-i18n.config.json`. Finds the translation files (`<lang>.json`, `<lang>/<ns>.json`, `<ns>.<lang>.json`, sibling folders in parts), guesses the base language with its evidence, and reports per language missing keys, completion (`null` when the base has no keys, never 100% by default), placeholder, plural, empty, extra and foreign-script errors (the rules of `check`), broken text, text identical to the base, long translations (screen-check candidates), plural style and candidates, right-to-left readiness, and through the `audit` rules hard-coded text, dynamic and unused keys. Every guess has a confidence (`high`/`medium`/`low`) and the report lists its limitations. Writes nothing. JSON: [`schemas/scan-report.schema.json`](schemas/scan-report.schema.json) (`kind: "universal-i18n.scan"`, `schemaVersion: "1.0"`, `mode: "zero-config"`, `readOnly: true`); `coverage[]`, `errors[]` and `audit` have the shapes of `check --json` and `audit --json`. Exit 0 pass, 1 errors in shipped languages, 2 nothing to compare (status `unknown`).
- Node API: `scanApp`, `formatScan`, `languageTag`, `SCAN_REPORT_SCHEMA_VERSION` and their types.

Fixed: `audit` skips a broken symbolic link (such as Capacitor's `ios/App/CapApp-SPM/symlinks`) instead of stopping with ENOENT, and does not follow linked folders.

Unchanged: `check`, `check --json` (schema 1.1), `audit`, `audit --json`, exit codes. An `unused-key` finding for a catalog without namespaces (only possible through the Node API or `scan`) reads `key` instead of `:key`.

Compared on three real apps (read-only; numbers in [`docs/BADS_HANDOFF.md`](docs/BADS_HANDOFF.md)): per-language keys and translated counts equal those of `check` with a config on two apps and of the app's own checker on the third.

## 0.4.0 — 2026-12-31 (tag pending owner approval)

Added:

- Registered vs release-ready languages: `check --json` (schema **1.1**, additive: every 1.0 field keeps its meaning; a consumer pinning `"1.0"` must accept `1.x`) lists `locales.releaseReady` and, per language, `releaseReady` and `releaseBlockers` (`not-active`, `unreviewed`, `missing-keys`, `critical-missing`, `broken-text`, `review-outdated`, `catalog-files`, `release-check-failed`). Release-ready needs the release check to pass for that language, with or without `--release`. Machine and draft text are never release-ready.
- Texts for a person to judge, counted per language and never failing `check`: `sameAsSource` (translation identical to source text with words in it) and `inconsistent` (one source text translated differently under different keys); `sourceDuplicates` counts source texts used by several keys.
- `universal-i18n report [--release] [<lang>]`: the per-language completeness table, and with a language the texts behind its counts.
- `universal-i18n delta --since <git-ref> [--json] [<lang>]`: source keys added, changed and removed since a git ref, and per language which keys to `translate` (missing, or older than the source change) and which to `review` (translated in the same change), with the source characters to translate against retranslating everything ([`schemas/delta.schema.json`](schemas/delta.schema.json)). Only changed text needs to reach a translation tool.
- `check --render <bds-report.json>`: layout results of a real design-system render (`bds render --locales … --json`, headless Chromium) read into check. Clipped text, sideways scrolling, failed loads and page errors of a registered language are check errors named by language and block its release-ready; `check --json` records them in `runtime.render` (`runtime.screens` `pass`/`fail`). A browser locale maps to the registry as the app resolves it (zh-TW → zh-Hant, en-US → en), else to the only registry language of that language (pt → pt-BR); only active languages gate, by the finding's own locale; unmatched locales are listed in `runtime.render.unmatched` and a limitation. Pseudo locales are recorded, never gating. Node API: `readRenderEvidence`, `renderErrors`, `LAYOUT_RULES`.
- Store listings (`storeListing`): App Store / Google Play text per language checked against the stores' character limits (`check`; a shipped language without one fails `check --release`), store codes for the 39 languages, `store export --out <dir>` (fastlane layout) and `store brief [--json]`. Node API: `checkStoreListings`, `exportStoreListings`, `storeBrief`, `storeLocale`, `STORE_LOCALES`, `STORE_FIELDS`.
- `universal-i18n pseudo --out <dir> [--rtl]`: pseudo `en-XA` (and right-to-left `ar-XB`) catalogs from the key source for layout tests, written outside the catalog folder.
- `audit` kind `locale-format` (never blocking): `toLocale*String()` and `Intl` without a locale, and currency symbols glued to numbers.
- Region apart from the UI language: `resolveLocaleSettings` (core) resolves the UI language, content language and formatting region together without one changing another; `formattingLocale(ui, region)` (English UI in Korea → `en-KR`), `regionOf`, `normalizeRegion`, `RegionPreference`. Device region: `readDeviceRegion` (expo, `regionCode` from expo-localization), `browserRegion` (react).
- Node API: `sourceDelta`, `formatDelta`, `DeltaSetupError`, `DELTA_SCHEMA_VERSION` and their types; `formatLocaleReport`, `formatLocaleDetail`, `translationQuality`, `sourceDuplicates`, type `ReleaseBlocker`.

Fixed: `pseudoLocalize` keeps i18next `{{value, format}}`, `$t(ns:key)` nesting and markup tags intact (they were accented and broken).

Fixed: plain `check` names a catalog that is not JSON (exit 2) instead of printing a stack trace.

Unchanged: `check` without `--json`, `audit --json`, exit codes.

Docs: [`docs/BADS_HANDOFF.md`](docs/BADS_HANDOFF.md) — lock values, the BADS Orchestrator adapter change and its verification for this version.

Compatibility (read before bumping a pin):

- `check --json` now says `schemaVersion: "1.1"`, and `CHECK_REPORT_SCHEMA_VERSION` is `'1.1'`. Every 1.0 field keeps its meaning; `runtime.screens` can be `pass`/`fail` only with `--render`. A consumer that pins `"1.0"` or rejects extra properties must accept `1.x` (the BADS Orchestrator validates with the schema of the pinned commit, so it reads 1.1 as long as the lock says so).
- TypeScript: `LocaleCoverage` and `CheckReport` gained required fields; code that only reads them is unaffected, code that builds them must add the fields. `CheckReport.runtime.screens` widened to `'not-run' | 'pass' | 'fail'`.
- `audit --json` may list `locale-format` findings; `blocking` still counts hard-coded text only.
- New config keys (`storeListing`) and options (`--render`) change nothing unless used.

## 0.3.0

Added (BADS master spec I18-01, I18-02 and I18-06; BADS-Orchestrator INTEGRATION.md "universal-i18n: check에 JSON 출력과 --version이 없습니다"):

- `universal-i18n --version` prints the installed version (read from the package's own package.json, so npm and pnpm installs agree; `check:consumer` checks both).
- `check --json`: one report on stdout, schema `schemas/check-report.schema.json` (now in the package). Same errors and exit codes as `check`; a config error answers with `status: "error"` and exit 2. Adds registered / shipped / remote / planned / disabled languages, per-language coverage (`keys`, `translated`, `missing`, `criticalMissing`, `problems`), `targetCommit` and `worktreeDirty` (null outside git, never guessed), `runtime: {screens, devices}` always `not-run`, and a time-independent `contentDigest`.
- `targetCommit` is set only when the registry is tracked in that checkout (an enclosing repo that ignores the app is not the app's commit). `worktreeDirty` covers the app folder, registry, catalogs, generated files and native strings, even outside the app folder. `GIT_DIR`-style variables from the caller are ignored.
- A catalog that is not JSON gives `status: "error"` with exit 2 in `--json` mode (still one JSON document). Error paths are relative, so the digest does not depend on the checkout path.
- The schema is importable: `universal-i18n/schemas/check-report.schema.json`.
- Node API: `checkReport`, `checkErrorReport`, `localeCoverage`, `toolVersion`, `CHECK_REPORT_SCHEMA_VERSION`, types `CheckReport` and `LocaleCoverage`; `analyzeNamespace` also returns `missingKeys` (keys lacking any form, each plural group once).

Fixed:

- The coverage note of a planned language counted each missing plural form as a key, so a language with many plural forms (Arabic: 6) could show a wrong or negative percentage. It now counts keys.

Unchanged: `check` without `--json` prints the same lines (the Orchestrator reads `i18n check passed`), and `audit --json`.

Added (BADS master spec I18-03, localization delta):

- Config `reviewLock` (opt-in) and the file it names, written by `universal-i18n review approve <lang> [--ns <ns>]... [--by <name>]`: digests of the source and of the approved translation per key ([`schemas/review-lock.schema.json`](schemas/review-lock.schema.json)). Approval is refused when any text in scope is broken, so a changed placeholder cannot be approved; approvals out of scope or unchanged are kept as they were.
- `check` with `reviewLock`: for a `reviewed` language, `source changed since review`, `edited after review` and `never reviewed` are errors with `--release`, a note otherwise; review records of removed keys are noted.
- `universal-i18n review brief <lang> [--json]`: the translation and review tasks with source text, current text, placeholders and critical flag ([`schemas/review-brief.schema.json`](schemas/review-brief.schema.json)).
- Node API: `approveReview`, `checkReviewLock`, `readReviewLock`, `reviewState`, `ReviewSetupError` and their types. 

Unchanged without `reviewLock`. `check --json` includes the review lock in `worktreeDirty`.

Added (nothing changes for apps that do not set the new fields):

- `generated.iosInfoPlistStrings` (Capacitor / native iOS): `generate` writes `<locale>.lproj/InfoPlist.strings` for every shipped language from the `ios` native strings, so the app name and permission prompts (ATT …) are shown in each language. Source: 2026-12-22, five Capacitor apps had only `Base.lproj` (ATT prompt in one language); #C (sign-in sheet showed 'App', gravity_tetris #53).
- `nativeStrings.iosInfoPlist` / `nativeStrings.iosProject`: `check --release` requires text in every shipped language for each user-visible Info.plist key (`NS…UsageDescription`, `CFBundleDisplayName`, `CFBundleName`), the generated strings, and `InfoPlist.strings` plus every shipped language in the Xcode project's `knownRegions`.
- `nativeStrings.androidRes` / `nativeStrings.androidDefaultLocale`: `check --release` requires every `android` key (default `app_name`) with text in `values-<locale>/strings.xml` for every shipped language (also reads `values-b+zh+Hant`, `values-zh-rTW`, `values-iw`, …). Pairs with the generated `locales_config.xml`. Source: request 2 (2026-12-22); marblemaze has only `res/values/`. `androidValuesDirs(tag)` is exported.
- `docs/NATIVE.md`; tests for the existing `nativeStrings` check.

## 0.2.3

Fixed:

- `audit` no longer reports the key of a translate call as hard-coded text in apps whose keys are sentences (`t('설정')`, `tk("구슬 {n}개")`). On marblemaze this was 975 of 1002 findings. A template key with `${…}` is still reported.

## 0.2.2

Added:

- `"catalogLayout": "flat"` in `universal-i18n.config.json`: reads catalogs kept in one folder as `<dir>/<namespace>.<locale>.json`, so an app that already stores its dictionaries that way can use `check`, `generate` and `audit` without moving files. The default, `"folders"`, is unchanged.

Fixed:

- The CLI no longer cuts off output above 64 KB when it is piped (for example `audit --json | jq`). Exit codes are unchanged.

## 0.2.1

Fixed:

- `audit` runs without `universal-i18n.config.json` instead of stopping with a config error: it scans `src` (or each `--dir`) as a `--source ko` app and writes nothing. Unused keys and RTL CSS still need the config.
- `audit` no longer reports ARIA settings such as `aria-live="polite"`, `aria-hidden` or `aria-describedby` ids as text. Only `aria-label`, `aria-description`, `aria-placeholder`, `aria-roledescription` and `aria-valuetext` are checked.

## 0.2.0

Added, nothing breaking (no API, behaviour, stored-format or missing-key policy changes):

- `universal-i18n audit [--strict] [--json]`: finds hard-coded UI text, dynamic keys, unused catalog keys and RTL-unsafe CSS. Configure with the new optional `audit` field (`dirs`, `extensions`, `ignore`, `functions`) in `universal-i18n.config.json`. Mark intended text with `i18n-ignore`.
- `universal-i18n init [--source ko] [--all] [--interpolation single|double]`: sets up config, registry, empty catalogs and generated files in an app without i18n. Never overwrites existing files. With `--all`, the other languages are added as `planned`, not active.
- Claude skill `skills/apply-universal-i18n/SKILL.md` (shipped in the package): the workflow for moving an app onto the package.

## 0.1.0

First release: core, i18next, react, expo and node adapters with the 39-language registry, `generate` and `check`.
