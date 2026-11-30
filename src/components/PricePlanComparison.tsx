import {useMemo} from 'react';
import {comparePricePlans} from '../core/price-comparison';
import type {RegistrationCosts} from '../core/registration';
import {listingBasePrice,type ListingPricingOptions} from '../core/listing-pricing';
import type {Price} from '../core/types';
import './price-plan-comparison.css';

const yen=(value:number)=>'¥'+value.toLocaleString('ja-JP');
const won=(value:number)=>Math.round(value).toLocaleString('ko-KR')+'원';
type Props={rows:Price[];costs:RegistrationCosts;basePrice:number|null;options:ListingPricingOptions;excluded:string[];onApply:(price:number)=>void};
export function PricePlanComparison({rows,costs,basePrice,options,excluded,onApply}:Props){
 const result=useMemo(()=>comparePricePlans(rows,costs,basePrice,options,excluded),[rows,costs,basePrice,options,excluded]);
 const current=listingBasePrice(basePrice,options);
 return <details className="price-plan-comparison">
  <summary>가격 운영안 비교</summary>
  <p>선택한 구매 가능 사이즈 {result.total}개 기준입니다. 각 안을 비교한 뒤 원하는 기본가만 적용하세요. 원가·분석 판매가와 사이즈별 설정은 유지됩니다.</p>
  <p>추가금 줄이기 안은 분석 최저가 이상에서 실제 추가금 대상이 절반 미만이 되는 가장 낮은 기본가입니다. 현재 반올림·면제·수동 추가금 설정을 반영하며, 문의 사이즈도 추가금 대상으로 셉니다.</p>
  <div className="price-plan-scroll"><table aria-label="가격 운영안 비교표">
   <thead><tr><th>운영안 / 기본가</th><th>추가금 대상</th><th>예상 이익</th><th>배송방법</th><th>선택</th></tr></thead>
   <tbody>{result.plans.map(plan=><tr key={plan.id}>
    <td><b>{plan.title}</b><strong>{plan.basePriceJpy===null?'계산 불가':yen(plan.basePriceJpy)}</strong>{plan.reason&&<small>{plan.reason}</small>}</td>
    <td>{plan.ready?<><b className={plan.halfOrMore?'plan-warning':''}>{plan.extraCount} / {result.total}개</b><small>{plan.halfOrMore?'절반 이상 · 조정 필요':'절반 미만'}</small><small>문의 {plan.inquiryCount}개 포함</small></>:<span>가격 확인 필요{plan.missingPriceCount>0?` · ${plan.missingPriceCount}개`:''}</span>}</td>
    <td><b>{plan.minimumProfitKrw===null?'계산 자료 부족':`최저 ${won(plan.minimumProfitKrw)}`}</b><small>목표 최소 이익 {won(result.minimumProfitKrw)}</small><small className={plan.belowMinimumCount?'plan-warning':''}>미달 {plan.belowMinimumCount}개 · 미확인 {plan.unknownProfitCount}개</small>
     {!!plan.rows.length&&<details><summary>{plan.title} 사이즈별 이익</summary><ul>{plan.rows.map(row=><li key={row.size}><b>{row.size}</b> · {row.profit?`${won(row.profit.profitKrw)} · 마진 ${row.profit.marginPercent.toFixed(1)}%${row.profit.minimumMet?'':' · 최소 이익 미달'}`:'원가·환율·배송비 또는 가격 확인 필요'}{row.inquiry?' · 문의 견적 기준':''}</li>)}</ul></details>}
    </td>
    <td>{plan.ready?<><b>{plan.delivery.requiredCount}종 필요</b><small>무료 기본 배송 포함</small>{plan.delivery.missingAmounts.length>0&&<small className="plan-warning">미등록 추가금 {plan.delivery.missingAmounts.map(yen).join(', ')}</small>}{plan.delivery.overflowAmounts.length>0&&<small className="plan-warning">배송방법 10개 초과</small>}{plan.inquiryCount>0&&<small>문의 견적의 배송방법은 별도 확인</small>}</>:<span>계산 대기</span>}</td>
    <td>{plan.id==='current'?<span>현재 입력</span>:<button disabled={!plan.ready||plan.basePriceJpy===null||plan.basePriceJpy===current} aria-label={plan.title+' 기본가 적용'} onClick={()=>{if(plan.ready&&plan.basePriceJpy!==null)onApply(plan.basePriceJpy);}}>{plan.basePriceJpy!==null&&plan.basePriceJpy===current?'적용 중':'이 기본가 적용'}</button>}</td>
   </tr>)}</tbody>
  </table></div>
  <p>추가금 대상이 줄어도 최소 이익이 보장되지는 않습니다. 위 이익과 배송방법을 함께 확인하세요. 가격 차이가 너무 크면 가격대별 분리 출품을 검토하세요. 이 비교 기능은 상품을 자동으로 나누거나 출품하지 않습니다.</p>
 </details>;
}
