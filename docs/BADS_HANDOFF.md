# BADS Orchestrator 연동 인계서 — universal-i18n 0.4.0

이 문서는 BADS Orchestrator(이하 BO)가 universal-i18n의 새 버전을 잠그고 사용할 때 읽는 인계서입니다. 2026-12-31 기준입니다.
**확인함** = 이 세션에서 명령을 실제로 실행해 결과를 봄. **확인 못 함** = 실행하지 않았거나 실행할 수 없었음.

기계가 읽는 요약(아래 각 절과 같은 내용):

```json
{
  "kind": "universal-i18n.bads-handoff",
  "handoffVersion": "1.0",
  "tool": "universal-i18n",
  "version": "0.4.0",
  "released": true,
  "tag": "v0.4.0",
  "tagCommit": "d8bf7492816e631cfacea6efa531f293539712eb",
  "release": "https://github.com/brilliance3/universal-i18n/releases/tag/v0.4.0",
  "repository": "https://github.com/brilliance3/universal-i18n",
  "branch": "claude/elegant-brahmagupta-rq3g9z",
  "pullRequest": "https://github.com/brilliance3/universal-i18n/pull/13",
  "codeCommit": "d8bf7492816e631cfacea6efa531f293539712eb",
  "entry": "dist/cli.js",
  "entrySha256": "85a752eb4ad0e89e304c90f8a71f2cd3013cd34451c2faaf21e263adf02c5659",
  "schemas": { "report": "schemas/check-report.schema.json" },
  "schemaVersion": "1.1",
  "previousLock": { "version": "0.3.0", "commit": "2a12752a016ce9a7a35ec36a26c4b1350490ee8b", "schemaVersion": "1.0" },
  "allowedCommands": ["check", "audit"],
  "checkCommand": ["check", "--json", "--config", "universal-i18n.config.json"],
  "checkExitCodes": { "0": "pass", "1": "fail", "2": "config error (status: error)" }
}
```

`entrySha256`는 `dist/cli.js`의 내용 해시라 병합 방식(squash 등)과 무관하게 같습니다. `commit`은 병합 후 태그 `v0.4.0`이 가리키는 커밋으로 다시 읽어야 합니다(8절).

## 1. 최종 버전

