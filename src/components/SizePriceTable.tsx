import {useState} from 'react';
import {rowCost} from '../core/supplier-cost';
import {krwToJpy,saleForCost,type SaleSettings} from '../core/sales';
import type {Price,Settings} from '../core/types';
import type {ExchangeQuote} from '../core/exchange';
import {SizeRowEditor} from './SizeRowEditor';
import type {ApplySizeRows,SizeRowChange} from '../core/size-rows';

const won=(n:number|null|undefined)=>n==null?'—':Math.round(n).toLocaleString('ko-KR')+'원';
const yen=(n:number|null|undefined)=>n==null?'—':'¥'+Math.round(n).toLocaleString('ja-JP');
export function manualStockChange(rows:Price[],size:string,availability:NonNullable<Price['availability']>,observedAt=new Date().toISOString()):SizeRowChange{
 if(rows.some(row=>row.size===size&&row.supplierOffer))throw Error('등록 준비의 구매처 가격 비교에서 KREAM 원가를 복원한 뒤 수정하세요.');
 return {renames:{},rows:rows.map(row=>row.size!==size?row:{...row,availability,
  amount:availability==='out-of-stock'||row.availability==='out-of-stock'?null:row.amount,
  feeOverride:availability==='out-of-stock'||row.availability==='out-of-stock'?null:row.feeOverride,
  source:'manual',observedAt,note:availability==='out-of-stock'?'구매입찰 · 재고 없음 직접 확인':'구매 가능 직접 확인 · 현재 구매가 입력 필요'
 })};
}
type Props={
 onRows:ApplySizeRows;
 onFee:(size:string,fee:number|null)=>void;rows:Price[];selected:string;onSelect:(size:string)=>void;onPrice:(size:string,amount:number|null)=>void;onRemove:(size:string)=>void;
 costs:Settings;premium:boolean;fast:boolean;extra:number;shippingKrw:number|null;quote:ExchangeQuote|null;
 settings:SaleSettings;prices:Record<string,number|null>;onSettings:(change:Partial<SaleSettings>)=>void;onSalePrice:(size:string,amount:number|null)=>void;
};
export function SizePriceTable(p:Props){
 const {settings,rows,quote}=p;
 const [stockError,setStockError]=useState('');
 function setAvailability(size:string,availability:NonNullable<Price['availability']>){
  try{p.onRows(manualStockChange(rows,size,availability));setStockError('');}
  catch(error){setStockError('재고 상태를 저장하지 못했습니다. '+(error instanceof Error?error.message:'다시 시도해 주세요.'));}
 }
 const calculated=rows.map(row=>{
  const domestic=rowCost(row,p.costs,p.premium,p.fast,p.extra);
  return {row,domestic,sale:row.availability==='out-of-stock'?null:saleForCost(domestic?.total,p.shippingKrw,quote?.krwPer100Jpy,{...settings,saleJpy:p.prices[row.size]??null})};
 });
 const count=calculated.filter(r=>r.sale).length;
 const badMargin=settings.marginPercent==null||!Number.isFinite(settings.marginPercent)||settings.marginPercent<0||settings.marginPercent+settings.feePercent>=100;
 return <>
  <div className="batch-sales">
   <h3>전체 사이즈 판매가 계산</h3>
   <div className="batch-sales-controls">
    <label><input type="radio" name="table-sale-mode" checked={settings.mode==='price'} onChange={()=>p.onSettings({mode:'price'})}/> 사이즈별 판매가 직접 입력</label>
    <label><input type="radio" name="table-sale-mode" checked={settings.mode==='margin'} onChange={()=>p.onSettings({mode:'margin'})}/> 공통 목표 마진율로 자동 계산</label>
    <label className="field"><span>공통 목표 마진율 (%)</span><input type="number" min="0" max={100-settings.feePercent} step="0.1" value={settings.marginPercent??''} onChange={e=>p.onSettings({mode:'margin',marginPercent:e.target.value===''?null:Number(e.target.value)})}/></label>
    <label className="field"><span>공통 최소 이익 (원)</span><input aria-label="전체 사이즈 최소 이익 (원)" type="number" min="0" step="1000" value={settings.minProfitKrw??0} onChange={e=>p.onSettings({minProfitKrw:Math.max(0,Number(e.target.value))})}/></label>
   </div>
   <p>자동 계산은 목표 마진율과 최소 이익을 모두 충족하는 판매가를 구합니다. 환율·구매가·배송비 변경도 반영됩니다. 직접 입력한 판매가는 유지하고 최소 이익 미달 여부를 표시합니다. 최소 이익 0원은 이익 하한을 해제합니다.</p>
   <small>공통 적용: JK조광 배송비 {won(p.shippingKrw)} · 바이마 정률 {settings.feePercent}% + 정액 55~220엔 자동 · 일본 수입세는 각 사이즈 판매가에 반영 · 판매가 {settings.roundTo}엔 단위 올림{quote?' · '+quote.date+' 환율':''}</small>
   <p className="batch-sales-status" role="status">{settings.mode==='margin'&&badMargin?'목표 마진율은 0% 이상이며, 수수료율과의 합이 100%보다 작아야 합니다.':!quote?'환율 조회 또는 직접 입력 후 판매가와 마진율을 계산합니다.':p.shippingKrw==null?'해외배송 중량을 확인하면 판매가와 마진율을 계산합니다.':`${rows.length}개 사이즈 중 ${count}개 계산 완료${settings.mode==='margin'?' · 전체 공통 목표 '+settings.marginPercent+'%':' · 입력한 판매가 기준'}`}</p>
  </div>
  <SizeRowEditor rows={rows} onApply={p.onRows}/>
  <p className="muted">KREAM에 ‘구매입찰’로 표시된 사이즈는 ‘재고 없음 · 구매입찰’을 선택하세요. 일괄 출품에 저장하면 BUYMA CSV에도 재고 없음(0)으로 반영됩니다.</p>
  {stockError&&<p className="note" role="alert">{stockError}</p>}
  <div className="table-scroll size-pricing-table"><table aria-label="사이즈별 구매 원가와 판매가"><thead><tr>
   <th>선택 / 사이즈</th><th>재고 상태 / 즉시 구매가</th><th>엔화 판매가</th><th>마진율</th><th>구매 수수료</th><th>국내 배송</th><th>국내 구매 원가</th><th>국내 원가 (엔)</th><th>출처 / 상태</th><th/>
  </tr></thead><tbody>{calculated.map(({row,domestic,sale})=><tr key={row.size} className={p.selected===row.size?'selected':''}>
   <td><label className="size-label"><input type="radio" name="size" checked={p.selected===row.size} onChange={()=>p.onSelect(row.size)}/><b>{row.size}</b></label></td>
   <td><div style={{display:'grid',gap:8,minWidth:190}}><select disabled={!!row.supplierOffer} aria-label={row.size+' 재고 상태'} value={row.availability??''} onChange={e=>setAvailability(row.size,e.target.value as NonNullable<Price['availability']>)}><option value="" disabled>재고 확인 필요</option><option value="available">구매 가능</option><option value="out-of-stock">재고 없음 · 구매입찰</option></select><input aria-label={row.size+' 즉시 구매가'} type="number" min="0" disabled={!!row.supplierOffer||row.availability==='out-of-stock'} placeholder={row.availability==='out-of-stock'?'재고 없음':'가격 입력'} value={row.amount??''} onChange={e=>p.onPrice(row.size,e.target.value===''?null:Number(e.target.value))}/></div></td>
   <td className="size-sale">{row.availability==='out-of-stock'?<strong>재고 없음</strong>:settings.mode==='margin'?<><strong aria-label={row.size+' 계산된 엔화 판매가'}>{yen(sale?.sale)}</strong><small>{sale?(sale.minimumApplied?'최소 이익 '+won(settings.minProfitKrw)+' 반영':'목표 마진율 반영'):'계산에 필요한 값 미확인'}</small></>:<label className="size-sale-input"><span>¥</span><input aria-label={row.size+' 엔화 판매가'} type="number" min="1" step="1" placeholder="판매가 입력" value={p.prices[row.size]??''} onChange={e=>p.onSalePrice(row.size,e.target.value===''?null:Number(e.target.value))}/></label>}</td>
   <td className={'size-margin '+(sale&&sale.profit<0?'negative':'')}><b aria-label={row.size+' 마진율'}>{sale?sale.marginPercent.toFixed(2)+'%':'—'}</b><small>{sale?'예상 이익 '+won(sale.profitKrw):'—'}</small><small>{sale?yen(sale.profit):''}</small>{sale&&sale.dutyJpy!==null&&sale.consumptionJpy!==null&&<small>관세 {yen(sale.dutyJpy)} · 소비세 {yen(sale.consumptionJpy)} · 원가 반영 {yen(sale.appliedImportTaxJpy)} (⅓)</small>}{sale&&<small>정액 수수료 {yen(sale.fixedFee)} 포함</small>}{sale&&(settings.minProfitKrw??0)>0&&<small className={sale.minimumMet?'profit-ok':'profit-warning'}>{sale.minimumMet?'최소 이익 충족':sale.minimumSale===null?'최소 이익 달성 판매가 산출 불가':'최소 이익 미달 · '+yen(sale.minimumSale)+' 이상 필요'}</small>}</td>
   <td className="purchase-fee"><b>{won(domestic?.fee)}</b><small>{row.supplierOffer?'구매처 확인 금액':row.feeOverride!=null?'실제 금액 직접 입력':'요율 계산 · 예상'}</small>{!row.supplierOffer&&<details><summary>실제 수수료 입력</summary><input aria-label={row.size+' 실제 구매 수수료 (VAT 포함)'} type="number" min="0" step="1" placeholder="VAT 포함 원" value={row.feeOverride??''} onChange={e=>p.onFee(row.size,e.target.value===''?null:Number(e.target.value))}/><button className="text-button" disabled={row.feeOverride==null} onClick={()=>p.onFee(row.size,null)}>자동 계산 복원</button></details>}</td><td>{won(domestic?.shipping)}</td><td className="total">{won(domestic?.total)}</td><td>{yen(krwToJpy(domestic?.total,quote?.krwPer100Jpy))}</td>
   <td><span className={'badge '+(row.source==='manual'||row.source==='image'?'blue':'neutral')}>{row.availability==='out-of-stock'?'재고 없음 · 구매입찰':row.supplierOffer?row.supplierOffer.shopName:row.source==='image'?'이미지 반영':row.source==='public'?'KREAM 확인':row.source==='manual'?'수동 입력':'조회 불가'}</span><small>{row.observedAt?new Date(row.observedAt).toLocaleString('ko-KR'):'가격·재고 미확인'}</small></td>
   <td><button className="text-button" aria-label={row.size+' 삭제'} onClick={()=>p.onRemove(row.size)}>×</button></td>
  </tr>)}</tbody></table>{!rows.length&&<div className="empty"><b>아직 확인된 사이즈가 없습니다.</b><p>가격표 이미지를 적용하거나 아래에서 사이즈를 추가하세요.</p></div>}</div>
  <p className="muted fee-guidance">KREAM 기본 수수료는 일반 3%·일부 명품 가방/시계 2% (VAT 별도)입니다. 의류·신발은 일반 요율입니다. 프로모션 등으로 결제창 금액이 다르면 각 행의 ‘실제 수수료 입력’에 VAT 포함 금액을 넣으세요. 해당 사이즈 원가·판매가·마진율에 우선 반영됩니다. 구매가 변경 또는 이미지 재적용 시 실제 수수료를 다시 확인하세요. <a href="https://kream.co.kr/faq/241" target="_blank" rel="noopener noreferrer">공식 기준 ↗</a></p><small>마진율은 해외배송비·일본 수입세·바이마 수수료를 차감한 이익 ÷ 판매액입니다. 아래 포장 중량과 해외배송비는 모든 사이즈에 공통 적용됩니다.</small>
 </>;
}
