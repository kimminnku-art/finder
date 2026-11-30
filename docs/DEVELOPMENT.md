# 개발 인수인계

## 구조와 실행

React/TypeScript/Vite 프론트, `src/core/` 계산·저장, `server/api.ts`/`server/adapters/` 수집·검색, `public/studio/` 통합 에디터, `extensions/` Chrome MV3 확장이다. `scripts/bundle-site.mjs`는 API/정적파일을 Sites Worker로 묶는다.

Node22+, `npm ci`, `npm test`, `npm run build`. `build`는 확장 패키지/TypeScript/Vite를 포함한다. `build:site`는 개인 hosting 설정이 필요하다. 공개 저장소의 예시 origin과 제외 파일은 PUBLIC-EXPORT.md 참조.

## 상품·저장 계약

- `src/core/types.ts`, `product-identity.ts`, `product-match.ts`에서 원본URL, KREAM 구매처, 품번·색상·출처를 구분한다.
- 미확인 사이즈 구매가는 null. 상품 최저가·최근 체결가·BUYMA 판매자가격을 원가로 복제하지 않는다.
- `batch-listing.ts`: `pf.batch-listing.v1`, 최대100개. draft/workspace/queue/선택/시간/묶음을 가진다.
- `queue=unpriced`는 가격을 채워도 미계산에 남는다. 저장 실패 시 UI만 성공으로 바꾸지 않는다. 손상값을 빈목록으로 덮어쓰지 않는다.
- 상품별 `pf.listing.v1:`, `pf.registration.v1:`, `pf.registration-price.v1:`, `pf.registration-rules.v1:`; 관세 override는 `pf.japan-tax.v1:`.
- 사진 IndexedDB `product-finder-photos-v1`(photos/jobs), 로고 `image-studio-logo-library`(logos). Git/서버 계정과 자동 동기화하지 않는다.
- 사진 parentId/order/hidden/keepInCurrent/selected를 유지. 편집본 저장은 원본 삭제가 아니다.

## 가격·세금

`calculations.ts`, `sales.ts`, `japan-customs.ts`, `japan-customs-models.ts`, `customs-settings.ts`가 계산 기준이다.

- 구매가·수수료/VAT·국내배송·기타비, 포장·국제배송, 환율, 판매수수료·이익을 구분한다.
- 환율은 100엔당 원화, 전일 이하 이전 거래일 기준. 실패/오래된 값은 표시한다.
- JK0.5~30kg 표는 다음 무게구간으로 올림. actual/volumetric 최대 기본값, 표 밖은 null.
- 개인사용 과세가격 판매가×0.6 추정. 저가면세 예외, 가죽신발 최저세액, 간이/일반 구간·반올림을 보존한다. 최신 확정 세율로 보장하지 않는다.
- 전액 duty/consumption과 원가 반영 appliedImportTax는 다르다. `importTaxForPricing`은 합계÷3을 한 번 반올림. 법적 감면 아님.
- 판매가 변경 시 세금·수수료·이익 재계산. 역산은 `requiredSale`을 사용하고 단순 세금 더하기로 대체하지 않는다.
- 최소이익 기본15,000원, 목표마진·정률/정액 수수료는 사용자 설정과 코드를 읽는다. 코드 기본값을 최신 공식 정책이라고 주장하지 않는다.

## 사이즈·추가금·묶음

- `price-image.ts`/`price-image-cards.ts`: 카드 위치와 사이즈·가격/재고를 연결. W220, 같은mm 다른US, 28-30바지 사례 보존.
- 명시 ‘구매입찰’은 품절이며 CSV행을 유지해 stock0. 가격 파싱 실패는 품절 확정 아님.
- `reference-price.ts`: 선택 구매가능 사이즈의 (최저분석가+중앙값)/2 제안.
- `listing-pricing.ts`: 공통 기본가, 기본100엔 옵션, 자동추가금1,000엔 반올림, ≤2,000엔 면제옵션, 수동추가금 정수그대로.
- 문의 표기로 바꿔도 실제 추가금대상 분모/분자 계산에서 사라지지 않는다.
- `registration.ts`: 최종 마진30% 초과 割引相談可; 독립 auto/show/hide override. 품절 제외.
- `PriceGroupEditor.tsx`, `price-groups.ts`, `price-group-actions.ts`: 묶음별표, 기본가/추가금, 다중선택/드래그/이동, 삭제묶음 미지정 복원.
- 묶음 variant ID/관리번호/사이즈 scope와 수동금액 보존. family 전체를 검증 후 원자 교체하며 다른 상품은 유지.
- `split-comment-links.ts`: 다른 묶음에 포함된 사이즈 안내. 게시된 BUYMA URL은 사용자 후입력.

## UI·CSV