- **0.4.0** (출시됨). 태그 `v0.4.0` → `d8bf749`, [GitHub 릴리스](https://github.com/brilliance3/universal-i18n/releases/tag/v0.4.0)가 최신(latest) 릴리스입니다.
- 현재 BO가 잠근 버전은 **0.3.0** / `2a12752`이고, 출시된 최신 태그도 `v0.3.0`입니다.
- 태그와 릴리스는 소유자가 만들었습니다(2026-12-31).

## 2. 저장소와 작업 브랜치

- 저장소: `brilliance3/universal-i18n`(공개)
- 통합 브랜치(PR 대상): `claude/elegant-brahmagupta-rq3g9z`. 아래 기능 브랜치를 순서대로 쌓은 결과이며, 이 브랜치 하나로 PR을 엽니다.
  - `claude/release-ready-report`: 출시 가능 언어, check --json 1.1, `report`
  - `claude/source-delta`: `delta --since`
  - `claude/locale-settings`: UI·콘텐츠 언어와 지역 분리
  - `claude/format-render`: `check --render`, `pseudo`, `locale-format` audit
  - `claude/store-listing`: 스토어 현지화 자료
- 같은 기능 브랜치를 따로 PR로 올리지 않습니다(중복 방지).

## 3. 최종 commit SHA

| 무엇 | SHA |
|---|---|
| `main`의 병합 커밋 = 태그 `v0.4.0` | `d8bf7492816e631cfacea6efa531f293539712eb` |
| PR 브랜치의 코드 최종(squash 전) | `e8ec6d5` |
| 이 인계서의 출시 후 갱신 | 문서만 바꾸는 후속 커밋. 태그 이후이므로 잠금에는 쓰지 않습니다. |
| `dist/cli.js` | 태그와 PR 브랜치 모두 `entrySha256` `85a752eb…`로 같음(확인함) |

## 4. PR과 병합 상태

- universal-i18n: [brilliance3/universal-i18n#13](https://github.com/brilliance3/universal-i18n/pull/13) (`claude/elegant-brahmagupta-rq3g9z` → `main`) **squash 병합됨**(`d8bf749`), 병합 후 `main` CI 통과.
- BO PR #4 (`claude/lock-universal-i18n-0.3.0`, 0.3.0 잠금): 열림, **병합 안 됨**.
  - GitHub CI는 Actions 예산 제한으로 실행되지 않았습니다(“The job was not started because an Actions budget…”).
  - 2026-12-31 기준 BO 기본 브랜치 `51a09b0`(#5 병합 후)와 충돌 없이 병합됨을 로컬에서 확인했습니다.
- BO의 i18n 어댑터 변경(7절)은 **BO 저장소에 커밋하지 않았습니다**(다른 레포 수정 금지 지시). 변경 내용과 검증 결과만 이 문서에 있습니다.

## 5. 0.3.0 대비 변경사항

모두 추가입니다. 새 옵션이나 새 설정 키를 쓰지 않으면 기존 동작은 바뀌지 않습니다.

| 기능 | 명령 / API | 비고 |
|---|---|---|
| 등록 ≠ 출시 ≠ 출시 가능 구분 | `check --json` schema **1.1**: `locales.releaseReady`; 언어별 `releaseReady`, `releaseBlockers` | 차단 사유: `not-active`, `unreviewed`(machine/draft), `missing-keys`, `critical-missing`, `broken-text`, `review-outdated`, `catalog-files`, `release-check-failed` |
| 사람이 판단할 번역 품질 | `sameAsSource`, `inconsistent`, `sourceDuplicates` | 실패로 치지 않는 개수. 같은 키의 복수형은 한 키로 봄 |
| 언어별 완성도 표 | `report [--release] [<lang>]` | 항상 exit 0. 게이트는 `check` |
| 바뀐 원문만 번역 | `delta --since <ref> [--json] [<lang>]`, `schemas/delta.schema.json` | 키별 `translate` / `review`, 번역할 원문 글자 수 대 전체 재번역 |
| UI·기기·콘텐츠 언어·지역 분리 | `resolveLocaleSettings`, `formattingLocale`, `regionOf`, `normalizeRegion`, `readDeviceRegion`(expo), `browserRegion`(react) | 영어 UI + 한국 지역 → `en-KR`. 통화는 지역에서 유추하지 않음 |
| 실제 화면 렌더링 연동 | `check --render <bds render --json 출력>` | 활성 언어의 잘린 글자·가로 스크롤·로드 실패·페이지 오류만 check 오류. `runtime.screens` = `pass`/`fail`, `runtime.render`에 SHA-256 |
| 의사 로케일 | `pseudo --out <dir> [--rtl]` | `en-XA`, `ar-XB`. 카탈로그 폴더 밖에만 씀 |
| 날짜·숫자·통화 표시 검사 | `audit` 종류 `locale-format` | 막지 않음(`blocking` 불변) |
| 스토어 현지화 자료 | 설정 `storeListing`; `store export --out`, `store brief [--json]` | App Store/Google Play 글자 수 제한, 39개 언어 스토어 코드, fastlane 형식 |
| 수정 | 일반 `check`가 JSON이 아닌 카탈로그에서 스택 트레이스 대신 파일 이름과 exit 2 | `pseudoLocalize`가 `{{v, format}}`, `$t()`, 태그를 보존 |

자세한 내용은 [CHANGELOG](../CHANGELOG.md) 0.4.0에 있습니다.

## 6. 실제 테스트 결과와 미검증 항목

### universal-i18n (확인함)

| 검사 | 결과 |
|---|---|
| `pnpm typecheck` | 통과 |
| `pnpm test` (vitest) | 189/189 통과 |
| `pnpm dist` → `pnpm check:dist` | `dist is up to date` |
| `pnpm check:consumer` | npm·pnpm 설치 모두 `--version 0.4.0, check --json pass` |
| 실제 앱 marblemaze(`400158d`) | 일반 `check` 통과, 출력의 `i18n check passed` 유지. `report`: 등록 16, 출시 16, 출시 가능 1(ko) |
| BulLeo 카탈로그 복사본(39개 언어) | `check` 통과(0.51초). `report`: 등록 39, 출시 20, 출시 가능 1(ko). `check --release`는 draft 언어에 결제/법률 기능이 켜져 있어 실패(6건, 기존 규칙) |
| design-system 실제 렌더링 | `bds render`(design-system 1.1.1, Chromium 159, Playwright)로 ko/en/de/ar/en-XA 렌더링. 독일어 구매 버튼의 잘린 글자(`render/text-clipped`)를 `check --render`가 `de:` 오류로 만들고, de만 출시 가능에서 빠짐. 이 보고서를 테스트 픽스처로 기록 |
| 독립 검수 2회 | 1.1 보고서 결함 5건, delta·render·store 결함 6건을 받아 모두 회귀 테스트와 함께 수정 |

### BO 연동 (확인함, BO 저장소 밖의 임시 복사본에서)

| 조합 | lint | typecheck | validate | bundle | contract | unit 등 | consumer |
|---|---|---|---|---|---|---|---|
| BO PR #4(`c8df0df`) + 어댑터 변경, 잠금 0.3.0 | 통과 | 통과 | 통과 | 최신 | 32/32 | 257/257 | 4/4 |
| BO 최신 기본 브랜치 `51a09b0` + PR #4 + 어댑터 변경, 잠금 0.3.0 | 통과 | 통과 | 통과 | 최신 | 32/32 | 258/258 | 4/4 |
| 위 + 잠금을 universal-i18n 0.4.0(`e8ec6d5`, schemaVersion 1.1)으로 | 통과 | 통과 | 통과 | 최신 | 32/32 | 258/258 | 4/4 |

contract 32개에는 다음이 포함됩니다.
- 고정된 도구 해시 일치
- 실제 도구로 앱 실행 두 종류
- i18n 직접 호출: 언어별 finding, 요약, schema 검증
- 업스트림 문제 탐침(`i18n-machine-cli`가 `fixed`)

### 미검증 (확인 못 함)

- **GitHub Actions**: universal-i18n PR CI는 PR을 연 뒤 실행됩니다. BO CI는 Actions 예산 때문에 실행되지 않습니다.
- **`test:links`(BO)**: `MEMORY_DIR`가 필요해 실행하지 않았습니다.
- **실제 iOS/Android 기기·시뮬레이터**: 실행하지 않았습니다. `runtime.devices`는 항상 `not-run`입니다.
- **App Store Connect / Google Play에 실제 업로드**: 하지 않았습니다.
  - 글자 수 제한과 로케일 코드는 Apple 문서와 fastlane의 언어 목록을 근거로 넣었습니다.
  - Google Play의 `ur` 코드는 fastlane supply 목록에 없어 확인하지 못했습니다.
  - fastlane이 파일 끝 줄바꿈을 제거하는지도 확인하지 못했습니다.
- **BO의 전체 앱 실행(`bads run`)이 0.4.0의 새 기능을 소비하는지**: contract의 실행 테스트가 0.4.0 잠금으로 통과했지만, 새 명령(`report`, `delta`, `store`, `--render`)은 BO가 아직 호출하지 않습니다.

## 7. Orchestrator에서 바꿔야 하는 연동 설정

BO 저장소에서 별도 PR로 합니다. 순서: PR #4(0.3.0 잠금) 병합 → 아래 어댑터 변경 PR → 0.4.0 잠금 PR(8절).

1. **`scripts/lock.mjs`의 universal-i18n 항목**
   - `capabilities`를 `['check', 'check-json', 'audit']`로 바꿉니다.
   - `schemas`를 `{ report: 'schemas/check-report.schema.json' }`로 바꿉니다.
   - `schemaVersion`은 0.3.0이면 `'1.0'`, 0.4.0이면 `'1.1'`입니다.
   - `allowedCommands`는 `['check', 'audit']` 그대로 둡니다.
2. **`packages/adapters/src/native.ts`의 `i18n` 어댑터**
   - check 단계를 `['check', '--json', '--config', 'universal-i18n.config.json']`, `json: true`, `expect: [0, 1]`로 바꿉니다.
   - 결과 판정 규칙:
     - stdout JSON을 `upstreamSchemaErrors(ctx, 'universal-i18n', 'report', json)`로 검증합니다(잠근 커밋의 schema). 오류가 있으면 `blocked`.
     - `kind === 'universal-i18n.check'`, `schemaVersion`이 `1.`로 시작, `status`가 종료 코드와 일치(`pass`↔0, `fail`↔1)해야 합니다. 아니면 `blocked`.
     - `status === 'fail'`이면 차단 finding 1개(`i18n-1`, `actual` = `errors` 연결)를 만듭니다. 기존 테스트의 `missing key hello`가 그대로 맞습니다.
     - 출시 언어(`coverage[].shipped`) 중 `missing > 0` 또는 `problems > 0`인 언어마다 finding `i18n-lang-<tag>`를 만듭니다.
       - 비차단입니다. 차단은 `i18n-1`이 합니다.
       - `criticalMissing > 0`이면 high입니다.
       - 제목에 개수를 넣지 않습니다(지문 안정).
     - `summary`에 다음을 넣습니다:
       - `schemaVersion`, `contentDigest`, `toolVersion`
       - `registered`, `shipped`, `planned`
       - `releaseReady`(1.0이면 null)
       - `languages[]`(tag, shipped, reviewStatus, translatedPercent, missing, criticalMissing, broken, releaseReady, releaseBlockers)
       - `screens`
     - `limitations`에 보고서의 `limitations`를 덧붙입니다.
   - audit 단계(`audit --json`, `findings`, `blocking`)는 그대로 둡니다.
3. **`tests/helpers/upstream.ts`의 `i18n-machine-cli` 탐침**: workaround 문구를 “0.3.0부터 `check --json`을 잠근 schema로 검증해 읽는다”로 바꿉니다.
4. **`tests/contract/real.test.ts`의 AC-03**
   - 언어별 finding과 요약을 검사합니다.
   - `releaseReady`는 schema 1.0이면 null, 1.1이면 boolean과 `releaseBlockers`입니다. 두 잠금 모두에서 통과하게 씁니다.
5. **`docs/ROADMAP.md` 항목 7**(“`check --json` 보고서로 판정”)을 완료로 표시합니다. **`docs/INTEGRATION.md`**의 universal-i18n 행도 갱신합니다.
6. **번들**: `node scripts/build.mjs`로 `plugins/brilliance-orchestrator/dist/bads.mjs`를 다시 만듭니다. `--check`로 최신인지 확인합니다.

위 변경을 BO PR #4 위와 BO 최신 기본 브랜치 위에서 각각 적용해 6절 표의 결과를 얻었습니다. 최신 기본 브랜치와는 `scripts/lock.mjs`와 `real.test.ts`의 인접 줄(#5의 monetization 변경)만 겹칩니다. 두 변경을 모두 살리면 됩니다.

변경 전 어댑터(0.3.0까지)와의 차이:
- 일반 `check`의 `i18n check passed` 문자열에 의존하지 않습니다.
- 언어별 누락이 결과에 보입니다.
- 같은 앱이 이전과 같이 통과·차단됩니다(contract 테스트로 확인).

새 명령을 쓰려면 `allowedCommands`에 추가해야 합니다. 아직 필요 없으며, 쓴다면 아래와 같습니다.
- `report`: 사람용 표
- `delta --since <ref> --json`: 번역 작업량
- `store brief --json`: 스토어 자료
- `check --json --render <file>`: design-system 렌더링 결과를 i18n 판정에 넣을 때. BO가 `bds render --json`을 먼저 실행해 파일로 저장해야 합니다.

## 8. 잠금 파일 갱신에 필요한 정보

태그가 만들어졌으므로 바로 할 수 있습니다. BO에서:

```bash
# <dir>/universal-i18n 은 v0.4.0 체크아웃
node scripts/lock.mjs <dir> universal-i18n
```

태그 출시 후 확인(2026-12-31): `npm`·`pnpm`으로 `github:brilliance3/universal-i18n#v0.4.0`을 설치하면 `--version` 0.4.0, 설치된 `dist/cli.js` SHA-256이 아래 값과 같고, `check --json`이 schema 1.1 `pass`입니다. `v0.4.0` 체크아웃으로 `lock.mjs`를 돌린 결과가 아래 표와 같습니다.

| 필드 | 값 |
|---|---|
| `version` | `0.4.0` |
| `tag` | `v0.4.0` |
| `commit` | `d8bf7492816e631cfacea6efa531f293539712eb` (`v0.4.0` 체크아웃에서 `lock.mjs`로 생성해 확인함) |
| `entry` | `dist/cli.js` |
| `entrySha256` | `85a752eb4ad0e89e304c90f8a71f2cd3013cd34451c2faaf21e263adf02c5659` (병합 후 다르면 dist가 바뀐 것이니 멈춤) |
| `schemas` | `{ "report": "schemas/check-report.schema.json" }` |
| `schemaVersion` | `1.1` |
| `capabilities` | `check`, `check-json`, `audit` |
| `allowedCommands` | `check`, `audit` |
| `setup` | `pnpm install --prod --frozen-lockfile --ignore-scripts` (변경 없음) |
| `license` | `null` (선언 없음, 변경 없음) |
| 함께 바꿀 것 | `tests/contract/upstream.test.ts`의 `FIXED['universal-i18n']`를 새 커밋 앞 12자로, `docs/INTEGRATION.md` 행(0.4.0 / 커밋), CHANGELOG 한 줄, 번들 재빌드, `bads tools sync --allow-install` 후 contract 테스트 |

0.4.0 잠금으로 확인한 결과(최신 기본 브랜치 `51a09b0` + PR #4 + 7절 변경, 도구 폴더의 universal-i18n을 `e8ec6d5`로 교체. 태그 `d8bf749`와 `dist/cli.js`가 같음):

| 검사 | 결과 |
|---|---|
| typecheck / validate / bundle | 통과 / 통과 / 최신 |
| contract | 32/32 |
| unit·integration·security·resilience·e2e | 258/258 |
| consumer | 4/4 |

롤백: 잠금을 0.3.0(`2a12752`, schemaVersion 1.0)으로 되돌리면 됩니다. 7절의 어댑터는 1.0과 1.1을 모두 읽으며, 두 잠금에서 contract 32/32를 확인했습니다.

## 9. 기존 인터페이스 호환성

| 인터페이스 | 0.3.0 → 0.4.0 | 근거 |
|---|---|---|
| 일반 `check` 출력·종료 코드 | 같음(새 설정·옵션 미사용 시). `i18n check passed` 유지 | marblemaze·BulLeo·픽스처에서 0.3.0과 바이트 단위 비교(독립 검수) |
| `check --json` | `schemaVersion` 1.0 → 1.1, 필드 추가만. 1.0 필드의 의미 불변, `limitations` 내용 1.0과 같음 | schema 검증 테스트 |
| `audit --json` | `findings`에 `locale-format` 추가 가능. `blocking`은 하드코딩 문자열만 셈 | marblemaze `blocking` 27 → 27 |
| 종료 코드 | 0 통과, 1 실패, 2 설정 오류(그대로) | 테스트 |
| 공개 JS API | 추가만. `CHECK_REPORT_SCHEMA_VERSION` 값은 `'1.1'`. 타입 `LocaleCoverage`·`CheckReport`에 필수 필드 추가(객체를 직접 만드는 코드만 영향) | typecheck, consumer 테스트 |
| 언어팩·레지스트리·카탈로그 형식 | 변경 없음 | 기존 테스트 |
| `pseudoLocalize` | `{{v, format}}`, `$t()`, 태그를 보존(이전엔 깨뜨림) | 테스트 |

**BO 주의**:
- `schemaVersion`을 `"1.0"`으로 고정하거나 추가 필드를 거부하는 소비자는 1.1을 거부합니다.
- BO는 잠근 커밋의 schema로 검증하므로, 잠금의 `schemas`와 `schemaVersion`을 함께 올리면 됩니다.

## 10. 추가로 필요한 사용자 조치

1. ~~universal-i18n 통합 PR 병합~~ 완료(#13).
2. ~~`v0.4.0` 태그와 GitHub 릴리스~~ 완료. 이제 BO 잠금 PR을 만들 수 있습니다.
3. BO PR #4 병합 여부 결정. 먼저 BO 저장소의 Actions 예산 문제를 해결해야 CI가 돌아갑니다(github.com/settings/billing).
4. BO에 7절 변경을 넣을지 결정. 이 세션은 지시에 따라 BO를 수정하지 않았습니다. 같은 변경을 적용한 패치는 요청 시 세션에서 전달합니다.
5. 출시 가능 언어 늘리기. BulLeo·marblemaze 모두 출시 가능 언어는 원문(ko)뿐입니다. 나머지는 machine/draft입니다.
   - 사람이 검토한 뒤 `review approve <lang>`을 실행합니다.
   - 레지스트리 `reviewStatus`를 `reviewed`로 바꿔야 출시 가능이 됩니다.
6. 원격 브랜치 `claude/lessons-docs` 삭제(이전 작업의 잘못된 이름, 이 세션은 삭제 권한 없음).

## 11. 기술명세서 요구사항별 완료 여부

BADS 명세 `05_universal_i18n…v1.0`의 I18-01~06과 이번 요청 항목입니다.

| 요구사항 | 상태 | 근거 / 남은 것 |
|---|---|---|
| I18-01 `--version`, `check --json`, schema | 완료(0.3.0), 1.1로 확장 | consumer 테스트(npm·pnpm), schema 검증 |
| I18-02 등록/활성/계획/machine/reviewed 구분, 중요 키 fallback 금지 | 완료 | `releaseReady`·`releaseBlockers`; 39개 등록 ≠ 출시 가능(BulLeo 1/39). 중요 namespace fallback 금지는 기존 런타임 규칙 |
| I18-03 원문 변경 추적, 검토 무효화, 번역 과제 | 완료 | 0.3.0의 review lock(원문 바뀌면 `reviewed` 무효) + 0.4.0 `delta`(바뀐 원문만), placeholder 보존 표시 |
| I18-04 화면 레이아웃(design-system, RTL, pseudo, 스크린샷) | 부분 완료 | `check --render`(실제 Chromium 렌더링), `pseudo`, RTL CSS audit. **기기 not-run 유지**. 언어 전환(locale switch) 화면 테스트는 앱 쪽 일 |
| I18-05 언어팩 digest/cache/rollback | 이전 버전에서 구현, 이번에 변경 없음 | 기존 `pack`·`pack-cache` 테스트 통과(전체 189에 포함). 이번에 따로 재검증하지 않음 |
| I18-06 BO/BAA/BAP 전달, commit·digest | BO는 완료(7절 변경 적용 시), BAA/BAP/AppPilot 미연동 | `targetCommit`, `contentDigest`, 언어별 coverage. BAA·BAP·AppPilot은 이 레포 범위 밖 |
| 39개 레지스트리 구현·검증 상태 확인 | 완료 | `LANGUAGES` 39개, 스토어 코드 39개 테스트, BulLeo 39개 보고서 |
| 신규·변경 원문 자동 탐지 | 완료 | `delta --since` |
| 미번역·오번역 의심·누락·중복 탐지 | 완료(오번역은 의심 수준) | missing, broken, `sameAsSource`, `inconsistent`, `sourceDuplicates`. 의미상 오역은 사람 몫 |
| 원문 변경 시 검토 상태 무효화 | 완료(0.3.0) | review lock, `review-outdated` |
| 사용자·기기·콘텐츠 언어와 지역 분리 | 완료 | `resolveLocaleSettings` |
| React·Capacitor·Expo·iOS·Android 검증 | 부분 | React·Expo 소비자 타입 검사, Capacitor InfoPlist/Xcode, Android strings.xml 검사(0.3.0까지). **실기기 not-run** |
| InfoPlist.strings, strings.xml 검증 | 완료(0.3.0) | `check --release` |
| RTL·긴 문자열·날짜·시간·단위·통화·숫자 | 완료(정적+렌더링) | `rtl-css`, `locale-format`, `pseudo`(+40%), `--render`, `formatDateTime`/`formatMoney` |
| design-system 실제 렌더링 연동 | 완료 | `check --render` |
| App Store·Google Play 자료 생성 지원 | 완료(업로드 미검증) | `storeListing`, `store export`, `store brief` |
| 변경분만 처리해 AI 비용 절감 | 완료 | `delta`의 `translateChars` 대 `fullChars` |
| BO가 `check --json` 활용 | 이 레포 쪽 완료, BO 쪽 미반영 | 7절 변경, 6절 검증 |

## 12. 미해결 기술부채와 향후 과제

- **오류의 언어 귀속이 메시지 문자열 패턴에 의존합니다**(`release-check-failed`). 언어를 못 찾은 오류는 모든 언어를 막는 보수적 방향입니다. 구조화된 오류(`{tag, code, message}`)를 schema 1.2에 추가하는 것이 좋습니다.
- **sentence key 앱(marblemaze)에서 `delta`의 한계**: 원문이 바뀌면 키 자체가 바뀌어 `added`/`removed`로만 보입니다. 번역 글자 수 절감 수치가 의미가 적습니다.
- **`delta`가 문장 의미를 보지 않습니다**: 원문과 번역이 같은 기간에 모두 바뀌면 `review`로 분류합니다. 그 뒤 원문이 다시 바뀐 경우를 구분하지 못합니다.
- **스토어 글자 수**: 코드 포인트로 셉니다. 이모지 결합 문자, Apple keywords의 바이트/문자 기준은 확인하지 못했습니다. Google Play `ur`도 미확인입니다.
- **`browserRegion`**: 지역이 있는 첫 브라우저 언어를 씁니다(`['ko','en-US']` → US). 사용자의 실제 지역이 아닐 수 있습니다.
- **`check --render`**: design-system 보고서 schema 1.x만 받습니다. 라우트별 언어 전환은 앱이 locale을 URL/브라우저 언어로 정할 때만 의미가 있습니다.
- **기기 검증 없음**: iOS·Android 시뮬레이터/실기기 화면은 not-run입니다(EAS 등 별도 승인 필요).
- **BAA·BAP·AppPilot**: `check --json`을 아직 읽지 않습니다.
- **명령 인자 처리**: 명령마다 직접 파싱합니다. 공통 파서로 정리할 여지가 있습니다.
