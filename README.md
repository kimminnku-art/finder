# Product Finder · BUYMA / KREAM

BUYMA 출품 준비를 위한 상품 분석·구매 원가·판매가·이미지 편집·CSV 도구입니다.
Product Finder, Image Studio, BUYMA/KREAM 통합 Chrome 확장이 들어 있습니다.

**개인 운영 앱의 공개용 복사본**입니다. 비밀키·개인 시트 주소·운영 프로젝트 설정·브라우저 상품 데이터·기존 비공개 Git 이력은 제외했습니다. 앱/이미지 서버/확장 연결 origin은 예시 주소입니다. 실제 사용 전 [설정 안내](docs/PUBLIC-EXPORT.md)를 읽으세요.

Claude Code: [CLAUDE.md](CLAUDE.md) → [개발 인수인계](docs/DEVELOPMENT.md).

## 주요 기능

- BUYMA/KREAM·리서치 시트 상품 가져오기, 일괄 분석, 동일상품 연결.
- 가격표 OCR, 사이즈명·순서·가격·재고 수정, 구매입찰→품절 CSV 반영.
- KRW/JPY 구매 원가, 국내·JK국제배송, BUYMA 수수료, 일본 예상 관세·소비세.
- 기본 판매가·추가금·할인 상담·가격 운영안 비교, 가격대별 분리 묶음.
- 등록 준비, 최대100개 일괄 출품, 별도 미계산 목록, 오류 ZIP 확인.
- 일본어 등록문, 선택 이미지 공개 URL, items/colorsizes CSV ZIP.
- 통합 이미지 편집, 로고 보관함, 이전 사진 복원, 대표사진·일괄 편집.
- 다른 색상 상품의 상단 갤러리 사진 수집·대표용 편집·일괄 담기.
- 확장 가격 담기, KREAM 재고/가격 재확인, 낮은 동일상품 구매처 비교.

공개 최저가/최근 거래가를 모든 사이즈 구매가로 대입하지 않습니다. 후보가 없다는 것이 전체 인터넷에 더 싼 상품이 없다는 보장은 아닙니다.

## 실행·검증

Node.js22 이상, npm이 필요합니다.

```sh
npm ci
npm run dev
npm test
npm run build
```

Vite 개발 서버는 일부 `/api` 미들웨어를 포함합니다. 현재 `vite.config.ts`는 Naver 서버 환경변수만 전달하므로 `.env` 파일 복사만으로 GPT/공개사진/D1까지 연결되지는 않습니다. 해당 기능에는 서버 비밀과 런타임 바인딩이 필요합니다.

`npm run pages:dev`는 빌드 후 Wrangler Pages 로컬 런타임을 실행합니다.

## 확장 빌드

```sh
npm run build:extension
```

압축 해제 결과는 형제 폴더 `../product-finder-extension`, 다운로드 ZIP은 앱의 public 폴더에 생성됩니다. 생성 ZIP은 Git에서 제외됩니다. 실제 origin을 설정한 뒤 설치하세요. 기존 확장 업데이트는 같은 설치 폴더와 Chrome 재로드를 사용합니다.

## 배포

현재 운영은 Sites용 Worker 번들 방식입니다. 일반 빌드는 `npm run build`, Sites 번들은 `npm run build:site`입니다. 후자는 개인 `.openai/hosting.json`이 필요하며 [템플릿](config/hosting.example.json)만 제공합니다. 실제 프로젝트 ID를 로컬에서 넣고 커밋하지 마세요.

`pages:deploy` 스크립트도 있지만 기존 운영 사이트와 자동 연결되어 있지 않습니다. GitHub 업로드는 사이트 배포가 아닙니다. 인증·공개범위·사진저장소·DB를 확인하고 배포하세요.

## 중요한 운영 규칙

- 바로 출품은 공개 모드 CSV 생성이며, 실제 BUYMA 업로드는 사용자가 합니다.
- CSV는 UTF-8 BOM/CRLF, `items.csv`와 `colorsizes.csv`를 함께 생성합니다.
- 품절 포함 사이즈20개 초과는 초안도 다운로드 차단합니다.
- 관세·소비세는 전액 표시, 비용에는 합계⅓ 반영이라는 운영 가정입니다. 법적 감면이 아닙니다.
- 사진·로고·출품 목록은 브라우저별 저장이며 Git에 포함되지 않습니다.
- GPT에는 예산/DB카운터/종료시점 제한이 있습니다. hard stop은 2026-11-29 00:00 KST입니다. 비용 승인 없이 연장하지 않습니다.

## 외부 자산

필요한 폰트·ONNX 모델·WASM 및 기존 라이선스를 보존했습니다. `public/studio/licenses.html`, `public/studio/licenses/`, `public/studio/fonts/`를 확인하세요. 공개 업로드만으로 프로젝트 전체에 새로운 오픈소스 라이선스를 부여하지 않습니다.
