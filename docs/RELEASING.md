# 릴리스와 버전

- 버전은 SemVer. 앱은 **태그(`#vX.Y.Z`, 저장소 `brilliance3/universal-i18n`, 옛 이름 `brilliance3/brilliance3-universal-i18n-core`) 또는 커밋으로 고정**한다. 브랜치·범위 지정 금지(자동 업데이트 금지).
- `dist/`는 커밋한다. git 의존성 설치 때 빌드가 일어나지 않게 하려는 것(npm은 build/prepare 스크립트가 있는 git 의존성을 빌드하려 한다 → 빌드 스크립트 이름은 `dist`).
- 릴리스 순서:
  1. `pnpm typecheck && pnpm test`
  2. 원본 앱과의 동작 비교(비공개 작업 저장소에서 수행)
  3. `pnpm dist && pnpm check:dist && pnpm check:consumer`
  4. `package.json` 버전 올리기, 변경 내역 기록, 커밋, 태그 `vX.Y.Z`
  5. `docs/BADS_HANDOFF.md`의 버전·`entrySha256`(`sha256sum dist/cli.js`)·schemaVersion·검증 결과를 갱신한다. BADS Orchestrator의 잠금은 그 저장소의 별도 PR로 바꾼다.
  6. 앱마다 별도 PR로 고정 버전을 올리고 그 앱의 검사·회귀 테스트를 돌린다. **여러 앱을 한 번에 올리지 않는다.**
- 깨지는 변경(MAJOR): API 이름·동작, 저장 형식 읽기, 누락 정책. 반드시 이전 가이드에 적는다.
