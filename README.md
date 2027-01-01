# universal-i18n

Shared i18n platform for React (Vite) and Expo apps: BCP 47 locale handling, an i18next-based translator with a strict missing-text policy, platform adapters, and a CLI that keeps catalogs honest.

> 여러 앱이 함께 쓰는 다국어 플랫폼. 언어 결정(명시적 선택 → 기기 언어 순서 → 영어), 39개 언어 레지스트리, 번역 검사 CLI, React·Expo 어댑터. 앱은 태그로 버전을 고정해 설치한다.

## BADS (Brilliance App Development System)

이 저장소는 BADS의 한 부분입니다. 저장소 이름은 아래로 통일했고(2026-12), 옛 주소는 GitHub가 새 주소로 넘겨 줍니다.
CLI·플러그인·npm 패키지 이름, import 경로, JSON Schema는 바꾸지 않았습니다.

BADS Orchestrator는 `universal-i18n check --json --config universal-i18n.config.json`의 보고서를 잠근 커밋의 [`schemas/check-report.schema.json`](schemas/check-report.schema.json)으로 검증해 읽고, `audit --json`의 `blocking`을 읽습니다. 버전별 잠금 값, 어댑터에 필요한 변경, 검증 결과는 [docs/BADS_HANDOFF.md](docs/BADS_HANDOFF.md)에 있습니다.

