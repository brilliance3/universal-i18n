# Changelog

Apps pin an exact tag (`github:brilliance3/universal-i18n#vX.Y.Z`). Bump each app's pin in its own PR.

## Unreleased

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
