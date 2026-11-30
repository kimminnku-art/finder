# 공개용 복사본 설정

기준 소스: `5c8ac8a8e560a4b78e5005b1b389dd948c53d516`. 원본 운영 저장소는 변경하지 않았다.

## 제외/익명화

- 실제 env/키/토큰, Sites 런타임과 운영 hosting.json, 기존 Git 이력.
- 개인 대화·작업 경로·시트 URL이 들어간 과거 문서. 공개용 인수인계로 대체.
- 브라우저 사진·로고·목록, 실제 출품/오류 ZIP·CSV.
- dependencies/build/생성 ZIP. 재사용하는 테스트/모델/폰트/라이선스는 보존.
- 실제 리서치 sheet ID와 오류 ZIP 판매자 번호는 합성 fixture 값으로 교체.
- 개인 계산시트 SHEET_URL은 비우고 UI 링크 숨김. 시트 가져오기 기능은 유지.

## origin 설정

| 용도 | 공개용 예시 |
|---|---|
| 앱 | `https://product-finder.example.chatgpt.site` |
| 이전 편집기 | `https://image-studio.example.chatgpt.site` |
| 공개 사진 서버 | `https://listing-images.example.chatgpt.site` |

이 주소들은 실제 운영 주소가 아니다. 사용 시 다음 파일과 관련 테스트를 일관되게 변경한다. `*`로 허용범위를 확대하거나 출처 검증을 삭제하지 않는다.

- `src/core/buyma-import.ts`, `csv-photo-cache.ts`, `buyma-csv.ts`
- `server/listing-images.ts`: 상수와 LISTING_IMAGE_ORIGIN env가 정확히 일치해야 함
- `extensions/unified/manifest.json`, `extensions/buyma-importer/manifest.json`
- `extensions/kream-studio/background.js`, `editor-bridge.js`, `manifest.json`
- `public/studio/logo-transfer.mjs`와 origin 회귀 테스트

## 서버 설정

`.env.example`은 이름/비활성 기본값만 제공한다. 실제 비밀은 서버 제공자의 보안 설정에 넣는다. 비밀키를 `VITE_` 변수로 만들지 않는다.

- Naver: NAVER_CLIENT_ID, NAVER_CLIENT_SECRET.
- Google: GOOGLE_SUPPLIER_ENGINE_ID (공개 ID, 비밀키 아님).
- GPT: OPENAI_API_KEY, AI_ENABLED, AI_BUDGET_USD, AI_CREDIT_EXPIRES_AT, D1 AI_DB. 기본 비활성/예산0.
- 공개사진: 메인의 LISTING_IMAGE_ORIGIN/LISTING_IMAGE_SECRET, 별도 서버의 UPLOAD_SECRET/BUCKET.

`build:site` 사용 시 `config/hosting.example.json`을 참고해 로컬 `.openai/hosting.json`을 만든다. 기존 실제 project_id를 넣고 커밋하지 않는다. Git clone은 배포 권한이나 Codex 전용 도구를 이전하지 않는다.

업무 계산/CSV/사진저장 로직은 유지했다. 공개용 문서·무시규칙·템플릿과 익명화 설정만 다르다. 운영에 재사용할 때 예시 origin을 그대로 배포하지 않는다.