| 저장소 | 옛 이름 | 제공하는 것 |
| --- | --- | --- |
| [brilliance3/design-system](https://github.com/brilliance3/design-system) | `brilliance3/designskill` | 플러그인 `brilliance-design`, CLI `bds` |
| [brilliance3/universal-i18n](https://github.com/brilliance3/universal-i18n) | `brilliance3/brilliance3-universal-i18n-core` | 패키지 `universal-i18n`, CLI `universal-i18n` |
| [brilliance3/cost-optimizer](https://github.com/brilliance3/cost-optimizer) | (변경 없음) | 플러그인 `brilliance-cost`, CLI `bco` |
| [brilliance3/app-auditor](https://github.com/brilliance3/app-auditor) | (변경 없음) | 플러그인 `brilliance-audit`, CLI `baa` |

## Install (in an app)

Pin a tag — never a branch or a range:

```bash
npm install --save-exact "github:brilliance3/universal-i18n#v0.5.0" i18next@26.4.2
```

| Import | What |
|---|---|
| `universal-i18n/core` | BCP 47 canonicalization (works on Hermes), fallback chains (optional source language before English), locale resolution (explicit choice → device languages in order → fallback), RTL, stored-preference formats, the 39-language list, app registry and gates, catalog validation, `{x}` / `{{x}}` placeholders, pseudo-localization, Intl formatting, SHA-256 language packs with offline cache and rollback, UI language vs content (AI) language |
| `universal-i18n/i18next` | Per-app translator: missing non-critical text falls back along the chain and is reported; critical namespaces (payment, legal, sign-in) never fall back; unknown keys render a visible `⟦key⟧` |
| `universal-i18n/react` | `I18nProvider` / `useI18n`, headless language-picker model, browser storage and device languages, `<html lang dir>` |
| `universal-i18n/expo` | Device languages via `expo-localization` (re-read on foreground), choice and pack files via `expo-file-system`, Expo `locales` map and iOS language list |
| `universal-i18n/node` + `universal-i18n` CLI | `check [--release] [--json] [--render <report>]`, `report [<lang>]`, `pseudo --out <dir>`, `delta --since <ref>`, `--version`, `review brief\|approve`, `generate` (key types, resources module, `supported-locales.json`, Android `locales_config.xml`, iOS `<locale>.lproj/InfoPlist.strings` for Capacitor), `audit [--strict] [--json]`, `init [--source ko] [--all]` |

Apps already pinned to the old address (`github:brilliance3/brilliance3-universal-i18n-core#v0.1.0`) keep working: GitHub redirects the old repository name and the tag is the same commit. Switch to the new address when you next bump the pin.

## CLI: audit and init

- `npx universal-i18n check [--release] --json` — the same check and exit code (0 pass, 1 fail, 2 config error), as one JSON report on stdout ([`schemas/check-report.schema.json`](schemas/check-report.schema.json)): the error lines, registered / shipped / planned languages kept apart, per-language key coverage (missing keys, missing critical keys, broken texts), the app's git commit and whether its folder has uncommitted changes, and a `contentDigest` that changes only when the result does. Screens and devices are always `not-run`: check reads files only. Without `--json` the output is unchanged.
- `npx universal-i18n report [--release] [<lang>]` — the per-language completeness table: tier and status, text status (source / reviewed / draft / machine), translated share, missing and critical missing keys, broken texts, texts identical to the source, inconsistent translations, and whether the language is **release-ready**. With a language: the texts behind its "same as source" and "inconsistent" counts. Always exit 0 (`check` is the gate).
- `npx universal-i18n check --render <bds-report.json>` — adds the layout results of a real screen render by [design-system](https://github.com/brilliance3/design-system): run `bds render <dir|localhost URL> --locales ko,en,de,ar,en-XA --json > render.json` (headless Chromium through Playwright, one screen per language, route and viewport), then pass the file. Clipped text, sideways scrolling, failed loads and page errors (`render/text-clipped`, `render/overflow-x`, `render/load-failed`, `render/page-error`, high or medium) of a registered language become check errors named by language (`de: render/text-clipped on / at 360x780 (#buy) …`), so that language is not release-ready. `check --json` records them in `runtime.render` with the report's SHA-256 and the shipped languages that were not rendered; `runtime.screens` is then `pass` or `fail` instead of `not-run`. A rendered browser locale maps to the registry the way the app resolves it (`zh-TW` → `zh-Hant`, `en-US` → `en`), else to the only registry language of that language (`pt` → `pt-BR`); only active languages gate, each blocking only its own release-ready. Unmatched locales are listed in `runtime.render.unmatched`; pseudo `en-XA` and disabled languages are recorded but never fail check; contrast, target size and accessible names stay design-system's own checks. Devices are never run here.
- `npx universal-i18n pseudo --out <dir> [--rtl]` — pseudo catalogs from the key source for layout tests before real translations exist: `en-XA` accented, about 40% longer and bracketed (`⟦…⟧`) so cut-off and hard-coded text shows; with `--rtl` also `ar-XB` wrapped in right-to-left marks. Written in the app's catalog layout outside the catalog folder (never registered, never shipped); `{{value, format}}`, `$t(…)` and tags are kept.
- Store listings (`"storeListing": { "dir": "store/listing" }`): App Store and Google Play text per language in `store/listing/<lang>.json` — `appStore` (`name` 30, `subtitle` 30, `keywords` 100, `promotionalText` 170, `description` 4000, `releaseNotes` 4000) and `googlePlay` (`title` 30, `shortDescription` 80, `fullDescription` 4000, `releaseNotes` 500), limits in characters. `check` fails on a field over its limit or a required one missing (name, keywords, description; title, short and full description); `check --release` also on a shipped language without a listing. Store codes for the 39 languages are built in (Google Play `ko-KR`, `zh-CN`, `iw-IL`…; App Store `ko`, `zh-Hans`, `ar-SA`…); App Store Connect has no page for fa, fil, sw and af: set `appStoreLocales: { "fa": null }` to leave one language off the App Store (or `platforms: ["googlePlay"]` for all); any code can be overridden in `appStoreLocales` / `playLocales`. Two languages on one store code are an error. `npx universal-i18n store export --out fastlane/metadata` writes the fastlane deliver/supply layout for the shipped languages (nothing when any listing has an error); `store brief [--json]` lists the languages still to write with their codes, the source listing and the limits for a translator. Text is never invented.
- `npx universal-i18n delta --since <git-ref> [--json] [<lang>]` — source keys added, changed and removed since a commit, branch or tag (compared with the working tree, uncommitted changes included), and per language what each changed key needs: `translate` (the language lacks it, or its text predates the source change) or `review` (source and translation both changed since the ref). Only `translate` tasks need a translator or a translation tool, so a release sends the changed text instead of the whole catalog: each language shows the source characters to translate against retranslating everything. JSON: [`schemas/delta.schema.json`](schemas/delta.schema.json), the same task shape as `review brief` (source forms, current text, placeholders to keep, critical flag). Disabled languages are left out. Always exit 0; 2 for a bad ref or option.
- `npx universal-i18n scan [--json] [--dir <catalogs>] [--source <lang>] [--src <dir>]...` — for an app **without** `universal-i18n.config.json` (or as a second opinion next to one). Strictly read-only: it reads files and `git rev-parse HEAD`, writes nothing, and needs no setup. It finds the translation files by their language-tag names (`<dir>/<lang>.json`, `<dir>/<lang>/<ns>.json`, `<dir>/<ns>.<lang>.json`; sibling folders such as `bundled/` + `remote/` become one catalog in parts; `node_modules`, builds, native projects and tests are skipped), guesses the base language and shows why (a `registry.json` `keySource`, a catalog imported statically while the others load lazily, `fallbackLng`/`defaultLocale` in code, keys written as sentences, the fullest catalog; `--source` decides), and gives every guess a confidence (`high`/`medium`/`low`). Per language: keys, translated, missing, completion (`null`, never 100%, when the base has no keys), placeholder, plural, empty, extra-key and foreign-script errors by the same rules as `check`, broken text (U+FFFD, UTF-8 read as Latin-1, control characters, lost characters as `???`), text identical to the base, and translations more than 40% and 6 columns wider than the base (CJK counts two) as screen-check candidates. Plurals: i18next suffixes, ICU `{n, plural, …}` and the categories each language needs; counted sentences without plural forms are listed as low-confidence candidates. Sources (`audit` rules, auto-detected `src`, `app`, `apps`, `packages`…, or each `--src`): hard-coded text, dynamic keys, unused keys (low confidence when dynamic keys exist), and base-script text in files that neither render JSX nor call `t()` counted apart as data. Right-to-left: the RTL languages found, code that sets the direction, physical CSS. Android `values-*/strings.xml` and iOS `*.lproj` are listed, not analysed. Exit 0 pass, 1 errors in shipped languages (with a `registry.json` next to the catalogs, only its active bundled languages; without one, every language found), 2 nothing found to compare. JSON: [`schemas/scan-report.schema.json`](schemas/scan-report.schema.json) — `coverage[]`, `errors[]` and `audit` have the shapes of `check --json` and `audit --json`.
- `npx universal-i18n --version` — the installed version.
- `npx universal-i18n init [--source ko] [--all] [--interpolation single|double]` — for an app with no i18n yet: writes `universal-i18n.config.json`, `locales/registry.json` (source language + English active, English as `machine` until reviewed; `--all` registers the other 37 languages as `planned`), empty catalogs and the generated files, so `check` passes at once. It never overwrites a file.
- `npx universal-i18n audit [--strict] [--json]` — report only, changes nothing: hard-coded text (JSX text, `placeholder`/`title`/`alt`/`label` and text `aria-*` such as `aria-label` (settings like `aria-live="polite"` are not text), string literals in the source script such as Hangul) with a suggested key, dynamic keys `t(var)` to check by hand, source keys no code mentions, physical CSS directions (`margin-left`, `textAlign: 'right'`, Tailwind `ml-2`) when a right-to-left language is registered, and formatting that ignores the app language (`locale-format`: `toLocaleDateString()` and `new Intl.NumberFormat()` without a locale follow the device, not the language shown; a currency symbol glued to a number such as `'$' + x` or `` `${x}원` ``; use `formatDateTime`/`formatMoney` with `formatLocale`). `--strict` fails on hard-coded text. Silence a line with `i18n-ignore` (or `i18n-ignore-next-line` above it). Config: `"audit": { "dirs", "extensions", "ignore", "functions" }`; test files, generated files and the catalog folder are skipped. Without a config file it still runs, scanning `src` (or each `--dir`) as a `--source ko` app and writing nothing; unused keys and RTL CSS then need the config from `init`.

The patterns follow public Claude i18n skills (hard-coded string search, dynamic-key review, logical CSS for RTL), fitted to this package's registry and checks.

## UI language, device languages, content language and region

Four settings, resolved separately by `resolveLocaleSettings` (core) so one never silently changes another:

| Setting | Decides | Comes from |
|---|---|---|
| UI language (`ui`) | menus, buttons, messages | the person's choice, else the device languages in order (`resolveLocale`) |
| Device languages | nothing by themselves | the OS (`useDeviceLocales` on Expo, `useBrowserLocales` on the web) |
| Content language (`content`) | what AI summaries, drafts and translations are written in | the person's choice, the data's language, else the UI language (`resolveContentLanguage`) |
| Region (`region`, `formatLocale`) | date, time, number and unit conventions | the person's choice, else the device region (`readDeviceRegion` on Expo, `browserRegion` on the web), else the UI locale's own region |

`formatLocale` is the UI language with the region's conventions (English UI in Korea → `en-KR`; `zh-Hant` with Hong Kong → `zh-Hant-HK`): pass it to `formatDateTime` and `formatMoney`. Currency never comes from the region: it is the currency of the price. Time zones stay explicit (`formatDateTime(value, locale, options, timeZone)`).

## Registered, shipped and release-ready languages

A language in the registry is **registered**; bundled and active it is **shipped** (offered in the app). It is **release-ready** only when it is active, its text is the source or `reviewed` (machine and draft text never are), every key and namespace file is there (no unknown ones), no text is broken, with a review lock nothing changed since a person approved it, and the release check (`check --release`, whether or not you passed `--release`) reports no error naming that language or naming no language. `check --json` (schema 1.1) lists `locales.releaseReady` and, per language, `releaseBlockers` (`not-active`, `unreviewed`, `missing-keys`, `critical-missing`, `broken-text`, `review-outdated`, `catalog-files`, `release-check-failed`). Registering a language never makes it release-ready. A remote-tier language is judged on the catalogs in the catalog folder. The plural forms of one key count as one key for duplicates and inconsistent translations.

A 1.0 consumer that pins `schemaVersion` to `"1.0"` or forbids extra properties rejects 1.1: accept `1.x` and ignore unknown fields (every 1.0 field keeps its meaning).

Two counts are for a person to judge and never fail `check`: `sameAsSource` (a translation identical to source text that has words; a bare `{n} / {total}` is not counted; loanwords and names such as "Chat" or a brand are often right) and `inconsistent` (one source text used by several keys and translated differently; `sourceDuplicates` counts those source texts).

## Review record (changed source text)

Opt in with `"reviewLock": "locales/review.lock.json"` in the config, and commit that file.

- `npx universal-i18n review approve <lang> [--ns <ns>]... [--by <name>]` — a person approves the current translation. It records sha256 digests of each key's source and translation (a plural group is one key). It refuses the whole approval if any text in scope is broken (placeholders, plural forms, empty, foreign script). Keys out of scope, and keys approved earlier whose text is unchanged, keep their record. Incomplete keys are not approved. It never changes the registry: set `reviewStatus: "reviewed"` there yourself.
- `npx universal-i18n review brief <lang> [--json]` — what the language needs: `missing`, `source-changed`, `edited` (the approved translation changed), `never-reviewed` (plus `sourceChanged`, so a missing plural form of a stale key shows both), each with the source forms, the current text, the placeholders to keep and whether the namespace is critical. JSON: [`schemas/review-brief.schema.json`](schemas/review-brief.schema.json). Hand it to a translator or a translation tool; nothing here calls one.
- `check`: for a language the registry calls `reviewed`, a key whose source changed or whose translation was edited after approval, or that was never approved, is an error with `--release` and one summary note without it. Records for keys removed from the source are noted; the next `approve` drops them. Without `reviewLock` nothing changes.

## Claude skill

[`skills/apply-universal-i18n`](skills/apply-universal-i18n/SKILL.md) tells Claude how to move an app onto this package: scope to read from the code, the steps (baseline, `init`/`audit`/`check`, pin, registry, wiring, moving hard-coded text, picker labels, critical-text gate, validation), guardrails and a fixed report format. Copy the folder into the app's `.claude/skills/` (or `~/.claude/skills/`).

## App layout

```
universal-i18n.config.json            registry and catalog paths, critical namespaces, interpolation, generated files
<locales>/registry.json               the app's languages: active/planned/disabled, bundled/remote, reviewStatus, features
<locales>/catalogs/<lang>/<ns>.json   the app's text (owned by the app); "catalogLayout": "flat" reads <dir>/<ns>.<lang>.json instead
<locales>/native/<lang>.json          app name and permission prompts per language (same format as Expo's locales map), see docs/NATIVE.md
generated: keys, resources, supported-locales.json, InfoPlist.strings — never edited by hand (check fails)
```

Rules
- The 39-language list holds **facts only** (tag, own name, direction). Whether an app *supports* a language is its registry's `active` status, and `check` fails if a shipped language misses any key. Languages in progress stay `planned` (partial catalogs allowed, coverage reported) and are never offered.
- Payment and legal text: never on machine translation; with `--release`, only `source` or `reviewed` text.
- Missing text is never silent: CI fails for shipped languages; at runtime it is reported and falls back or shows `⟦key⟧`.
- Translation-provider keys never reach an app: the pack pipeline runs on a server or in a CLI.
- Before a store release: store text (IAP names, listings) as a `store` namespace, one key per error code, and the review note — see [docs/APP_RELEASE.md](docs/APP_RELEASE.md).

## Develop

```bash
pnpm install
pnpm typecheck && pnpm test
pnpm dist && pnpm check:dist     # dist/ is committed (git-tag installs need no build step)
pnpm check:consumer              # install the packed package with npm and pnpm: strict typecheck, --version, check --json
```

Docs: [Migration guide](docs/MIGRATION.md) · [Releasing](docs/RELEASING.md)

License: none granted yet (all rights reserved) until a license file is added.