- `RegistrationSidebar.tsx`: 원본/KREAM링크, 전액 수입세, 접이식 원가, 별도 편집/업데이트/저장후이전·다음. 업데이트는 현재화면 유지.
- `BatchListing.tsx`: 일괄/미계산, 선택해제/선택빼기, 상하단 ZIP, 색상추가 자동선택 금지.
- `buyma-csv.ts`: UTF-8 BOM/CRLF/quoted cells, 신규 items.csv+colorsizes.csv 관계.
- 다운로드 시 일본 달력90일후 구매기한, 수량10, 관세포함1. available1/unavailable0.
- 설명은 商品コメント, 고정문은 色サイズ補足. GPT 설명목표 반각2000과 CSV 설명상한3000을 구분.
- 품절 포함20사이즈 초과는 초안도 다운로드 차단. 자동 잘라내기 금지.
- 상품사진19+고정안내1, 첫선택이 대표. 최신 순서와 실제 편집 Blob으로 공개URL을 만든다.
- `buyma-delivery.ts`: 추가금별 배송ID 정확매칭. 없는금액/무료포함 배송방법10개초과/공개요건실패→초안. 명시 초안 유지.
- `purchase-source.ts`: 원본판매자URL과 구매처URL 분리. 색상별 자기URL, 외부가격 적용시 유효한 실제조달처.
- `buyma-error-report.ts`, `ListingErrorCheck.tsx`: 오류ZIP 확인. 실제 사용자 파일을 테스트fixture로 커밋하지 않는다.

## 사진·로고

- `public/studio/product-store.mjs`, `product-bridge.mjs`: 상품키/작업ID/origin/window 검증. 로컬·운영 origin은 다른 DB.
- 원본/편집본 별도 보존, 이전사진 복원. 표지계약: 새대표1번, 직전대표2번, 나머지순서 유지.
- 사진4GB/상품100장/파일64MB 한도와 브라우저quota 구분, 저장·선택변경 같은 트랜잭션.
- 대표용 기본1200square contain, 문구30px, 검정테두리12px, 흰JPEG품질100, 배경제거OFF. 저장프리셋 우선 가능.
- 로고는 보관함 실제 로고 우선. SVG 원문실행 금지, 출처·라이선스 보존.
- `color-photos.ts`: 같은 KREAM product_series의 상단 갤러리만. 상세설명/스타일 제외. 일부실패 자동담기보류, 새색상 원가/재고는 복제하지 않음.
- `server/listing-images.ts`/`listing-image-store.mjs`: 선택Blob MIME/magic/SHA256 확인, 게시후 익명GET 대조. 전체클라우드백업 아님.

## 통합 확장

- 통합MV3 버전2.3.0, 선택최대50, 사이트저장 ACK 후 대기자료정리.
- BUYMA목록, KREAM홈/랭킹/검색/상품/SPA유사상품전환, 우측상단1줄 도구.
- 스타일수집 별도창, activeTab가격담기, KREAM순차 임시탭 옵션가격/재고재확인.
- 로그인실패/DOM변경/가격불명 때 추정 금지. 자신이 만든 임시탭만 닫음.
- 확장빌드와 설치폴더업데이트·Chrome재로드는 별도. 기존 설치 ID/대기자료 보존.
- 쿠키추출/CAPTCHA우회/모든사이트 영구권한 확장 금지.

## 최저가 검색

- `supplier-query.ts`: 브랜드/품번/한영명, 일본어 가나·한자 제거.
- 자동후보는 Naver webkr1회 상위30개에서 등록소싱처 최대8페이지 확인. 전판매처 전수검색 아님.
- `supplier-offers.ts`: canonical, 모델·브랜드·색·사이즈, KRW, 재고/신품, 조건없는 배송비·수수료 확인. 미확인비용0처리 금지.
- 현재원가보다 총국내구매비용이 엄격히 낮은 동일옵션만 표시. 선택사이즈만 적용, KREAM baseline보존.
- `BatchSupplierSearch.tsx`가 해당상품 바로아래 후보표시. 확장가격도 같은비교.
- Google 직접검색을 펼칠 때 iframe실행. 최대8URL도 같은검증. opaque origin/별도CSP 유지.
- 후보0은 검색색인/접근제한/정보부족일 수 있다. 세계최저가·품절확정으로 말하지 않음.

## GPT·비용·검수

- `/api/ai-listing` Responses 서버API. 사용자 커스텀GPT 수동 복사흐름과 별개.
- 제목 Unicode60, 설명 Unicode1000+반각2000. 원문/확인된공식정보만, 없는소재·원산지·검색량 생성금지.
- D1예약카운터, 예산최대5달러, 요청당0.05내부예약, hard stop2026-11-29 00:00KST. 실제청구단가/잔액조회 아님.
- 자동작성 제한은 비용확인·승인 없이 해제하지 않는다.
- 관련 tests 후 TypeScript/build. 가격/CSV/사진/묶음/저장 회귀를 함께 검증.
- 운영데이터로 테스트하지 않고 임시파일은 추적해 정리. 실제배포·업로드·설치는 단위테스트와 별개로 보고.
