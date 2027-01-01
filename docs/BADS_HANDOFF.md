# BADS Orchestrator 연동 인계서 — universal-i18n 0.5.0

BADS Orchestrator(이하 BO)가 universal-i18n의 새 버전을 잠그고 사용할 때 읽는 문서입니다. 2027-01-01 기준입니다.

용어:
- **실제 실행**: 이 세션에서 명령을 실행하고 결과를 확인함.
- **모의 실행**: 실제 앱 대신 임시 복사본이나 만든 설정으로 실행함. 어떤 점이 실제와 다른지 함께 적습니다.
- **미검증**: 실행하지 않았거나 실행할 수 없었음. 성공으로 세지 않습니다.

기계가 읽는 블록입니다. 이 문서의 json 블록은 이것 하나입니다. 값은 `commit`에서 참입니다.

```json
{"kind": "bads.tool-handoff", "schemaVersion": "1.0", "id": "universal-i18n", "version": "0.5.0", "commit": "86cfffb09dcb92bf0aa02b66aa2c72fa9e23ca27", "tag": null, "entry": "dist/cli.js", "entrySha256": "eaceb62236e36af59699499b6cb6e7060bdccdd5dd9808b5f41b032b7ff80672", "schemas": {"report": "schemas/check-report.schema.json", "scan": "schemas/scan-report.schema.json"}, "allowedCommands": ["check", "audit", "scan"], "breakingChanges": []}
```

- `tag`는 `null`입니다. `v0.5.0` 태그와 릴리스는 소유자가 승인한 뒤 만듭니다.
- `commit`은 코드와 `dist/`를 담은 커밋입니다. 이 문서는 그 뒤의 문서 전용 커밋에서 바뀝니다.
- **squash 병합하면 `commit`이 `main`의 이력에 남지 않습니다.** 그러면 병합 후 이 값을 병합 커밋으로 바꿔야 합니다(`entrySha256`는 내용 해시라 그대로입니다). 병합 커밋 방식으로 합치면 그대로 맞습니다.
- `allowedCommands`의 `scan`은 제안입니다. BO 잠금에는 아직 없습니다(4절).

## 1. 버전과 커밋

