import {useId} from 'react';
import type {DiscountConsultationRule,SizeChargeRule} from '../core/listing-pricing';

type Props={label:string;chargeRule:SizeChargeRule;discountRule:DiscountConsultationRule;onChargeChange:(rule:SizeChargeRule)=>void;onDiscountChange:(rule:DiscountConsultationRule)=>void;disabled?:boolean};
const discountLabels:Record<DiscountConsultationRule,string>={auto:'자동 (마진 30% 초과)',show:'항상 표시',hide:'표시 안 함'};
export function SizeTreatmentSelect({label,chargeRule,discountRule,onChargeChange,onDiscountChange,disabled}:Props){
 const statusId=useId();
 return <span className="size-treatment-select"><select aria-label={label} aria-describedby={statusId} disabled={disabled} value={chargeRule} onChange={event=>{
  const value=event.target.value;
  if(value.startsWith('discount:'))onDiscountChange(value.slice(9) as DiscountConsultationRule);
  else onChargeChange(value as SizeChargeRule);
 }}>
  <optgroup label="추가요금"><option value="auto">자동 적용</option><option value="charge">추가요금 유지</option><option value="manual">수동 입력</option><option value="waive">추가요금 면제</option><option value="inquiry">문의로 표시</option></optgroup>
  <optgroup label="할인 상담 문구"><option value="discount:auto">할인 상담: 자동 (마진 30% 초과)</option><option value="discount:show">할인 상담: 항상 표시</option><option value="discount:hide">할인 상담: 표시 안 함</option></optgroup>
 </select><small id={statusId} style={{display:'block'}}>할인 상담: {disabled?'재고 없음 · 표시 제외':discountLabels[discountRule]}</small></span>;
}
