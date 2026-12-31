# 앱에 적용하기 (마이그레이션 가이드)

앱에 적용할 때 이 순서를 따른다.

## 1. 기준선 먼저
1. 지금 i18n이 내는 **모든 키 × 모든 언어의 출력**을 파일로 저장한다(골든). 자리표시자는 정해진 값으로 채운다.
2. 앱의 기존 테스트·빌드가 통과하는지 확인한다.

## 2. 카탈로그와 레지스트리
1. 번역을 `catalogs/<BCP47>/<namespace>.json`으로 옮긴다. 이미 한 폴더에 `<영역>.<언어>.json`으로 두는 앱은 파일을 옮기지 말고 설정에 `"catalogLayout": "flat"`을 넣는다(게임이 읽는 경로가 그대로라 런타임이 바뀌지 않는다). 키·문구는 바꾸지 않는다. 언어 코드만 BCP 47로(`zh`→`zh-Hans`, `zh-TW`→`zh-Hant`).
2. `registry.json`: 원문 언어 `reviewStatus: source`, 사람이 검토하지 않은 번역은 `draft`, 기계 번역은 `machine`. 완전하지 않은 언어는 `planned`.
3. `universal-i18n.config.json`을 만들고 `npx universal-i18n generate && npx universal-i18n check`. i18n이 전혀 없는 앱은 `npx universal-i18n init`으로 시작한다(기존 파일은 덮어쓰지 않는다).
4. `npx universal-i18n audit`으로 아직 코드에 박혀 있는 문구(제안 키 포함), 동적 키, 쓰이지 않는 키, RTL에서 깨지는 CSS를 확인한다. 보고만 하고 아무것도 바꾸지 않는다. 설정 파일이 없어도 돌아가므로(`--source ko`, `--dir src`) `init` 전에 앱을 건드리지 않고 먼저 규모를 볼 수 있다. 옮긴 뒤 CI에는 `audit --strict`를 넣는다.

| 기존 앱 특성 | 설정 |
|---|---|
| 원문이 한국어, 누락 시 한국어로 보였음 | 레지스트리 `"fallbacks": ["ko", "en"]` (원문 언어 → 영어) |
| 한국어 문장이 키 (`t('다시 하기')`, 점·콜론 포함) | `"sentenceKeys": true`, 번역기 `keySeparator: false, nsSeparator: false` |
| i18next 기본 `{{x}}` | `"interpolation": "double"` (문구를 고치지 않는다) |
| 저장값 `'auto'` = 기기 언어 | `normalize: { systemValues: ['auto'] }` |
| 저장값이 맨 코드(`'ko'`, `'zh-TW'`) | `localStorageStore(key, { format: 'plain' })` (이전 없이 그대로 읽음) |
| 다른 코드 체계를 쓰는 다른 읽는 쪽이 있음(포털) | `encode`로 쓰는 값만 변환 |
| 서버/DB에 언어 코드가 저장됨 | 앱 안에서만 BCP 47로 읽고 **저장값은 바꾸지 않는다** |

## 3. 연결
- React/Vite: `I18nProvider`(`useBrowserLocales`, `localStorageStore`, `applyToDocument`) + 기존 `t()`/`useT()` 인터페이스를 유지하는 얇은 래퍼. 화면 코드는 그대로 둔다.
- Expo: `useDeviceLocales`, `expoPreferenceStore`, `expoPackFiles`, `subscribeAppForeground`; `app.config.ts`에 `expoLocalesMap`·`iosInfoPlist`; Android는 생성된 `locales_config.xml`.
- 앱 이름·권한 문구(ATT 등)는 언어마다 `nativeStrings`에 둔다. Capacitor iOS는 `InfoPlist.strings`를 생성하고 Xcode 프로젝트에 한 번 추가한다. Android는 `values-<언어>/strings.xml`을 `check --release`가 확인한다([NATIVE.md](NATIVE.md)).
- 동적 키(`mission.${id}.title`)는 헬퍼 한 곳에서 만들고, 모든 id에 키가 있는지 테스트한다.
- 게임 엔진·시뮬레이션은 번역 때문에 고치지 않는다. 엔진이 내는 문구는 표시 계층에서 키로 바꾼다.

## 4. 검증
- 골든 테스트: 새 구현이 1번의 출력과 **글자 하나까지 같아야** 한다.
- 언어 결정(명시적 → 기기 순서 → 대체), 저장 형식 호환, 선택 UI(키보드·검색·포커스) 테스트.
- `npx universal-i18n check`를 CI에. 번들 크기 전후 비교를 보고서에 적는다.

## 출시 전
스토어 문구(`store` namespace), 오류 코드별 문구, 심사 메모: [APP_RELEASE.md](APP_RELEASE.md).

## 5. 언어 추가
`planned`로 레지스트리에 추가 → 카탈로그를 조금씩 채움(`check`가 진행률 표시) → 완성되면 `active` → `generate` → 네이티브 목록 갱신.