| 항목 | 값 |
|---|---|
| 새 버전 | **0.5.0** (미출시, 태그 대기) |
| 코드 커밋 | `86cfffb09dcb92bf0aa02b66aa2c72fa9e23ca27` |
| 기반 | `main` `f642cb5` (0.4.0 태그 `d8bf749` 이후 문서만 바뀜) |
| 작업 브랜치 | `claude/elegant-brahmagupta-rq3g9z`(세션 브랜치, 병합된 0.4.0 문서 PR 이후 `main`에서 다시 시작) |
| `dist/cli.js` SHA-256 | `eaceb62236e36af59699499b6cb6e7060bdccdd5dd9808b5f41b032b7ff80672` |
| 현재 출시 버전 | 0.4.0 (`v0.4.0` → `d8bf7492816e631cfacea6efa531f293539712eb`, 최신 릴리스) |
| BO가 잠근 버전 | 0.4.0 `d8bf749`, schemaVersion 1.1, allowedCommands `check`·`audit` (BO PR #12 병합, `3eddfb7`) |

## 2. BO 후속 과제 지시서 대조

BO 기본 브랜치 `a26da65`의 `docs/followups/universal-i18n.md` 기준입니다.

| 지시서 항목 | 상태 | 근거 |
|---|---|---|
| 1. `universal-i18n.config.json`이 없는 앱을 위한 읽기 전용 검사 | **이 PR에서 해결** | `scan`. Diceblio의 `packages/i18n/src/locales/*.json`을 설정 없이 찾아 누락 키를 보고합니다(5절) |
| 공통: 첫 json 블록을 `bads.tool-handoff` 형식으로 | **이 PR에서 해결** | 위 블록. 이 문서의 json 블록은 하나뿐이라 이전 버전의 값이 남아 "do not match"가 되지 않습니다 |
| 완료 조건: `updates.mjs analyze universal-i18n`에서 "do not match" 0 | 5절 결과 참고 | 읽기 전용 임시 BO 복사본에서 실행 |

## 3. 0.4.0 대비 변경사항

모두 추가입니다. `check`, `check --json`(schema 1.1), `audit`, `audit --json`, 종료 코드는 그대로입니다.

### `universal-i18n scan` (설정 없는 읽기 전용 감사)

```bash
npx universal-i18n scan [--json] [--dir <카탈로그 폴더>] [--source <언어>] [--src <소스 폴더>]...
```

| 요구사항 | 구현 |
|---|---|
| 번역 파일 자동 탐지 | 언어 태그 이름으로 찾습니다: `<dir>/<lang>.json`, `<dir>/<lang>/<ns>.json`, `<dir>/<ns>.<lang>.json`. 형제 폴더(`bundled/` + `remote/`)는 한 카탈로그의 부분으로 묶습니다. `node_modules`, 빌드, 네이티브 프로젝트, 테스트, 숨은 폴더, 심볼릭 링크 폴더는 건너뜁니다. 언어 태그 판정은 `Intl.DisplayNames`로 합니다(`ui`, `common`은 언어가 아님) |
| 기준 언어 추정과 근거 | 점수와 근거 문장: 옆의 `registry.json` `keySource`(+3), 정적 import된 카탈로그(+2), 코드의 `fallbackLng`·`defaultLocale`(+2), 키가 한 언어의 문장(+2), 가장 많은 키(+1). `--source`가 있으면 그것으로 정합니다 |
| 신뢰도 표시 | 카탈로그·기준 언어·placeholder 형식·미사용 키·RTL에 `high`/`medium`/`low`. 기준 언어가 근거 없이 정해지면 `low`이고 그 사실을 적습니다 |
| 언어별 누락 | `check`와 같은 규칙(`analyzeNamespace`)으로 키, 번역, 누락을 셉니다 |
| 완료율을 임의로 100%로 하지 않음 | 기준 언어에 키가 없으면 `completion: null`입니다. 빈 번역 파일은 0%입니다 |
| 사용되지 않는 키 | `audit` 규칙. 동적 키가 있으면 신뢰도 `low` |
| 하드코딩 문자열 | `audit` 규칙. JSX를 그리지 않고 `t()`도 부르지 않는 파일의 기준 언어 문자열은 "데이터"로 따로 셉니다(`audit.dataText`) |
| 깨진 문자 | U+FFFD, UTF-8을 Latin-1로 읽은 흔적(예: `Ã©`, `â€`), 제어 문자, 깨진 서로게이트, 본문 속 BOM, 원문에 없는 `???` |
| 변수 치환 오류 | `check`와 같은 placeholder 비교. `{x}`/`{{x}}` 형식은 기준 언어에서 추정합니다 |
| 복수형 처리 | i18next 접미사(`_one`…)와 ICU `{n, plural, …}`를 구분합니다. 언어가 요구하는 범주가 없으면 보고합니다. 숫자 변수가 있는데 복수형이 없는 문장은 `low` 후보입니다 |
| 긴 번역의 화면 영향 후보 | 표시 폭(CJK는 2칸)이 기준보다 40% 이상, 6칸 이상 넓으면 후보입니다. 실패가 아니라 화면 확인 대상입니다. 기준값은 `thresholds.longText`에 기록합니다 |
| RTL 대응 여부 | 발견한 RTL 언어, 방향을 설정하는 코드(`dir=`, `document.dir`, `I18nManager` 등)의 위치, 물리 CSS 방향 수 |
| 원본 앱 파일을 수정하지 않음 | 파일을 읽기만 하고 `git rev-parse HEAD`만 실행합니다. 테스트가 실행 전후 모든 파일의 SHA-256과 수정 시각을 비교합니다 |

종료 코드: 0 통과, 1 출시 언어에 오류, 2 비교할 카탈로그 없음(`status: "unknown"`). `registry.json`이 옆에 있으면 그 파일의 active·bundled 언어만 출시 언어입니다. 없으면 찾은 모든 언어를 출시 언어로 보고, 그 사실을 `limitations`에 적습니다.

JSON: [`schemas/scan-report.schema.json`](../schemas/scan-report.schema.json) — `kind: "universal-i18n.scan"`, `schemaVersion: "1.0"`, `mode: "zero-config"`, `readOnly: true`.

BO 호환을 위해 `check --json`·`audit --json`과 같은 모양을 씁니다.
- `coverage[]`: `tag`, `shipped`, `status`, `reviewStatus`, `keys`, `translated`, `missing`, `problems`, `criticalMissing`. 설정이 없으면 중요 namespace를 모르므로 `criticalMissing`은 항상 `null`입니다.
- `errors[]`: `check`와 같은 문자열(`de: missing key shop.buy`, `ar/ui: missing plural apples_zero`)입니다. 출시 언어의 것만 들어갑니다.
- `audit`: `findings`, `files`, `blocking`(`audit --json`과 같음), 그리고 `sources`, `unusedConfidence`, `dataText`.
- `targetCommit`, `contentDigest`(`check --json`과 같은 방식), `limitations`.

### 그 밖

- `audit`: 깨진 심볼릭 링크(Capacitor의 `ios/App/CapApp-SPM/symlinks`)에서 ENOENT로 멈추지 않고 건너뜁니다. 링크된 폴더는 따라가지 않습니다. Diceblio 실행 중 발견했습니다.
- Node API 추가: `scanApp`, `formatScan`, `languageTag`, `SCAN_REPORT_SCHEMA_VERSION`.
- `check:consumer`가 설치된 패키지로 `scan --json`도 실행합니다.

## 4. Orchestrator 연동 변경사항

BO 저장소는 고치지 않았습니다(다른 레포 수정 금지). 0.5.0을 잠글 때 BO에서 별도 PR로 할 일입니다.

1. **잠금**(`scripts/lock.mjs`로 생성):
   - `version` 0.5.0, `commit`은 `v0.5.0` 태그가 가리키는 커밋, `entrySha256`는 위 값.
   - `schemas`에 `scan: schemas/scan-report.schema.json` 추가.
   - `schemaVersion`(check 보고서)은 **1.1 그대로**입니다. `scan` 보고서는 자체 `schemaVersion: "1.0"`입니다.
   - `capabilities`에 `scan-json` 추가, `allowedCommands`에 `scan` 추가.
2. **어댑터**(`packages/adapters/src/native.ts`의 `i18n`):
   - 앱에 `universal-i18n.config.json`이 있으면 지금처럼 `check --json`과 `audit --json`을 씁니다. 바꿀 것 없음.
   - 없으면 지금은 `check`가 exit 2(`status: "error"`, "config not found")라서 `blocked`로 끝납니다. 이때 `scan --json`을 실행합니다.
     - 잠근 커밋의 `scan` schema로 검증합니다. `kind === "universal-i18n.scan"`, `readOnly === true`, `status`와 종료 코드가 일치(`pass`↔0, `fail`↔1, `unknown`↔2)해야 합니다.
     - `status === "fail"`이면 차단 finding을 만들고, `coverage[]`로 언어별 finding을 만듭니다. `check --json`과 같은 필드라 기존 코드를 그대로 쓸 수 있습니다.
     - `status === "unknown"`(카탈로그 없음)은 통과가 아니라 `unknown`입니다.
     - `baseLanguage.confidence`와 `catalogs[].confidence`가 `low`이면 결과를 "확인 필요"로 표시합니다. 기준 언어를 사람이 정하면 `--source`로 다시 실행합니다.
     - `audit` 부분은 `audit --json`과 같게 읽습니다.
   - `scan`의 결과는 설정이 있는 `check`보다 약한 증거입니다. 중요 namespace와 검토 상태를 모르기 때문입니다. 출시 판정(`releaseReady`)은 `scan`에 없습니다.
3. **테스트**: 설정 없는 앱 픽스처로 `scan --json` 계약 테스트를 추가합니다(0·1·2 종료 코드, schema 검증, 실행 전후 파일 불변).
4. **문서**: `docs/INTEGRATION.md`의 universal-i18n 행, 지시서 항목 1을 완료로 표시.

## 5. 실제 테스트 결과

### universal-i18n (실제 실행)

| 검사 | 결과 |
|---|---|
| `pnpm typecheck` | 통과 |
| `pnpm test` (vitest) | **203/203 통과** (0.4.0의 189 + `scan` 14) |
| `pnpm dist` → `pnpm check:dist` | `dist is up to date` |
| `pnpm check:consumer` | npm·pnpm 설치 모두 `--version 0.5.0, check --json pass, scan --json pass` |
| `scan` schema | 세 실제 앱의 `scan --json` 출력이 `schemas/scan-report.schema.json`(ajv, strict)을 통과 |

`scan` 테스트 14개가 다루는 것:
- 세 가지 파일 배치, 부분 폴더(`bundled`+`remote`), 레지스트리가 있을 때와 없을 때
- 기준 언어 근거와 신뢰도(정적 import, registry, 한국어 문장 키, `--source`, 근거 없음 → `low`)
- 누락·placeholder·i18next 복수형·ICU 복수형·깨진 문자(진짜 악센트는 제외)·긴 번역·복수형 후보
- 기준 언어에 키가 없으면 완료율 `null`, 카탈로그가 없으면 `unknown`/exit 2
- RTL 코드 근거와 물리 CSS, 하드코딩 문자열과 데이터 파일 구분
- 깨진 심볼릭 링크와 자기 자신을 가리키는 링크
- 모든 테스트에서 실행 전후 파일 SHA-256·수정 시각 동일

### 세 앱에서 설정 방식과 무설정 방식 비교

세 앱 모두 읽기 전용으로 실행했습니다. 실행 전후 `git status`가 비어 있고, 추적·미추적 파일 전체의 내용 해시가 같았습니다. 이 공개 저장소에는 개수와 상태만 적습니다. 키, 문구, 코드는 적지 않습니다.

| 앱 (커밋) | 설정 방식 | 무설정 `scan` | 일치 |
|---|---|---|---|
| Diceblio (`7f5bdbd`) | universal-i18n `check`: 설정 없음, **exit 2**(실제 실행). 앱 자체 검사기 `scripts/i18n-check.ts`(임시 복사본에 의존성 설치 후 실제 실행): "8 languages, 1442 keys each, all complete", 통과 | 한 파일에 한 언어, 8개 언어, 1442 키, 카탈로그 신뢰도 high. 기준 언어 en, 신뢰도 medium(근거: 정적 import). 8개 언어 100%, 오류 0, 통과(exit 0) | 언어 수·키 수·완료 **일치** |
| Whyblio (`79fbdda`) | 앱의 설정으로 `check --json`(실제 실행): 통과, ko 619/619, en planned 0/619. `audit --json`: blocking 0 | 언어별 폴더, 2개 언어, 619 키, high. 기준 언어 ko, high(근거: registry, 생성 파일의 정적 import, 키 수). ko 100%, en 0%(planned, 출시 아님), 통과 | 언어별 키·번역·누락·출시 여부 **일치**. 하드코딩 0 = 설정 방식 blocking 0 |
| BulLeo (`9242138`, origin/main의 `git archive`) | 모의 실행: 레지스트리와 `bundled`+`remote`를 한 `catalogs/`로 합친 임시 복사본에 설정을 만들어 `check --json` 실행. 통과, 39개 언어, 출시 20, 출시 가능 1(ko) | 폴더 부분 `bundled`+`remote`, 39개 언어, 2577 키, high. 기준 언어 en, high(근거: registry). 출시 20개 100%, 계획 19개 62.4%, 통과 | 39개 언어 모두 키·번역·누락·출시 여부 **일치** |

무설정 방식에만 있는 정보(실제 실행):

| 앱 | 하드코딩(막음) | 데이터로 분리 | 미사용 키(신뢰도) | 동적 키 | 긴 번역 후보 | 복수형 후보 | RTL |
|---|---|---|---|---|---|---|---|
| Diceblio | 43 | 0 | 621 (low) | 46 | 518 | 147 | RTL 언어 없음, 물리 CSS 11 |
| Whyblio | 0 | 5920 | 0 (low) | 90 | 0 | 0 | RTL 언어 없음 |
| BulLeo | 29 | 0 | 69 (low) | 276 | 7093 | 64 | ar·fa·he·ur, 방향 설정 코드 있음, 물리 CSS 7 |

해석:
- Diceblio의 하드코딩 43개 중 34개는 운영자용 관리 앱의 문자열입니다. 앱 자체 검사기는 게임 앱 폴더만 봅니다. 의도인지 사람이 판단해야 합니다.
- Diceblio의 미사용 키 621개 대부분은 콘텐츠 id로 만드는 키입니다. 앱 자체 검사기는 이를 id 목록으로 확인합니다. `scan`은 그 목록을 모르므로 신뢰도가 `low`입니다. **이 수치로 키를 지우면 안 됩니다.**
- Whyblio의 5920개는 학습 콘텐츠 데이터 파일의 한국어입니다. UI 문자열이 아니라서 하드코딩에서 뺐습니다.
- 긴 번역 후보는 화면 확인 대상이지 오류가 아닙니다. 실제 화면은 실행하지 않았습니다.
- 실행 시간: Diceblio 3.5초, Whyblio 0.4초, BulLeo 5.8초.

개발 중 실제 앱에서 발견해 고친 것:
- 체코어의 `íž`·`ší` 같은 정상 글자를 깨진 문자로 본 오탐. 규칙을 좁혔고, 정상 악센트는 제외하는 테스트를 추가했습니다.
- 한 언어 파일만 있는 폴더, 비어 있는 영어 카탈로그(Whyblio)를 못 찾던 것.
- 지역 변수 `t`를 쓰는 데이터 파일을 번역 호출로 본 것.
- Capacitor의 깨진 심볼릭 링크에서 멈추던 것(`audit`도 같은 문제였음).

### BO `updates.mjs analyze` (실제 실행, 읽기 전용 임시 BO 복사본)

PR 브랜치를 올린 뒤 BO 기본 브랜치 `a26da65`의 `node scripts/updates.mjs analyze universal-i18n --ref <브랜치 커밋>`로 확인합니다. 결과는 PR 설명에 적습니다.

### 미검증

- **GitHub Actions**: PR CI는 PR을 연 뒤 실행됩니다.
- **BO의 `scan` 소비**: BO는 아직 `scan`을 호출하지 않습니다(4절). BO 계약 테스트는 실행하지 않았습니다.
- **실제 화면과 기기**: 긴 번역 후보를 실제 화면에서 확인하지 않았습니다. iOS·Android도 실행하지 않았습니다.
- **네이티브 리소스**: Android `strings.xml`, iOS `.lproj`는 목록만 만들고 분석하지 않습니다.
- **다른 카탈로그 형식**: YAML, PO/gettext, XLIFF, ARB, `.properties`, JS/TS 객체 카탈로그는 찾지 않습니다. 세 앱에는 없었습니다.

## 6. 기존 인터페이스 호환성

| 인터페이스 | 0.4.0 → 0.5.0 | 근거 |
|---|---|---|
| 일반 `check` 출력·종료 코드 | 같음 | 기존 테스트, consumer 테스트 |
| `check --json` | 같음(schema 1.1, 같은 파일) | schema 파일 변경 없음 |
| `audit --json` | 같음. 깨진 링크에서 멈추지 않는 것만 다름 | 기존 테스트 |
| `unused-key` 문자열 | 설정 있는 앱은 같음(`ns:key`). namespace가 없는 카탈로그(Node API나 `scan`으로만 가능)는 `:key` 대신 `key` | 테스트 |
| 종료 코드 | 0·1·2 그대로. `scan`도 같은 뜻 | 테스트 |
| 공개 JS API | 추가만 | typecheck, consumer 테스트 |
| 언어팩·레지스트리·카탈로그 형식 | 변경 없음 | 기존 테스트 |

## 7. PR 상태와 사용자 조치

1. universal-i18n PR(세션 브랜치 → `main`): 열림, 병합 안 됨. 병합은 사용자 지시가 있을 때만 합니다. 병합 커밋 방식을 권합니다(맨 위 블록의 `commit`이 그대로 맞음).
2. `v0.5.0` 태그와 GitHub 릴리스: 승인 후 사용자가 만듭니다.
3. BO 0.5.0 잠금과 어댑터의 `scan` 사용(4절): BO에서 별도 PR. 승인 필요.
4. 앱 쪽(각 앱 소유자 판단, 이 세션은 앱을 고치지 않음):
   - Diceblio: 관리 앱의 하드코딩 문자열을 둘지 결정. 숫자 변수가 있는 문장 147개의 복수형 처리 검토.
   - Whyblio: 영어 카탈로그가 비어 있습니다(planned). 출시 전에는 번역이 필요합니다.
   - BulLeo: 계획 언어 19개는 약 62%입니다. 출시 가능 언어는 원문(ko)뿐입니다.

## 8. 남은 과제

- 다른 카탈로그 형식(YAML, PO, XLIFF, ARB, JS 객체)과 네이티브 리소스 분석.
- 앱이 가진 id 목록(Diceblio의 콘텐츠 id)을 `scan`에 알려 미사용 키 신뢰도를 올리는 방법. 지금은 근거가 없어 규칙을 추가하지 않았습니다.
- 긴 번역 후보를 design-system 렌더링(`check --render`)과 연결해 실제 잘림으로 확인하는 것.
- `scan`이 가장 큰 카탈로그 하나만 분석합니다. 나머지는 목록과 신뢰도만 보고합니다(BulLeo의 모바일 앱 카탈로그 등).
- 이전부터 남은 것: 오류의 언어 귀속이 메시지 문자열 패턴에 의존함(구조화된 오류는 schema 1.2 후보), 실기기 검증 없음, BAA·BAP·AppPilot 미연동.

## 이전 버전 기록

- 0.4.0: 태그 `v0.4.0` → `d8bf749`(PR #13 squash 병합). 출시 가능 언어, `check --json` 1.1, `report`, `delta`, `check --render`, `pseudo`, 스토어 자료, 지역 분리. BO는 PR #12(`3eddfb7`)에서 0.4.0을 잠그고 `check --json`을 schema로 검증해 읽습니다.
- 0.3.0: 태그 `v0.3.0`. `--version`, `check --json` 1.0, review lock.
- 자세한 변경은 [CHANGELOG](../CHANGELOG.md)에 있습니다.
