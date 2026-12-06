---
name: apply-universal-i18n
description: Use when moving an app onto the universal-i18n package (installing the language platform), replacing an app's hand-made i18n or i18next setup with it, or adding languages, a language picker or downloadable packs to a React/Vite or Expo app that uses it.
---

# Apply universal-i18n to an app

## Overview

The package decides *how* languages work (resolution, fallbacks, checks, packs). The app keeps its own text, design, stored data and engine. An app is done when every user-visible string is in the source catalog, every offered language is complete, payment/legal text is gated by review status, the old output is reproduced exactly, and the app's own gates pass.

Read first in the package: `README.md` and `docs/MIGRATION.md` (settings for each kind of existing app).

## Scope inputs (read them from the code; ask only if the code cannot tell)

| input | where to look |
|---|---|
| stack and adapter | `package.json`: Vite/React → `universal-i18n/react`, Expo → `universal-i18n/expo`, build scripts → `universal-i18n/node` |
| current i18n | own `t()`, i18next, inline dictionaries, none |
| source language | the language the app was written in (usually `ko`) and what users saw when a text was missing |
| stored choice | storage key and its exact format and codes (`localStorage`, save data, AsyncStorage, server documents) |
| placeholders / keys | `{x}` → `single`, `{{x}}` → `"interpolation": "double"`; sentences as keys → `"sentenceKeys": true` |
| critical text | payment, legal, sign-in namespaces → `critical`; registry `features.payment/legal` |
| app gates | typecheck, test, build, lint scripts and CI workflow |

## Workflow

1. **Baseline.** Run the app's gates and save the golden output (every key × every language, placeholders filled with fixed values) before changing anything.
2. **Inventory.** `npx universal-i18n audit [--source ko] [--dir src]` works before any i18n files exist and writes nothing; use it to size the work. App without i18n: `npx universal-i18n init [--source ko] [--all]`. Then `npx universal-i18n audit` and `npx universal-i18n check`. Keep the audit output; it is the work list.
3. **Pin the package** at a tag: `npm install --save-exact "github:brilliance3/universal-i18n#vX.Y.Z" i18next@26.4.2`. Never a branch, `latest` or a range. The repository is private: say which build servers need a GitHub token.
4. **Registry.** Existing languages keep their text. A language with every key is `active` with its honest `reviewStatus` (`draft` or `machine` unless there is evidence a person reviewed it). A language with gaps is `planned`; keep its file. Use BCP 47 tags in catalogs (`zh` → `zh-Hans`) and read the old stored codes through the store options instead of rewriting stored data.
5. **Wire, keeping call sites.** Keep the app's `t()`/`useT()` signature as a thin wrapper over `createI18n` + `I18nProvider`. Web: `useBrowserLocales`, `localStorageStore(key, { format: 'plain' })` for bare-code keys, `applyToDocument`. Expo: `useDeviceLocales`, `expoPreferenceStore`, `subscribeAppForeground`, `expoLocalesMap`/`iosInfoPlist` in `app.config.ts`.
6. **Move every hard-coded string the audit found** into the source catalog and call `t()`. For each new key, add text to every `active` language in the same change. Write it yourself and keep that language's `reviewStatus` honest (`machine`/`draft`). A failing `check` here means the translations are unfinished; it is never a reason to leave the string hard-coded. Mark brand names and internal text with `i18n-ignore`.
7. **Picker in the UI language.** Add `language.title`, `language.useDevice`, `language.deviceCurrent` (`{language}`), `language.search` and `language.noMatch` to the source catalog. Build the list with `buildLanguageOptions({ …, useDeviceLabel: t('language.useDevice'), deviceCurrentLabel: (name) => t('language.deviceCurrent', { language: name }) })` and render it with the app's own components and design tokens.
8. **Critical text.** Put payment/legal/sign-in namespaces in `critical`. Gate those screens with `useI18n().features.payment` / `.legal`. The app decides what the gate shows (the source-language text with a notice, or a blocked flow). Do not add new translator functions for this.
9. **Validate:** `generate`, `check --release`, `audit --strict`, the golden test (identical output), then the app's own typecheck, tests and build. Add `check --release` and `audit --strict` to the app's CI.
10. **Report** using the recipe below.

## Guardrails

- The game engine and stored user data are never changed for translation; map engine text back to keys at the presentation layer.
- Never delete or overwrite existing translations to pass a check, and never mark text `reviewed` yourself.
- Machine text never enables payment or legal; `active` means complete.
- Generated files are only written by `generate`.
- No API keys in the app. No deploys, store builds or pack publishing without the owner's approval. One app per change.

## Report recipe

Reply in this order, one short block each:

1. **Result:** one sentence: is the app on the package, and are its gates green?
2. **Languages:** a table `tag | status | review | keys`.
3. **Text moved:** how many hard-coded strings were moved; which were left with `i18n-ignore`, and why.
4. **Critical text:** which features are on per language, and what the gate shows otherwise.
5. **Stored data:** key, format, code mapping; any behaviour change (fallback language, device detection).
6. **Gates:** each command with pass or fail, plus "not run: <reason>" for anything skipped. Include the golden test.
7. **Needs a person:** reviews, approvals, tokens for private installs, product questions (currency, legal wording).

## Common mistakes

| mistake | do instead |
|---|---|
| Leaving audited strings hard-coded because `check` would fail | Add the key with text in every active language, then run check |
| English picker labels in a Korean app | Picker labels come from the source catalog |
| Inventing `tTrusted()` or custom gates in the translator | Read `features` from `useI18n()`; the gate is a component |
| Only the package checks ran | Also run the golden test and the app's typecheck, tests and build, or say why not |
| Marking a partial language `active` to meet a deadline | Keep it `planned` and list the missing keys under "Needs a person" |
