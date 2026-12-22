# 네이티브 문자열(앱 이름·권한 문구)

앱 화면 밖에서 OS가 보여 주는 문구: 홈 화면 앱 이름, 시스템 로그인 확인창의 앱 이름, 권한 요청 문구
(추적 허용 ATT, 모션, 카메라 …). 이 문구들은 카탈로그가 아니라 네이티브 설정에 들어가므로 따로 관리한다.

> 근거: 2026-12-22 확인에서 Capacitor 앱 5개 모두 `ios/App/App`에 `InfoPlist.strings`가 없고
> `Base.lproj`만 있었다. 그래서 ATT 문구(`NSUserTrackingUsageDescription`)가 Tilblo는 한국어로만,
> Aeroblio·Puzzlory·Mazeblio·Dotblio는 영어로만 나왔고, 앱 이름도 언어별로 없었다.
> 시스템 로그인 확인창의 앱 이름은 `CFBundleName`이다(출처 #C: 'App'으로 나옴, `$(PRODUCT_NAME)`, gravity_tetris #53).

## 원본: `nativeStrings`
언어마다 파일 하나. 형식은 Expo `locales` 맵과 같다(그대로 `expoLocalesMap`에 쓴다).

```jsonc
// universal-i18n.config.json
"nativeStrings": {
  "dir": "locales/native",
  "ios": ["CFBundleDisplayName", "CFBundleName", "NSUserTrackingUsageDescription"],
  "android": ["app_name"]
}
```
```jsonc
// locales/native/ko.json
{
  "ios": {
    "CFBundleDisplayName": "틸블로",
    "CFBundleName": "틸블로",
    "NSUserTrackingUsageDescription": "맞춤 광고를 보여 줄 때만 써요."
  },
  "android": { "app_name": "틸블로" }
}
```
- `check`(릴리스가 아니어도): 출시 언어(`active` + `bundled`)마다 파일이 있고 `ios`·`android`에 적은 키가 비어 있지 않아야 한다.
- 문구는 앱 카탈로그와 같은 규칙으로 번역·검토한다. 사람이 검토하지 않은 번역은 그 언어의 `reviewStatus`를 따른다.

## Capacitor·네이티브 iOS
1. 설정에 두 가지를 더한다.
   ```jsonc
   "generated": { "iosInfoPlistStrings": "ios/App/App" },
   "nativeStrings": {
     "dir": "locales/native",
     "ios": ["CFBundleDisplayName", "CFBundleName", "NSUserTrackingUsageDescription"],
     "iosInfoPlist": "ios/App/App/Info.plist",
     "iosProject": "ios/App/App.xcodeproj/project.pbxproj"
   }
   ```
2. `npx universal-i18n generate` → 출시 언어마다 `ios/App/App/<언어>.lproj/InfoPlist.strings`가 생긴다(생성 파일, 손으로 고치지 않는다; 고치면 `check`가 실패).
3. **한 번만, Xcode에서**: 생성된 `.lproj` 폴더들을 App 타깃에 추가하고 `InfoPlist.strings`를 Localize한다.
   프로젝트 파일(`project.pbxproj`)에 들어가야 iOS가 읽는다. 언어를 추가하면 그 언어도 Localization에 더한다.
4. `npx universal-i18n check --release`가 확인하는 것:
   - `Info.plist`에 있는 사용자에게 보이는 키(`NS…UsageDescription`, `CFBundleDisplayName`, `CFBundleName`)마다 출시 언어 전부에 문구가 있는지. `CFBundleIdentifier`처럼 사람이 보지 않는 키는 보지 않는다.
   - `generated.iosInfoPlistStrings`가 설정돼 있는지(없으면 문구가 앱에 들어가지 않는다).
   - Xcode 프로젝트에 `InfoPlist.strings`가 있고 `knownRegions`에 출시 언어가 모두 있는지.

`.lproj` 폴더 이름은 레지스트리의 BCP 47 태그 그대로다(`ko`, `en`, `zh-Hans`, `zh-Hant`).

## Android(Capacitor·네이티브)
`generate`가 만드는 `locales_config.xml`은 시스템 언어 설정에 나올 언어 목록일 뿐이다. 앱 이름 같은 문구는
`res/values-<언어>/strings.xml`에 따로 있어야 그 언어로 보인다.

> 근거: 요청 2(2026-12-22, `locales_config.xml` 생성과 짝). marblemaze(읽기 전용 확인)도 `res/values/`만 있어
> 다른 언어에서는 `values/`의 앱 이름이 보인다.

```jsonc
"nativeStrings": {
  "dir": "locales/native",
  "android": ["app_name", "title_activity_main"],
  "androidRes": "android/app/src/main/res",
  "androidDefaultLocale": "en"
}
```
- `check --release`: 출시 언어마다 `strings.xml`이 있고 `android`에 적은 키(비워 두면 `app_name`)에 문구가 있는지 본다.
- 폴더 이름: `values-ko`, `values-pt-rBR`, 문자 체계가 있으면 `values-b+zh+Hant`. Android가 함께 읽는 옛 이름도
  인정한다(`values-zh-rTW`·`values-zh-rHK`는 번체, `values-zh-rCN`은 간체, 히브리어 `values-iw`, 인도네시아어 `values-in`).
- `androidDefaultLocale`: `res/values/`(한정자 없음)의 언어. 그 언어만 `values/`에 둘 수 있다. 설정하지 않으면
  출시 언어 전부가 자기 폴더를 가져야 한다.
- `package_name`·`custom_url_scheme`처럼 사람이 보지 않는 값은 `android`에 적지 않는다.
- `strings.xml`은 생성하지 않는다. 앱이 다른 값도 같이 두는 파일이라 덮어쓰지 않기 위해서다. 문구는 `nativeStrings`와 같게 손으로 맞춘다.

## Expo
Expo는 `app.config.ts`의 `locales: expoLocalesMap(supported, './locales/native')`가 같은 파일을 읽어 빌드할 때
`InfoPlist.strings`·`strings.xml`을 만든다. 그래서 `generated.iosInfoPlistStrings`·`iosInfoPlist`·`iosProject`는 쓰지 않는다.
대신 `nativeStrings.ios`에 `app.config`의 `ios.infoPlist`에 있는 `NS…UsageDescription` 키 전부와
`CFBundleDisplayName`, `CFBundleName`을 적는다. 그러면 Capacitor와 같은 키 범위를 `check`가 언어마다 확인한다.
