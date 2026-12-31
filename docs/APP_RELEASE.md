# 출시 전에: 스토어 문구, 오류 문구, 심사 메모

2026-12-22 여섯 게임(Tilblo, Aeroblio, Puzzlory, Mazeblio, Dotblio, Brickory)의 App Store 심사 대응에서 나온 다국어 항목이다.
각 항목에 근거(출처 표의 #, 참고 PR)를 적었다.

## 1. 스토어 문구도 카탈로그에 (`store` namespace)
> 근거: #J(App Store Connect IAP: 표시 이름·설명이 있어야 제출 가능), #I·#O("광고 제거" 상품이 안 보이면 5.6/2.1 위험,
> marblemaze #46, slide_puzzle_upgrade #24), 요청 3(Play 등록정보 번역이 Dotblio의 ko-KR 하나뿐).

IAP 표시 이름·설명, App Store 설명, Play 등록정보는 앱 화면의 문구와 같은 방법으로 번역·검토한다. 카탈로그에 `store`
namespace를 두고 `separateNamespaces`에 넣는다. 그러면 앱 번들(`resources`)에는 들어가지 않지만 `check`는 다른 문구와 똑같이 본다.

```jsonc
// universal-i18n.config.json
"separateNamespaces": ["store"]
```
```jsonc
// locales/catalogs/en/store.json
{
  "iap": {
    "removeAds": { "name": "Remove Ads", "description": "No full-screen ads between runs. One-time purchase." }
  },
  "appStore": { "subtitle": "…", "description": "…" },
  "play": { "shortDescription": "…", "fullDescription": "…" }
}
```
```jsonc
// locales/catalogs/ko/store.json
{ "iap": { "removeAds": { "name": "광고 제거", "description": "판 사이 전체 화면 광고가 없어요. 한 번만 구매해요." } }, … }
```

`check`가 보는 범위(테스트 `cli.test.ts` "store text …"):
- 출시 언어(`active` + `bundled`)마다 원문의 `store` 키가 전부 있어야 한다. 빠지면 `ar/store: missing key iap.removeAds.description`처럼 실패한다(`--release`가 아니어도).
- 자리표시자·빈 값·다른 문자(한글이 다른 언어에 섞임) 검사도 같다.
- `planned` 언어는 진행률만 보고한다.
- 글자 수 제한(스토어마다 다름)은 보지 않는다. 올릴 때 콘솔이 알려 준다.

IAP 이름·설명은 결제 문구다. 기계 번역(`reviewStatus: machine`)인 언어는 앱 안의 결제 기능처럼 검토 전까지 올리지 않는 것을 권한다
(올리지 않은 언어는 스토어가 기본 언어로 보여 준다).

스토어 언어 코드는 레지스트리 태그와 다를 수 있다. 올릴 때 콘솔의 코드로 바꾼다(예: `ko` → Play `ko-KR`,
`zh-Hans` → Play `zh-CN`, `zh-Hant` → Play `zh-TW`; App Store Connect는 `ko`, `zh-Hans`, `zh-Hant`). 정확한 목록은 각 콘솔에서 확인한다.
스토어에 직접 올리는 기능은 이 패키지에 없다.

## 2. 오류 코드마다 문구 하나씩
> 근거: #E·#F(gravity_tetris #55). 게스트에서 예전 Apple 계정으로 로그인하면 실패했고, 모든 Auth 오류를
> 'unavailable'로 바꿔 "인터넷 연결을 확인해 주세요"로 보여서 원인이 가려졌다. Tilblo는 새 문구를 만들지 않고
> 이미 번역된 문구를 재사용해 피했다.

앱이 오류 코드(예: `ApiErrorCode`, 로그인 실패 종류)를 하나 늘리면 **모든 언어에 문구가 하나 늘어야** 한다.
- `check`는 원문에 새 키가 생기면 출시 언어마다 누락을 오류로 낸다(`--release`가 아니어도). critical namespace도 같다.
  런타임에서 critical namespace(로그인·결제)의 빠진 문구는 다른 언어를 빌려 오지 않고 `⟦key⟧`로 보이며 보고된다.
  (테스트: `cli.test.ts` "a new key in a critical namespace …", `translator.test.ts` "critical namespaces …")
- 코드와 키를 타입으로 묶으면 키를 빠뜨린 코드는 컴파일이 안 된다. `generate`의 `keys`가 namespace마다 키 타입을 만든다(`sign-in` → `SignInKey`).

```ts
import type { SignInKey } from './i18n/generated/keys';

type SignInFailure = 'cancelled' | 'network' | 'refused' | 'credential-in-use' | 'unknown';

/** 실패마다 보여 줄 문구. null은 아무것도 보여 주지 않는다. */
export const SIGN_IN_FAILURE_TEXT = {
  cancelled: null,                    // 사용자가 창을 닫음: 오류가 아니다
  network: 'network',                 // 인터넷 연결을 확인해 주세요.
  refused: 'refused',                 // 이 계정으로는 로그인할 수 없어요.
  'credential-in-use': 'accountInUse', // 이 계정은 이미 다른 기록과 연결돼 있어요.
  unknown: 'unknown',                 // 로그인하지 못했어요. (오류 코드는 보고에 남긴다)
} as const satisfies Record<SignInFailure, SignInKey | null>;
```

권장 키 구성(`sign-in` namespace, `critical`):

| 상황 | 키 | 비고 |
|---|---|---|
| 사용자가 취소 | 없음 | 취소는 실패가 아니다. 문구를 보여 주지 않는다 |
| 네트워크 오류 | `sign-in.network` | 정말 네트워크일 때만 |
| 로그인 거부(계정·자격 증명 문제) | `sign-in.refused` | 네트워크 문구로 대신하지 않는다(#F) |
| 계정이 이미 다른 기록에 연결됨 | `sign-in.accountInUse` | 앱이 이 경우를 따로 다룰 때 |
| 그 밖의 실패 | `sign-in.unknown` | 원래 오류 코드는 로그·보고로 남긴다 |

서로 다른 원인은 서로 다른 키다. 새 키는 모든 출시 언어에 같은 변경에서 넣는다.

## 3. 심사 메모에 언어 바꾸는 경로
> 근거: #K(Tilblo App Review 2.1 정보 요청 대응). 실기기 녹화를 한국어 UI로 찍었다. **효과는 확인하지 못했다.**

녹화나 화면이 영어가 아니면, App Review 메모에 앱 안에서 영어로 바꾸는 경로를 적는 것을 권한다.
예: "The app follows the device language. To switch to English inside the app: Settings › Language › English."
경로는 실제 앱의 메뉴 이름(영어 UI 기준)대로 적는다.
