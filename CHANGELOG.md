# Changelog

Apps pin an exact tag (`github:brilliance3/universal-i18n#vX.Y.Z`). Bump each app's pin in its own PR.

## 0.2.0

Added, nothing breaking (no API, behaviour, stored-format or missing-key policy changes):

- `universal-i18n audit [--strict] [--json]`: finds hard-coded UI text, dynamic keys, unused catalog keys and RTL-unsafe CSS. Configure with the new optional `audit` field (`dirs`, `extensions`, `ignore`, `functions`) in `universal-i18n.config.json`. Mark intended text with `i18n-ignore`.
- `universal-i18n init [--source ko] [--all] [--interpolation single|double]`: sets up config, registry, empty catalogs and generated files in an app without i18n. Never overwrites existing files. With `--all`, the other languages are added as `planned`, not active.
- Claude skill `skills/apply-universal-i18n/SKILL.md` (shipped in the package): the workflow for moving an app onto the package.

## 0.1.0

First release: core, i18next, react, expo and node adapters with the 39-language registry, `generate` and `check`.
