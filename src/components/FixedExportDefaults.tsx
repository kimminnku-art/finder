import {purchaseDeadline} from '../core/buyma-defaults';
import notice from '../data/buyma-notice-image.json';
import './fixed-export-defaults.css';

export function FixedExportDefaults(){
 return <details className="fixed-export-defaults">
  <summary>공통 출품 설정 · 구매기한 90일 · 안내 이미지</summary>
  <div className="fixed-export-deadline"><b>구매기한 90일 고정</b><p>오늘 다운로드 시 <strong>{purchaseDeadline()}</strong>까지. 개별·일괄 ZIP을 받을 때마다 일본 날짜 기준 90일 뒤로 자동 설정됩니다.</p></div>
  <div className="fixed-export-image"><img src={notice.dataUrl} width={notice.width} height={notice.height} alt="품절 가능성이 있으니 재고와 추가 요금을 문의해 달라는 일본어 안내 이미지"/><div><b>안내 이미지 자동 첨부</b><p>개별·일괄 CSV의 모든 상품에 이 안내 이미지 한 장을 자동으로 넣습니다. 이전에 담아 둔 상품에도 적용됩니다.</p><a href={notice.dataUrl} download={notice.filename}>고정 이미지 다운로드</a><p className="fixed-export-image-status">등록 준비에서 체크한 상품 사진을 현재 순서대로 최대 19장까지 포함하고, 이 안내 이미지는 마지막에 넣습니다. 선택 사진이 없으면 안내 이미지만 포함됩니다. 내보낸 사진은 BUYMA가 읽을 수 있는 공개 이미지 주소로 저장됩니다.</p></div></div>
 </details>;
}
