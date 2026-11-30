import {useState} from 'react';
import {useSupplierOffers,type SupplierOffer} from '../supplier-offer-inbox';
import {applySupplierOffer,kreamPriceRow,latestSupplierOffers,matchesSupplierSize,rowCost} from '../core/supplier-cost';
import {saleForCost} from '../core/sales';
import type {RegistrationCosts,registrationOffers} from '../core/registration';
import type {Price,Product} from '../core/types';

const won=(amount:number|undefined|null)=>amount==null?'미확인':Math.round(amount).toLocaleString('ko-KR')+'원';
type Props={product:Product;rows:Price[];costs:RegistrationCosts;current:ReturnType<typeof registrationOffers>;basePrice:number|null;onSave:(rows:Price[])=>void};

export function SupplierCostComparison({product,rows,costs,current,basePrice,onSave}:Props){
 const inbox=useSupplierOffers();
 const [size,setSize]=useState(''),[offerId,setOfferId]=useState('');
 const [message,setMessage]=useState(''),[error,setError]=useState('');
 const matches=latestSupplierOffers(inbox,product);
 const relevant=rows.filter(row=>row.supplierOffer||matches.some(offer=>matchesSupplierSize(product,row.size,offer)));
 const row=relevant.find(row=>row.size===size)??relevant[0];
 const applied=row?.supplierOffer;
 const candidates=row?matches.filter(offer=>matchesSupplierSize(product,row.size,offer)):[];
 if(applied&&!candidates.some(offer=>offer.url===applied.url))candidates.push(applied);
 const total=(offer:SupplierOffer)=>offer.priceKrw+offer.shippingKrw+offer.feeKrw;
 candidates.sort((a,b)=>Number(b.inStock)-Number(a.inStock)||total(a)-total(b)||b.capturedAt.localeCompare(a.capturedAt));
 const offer=candidates.find(item=>item.id===offerId)??candidates[0];
 const baseline=row?kreamPriceRow(row):undefined;
 const kream=rowCost(baseline,costs.costs,costs.premium,costs.fast,costs.extra);
 const sale=current.find(item=>item.size===row?.size)?.totalJpy??basePrice;
 const profit=(amount:number|undefined)=>saleForCost(amount,costs.shippingKrw,costs.rate,{...costs.settings,mode:'price',saleJpy:sale},basePrice??undefined)?.profitKrw;
 const supplierTotal=offer?total(offer)+costs.extra:undefined;
 const ambiguous=offer&&rows.filter(r=>matchesSupplierSize(product,r.size,offer)).length!==1;
 const difference=kream&&supplierTotal!==undefined?kream.total-supplierTotal:null;
 function save(value:SupplierOffer|null){
  if(!row)return;
  try{
   onSave(applySupplierOffer(rows,product,row.size,value));
   setMessage(row.size+' 사이즈에 '+(value?value.shopName:'KREAM')+' 원가를 적용했습니다.');
   setError('');
  }catch(e){setMessage('');setError(e instanceof Error?e.message:'원가를 저장하지 못했습니다.');}
 }
 function clear(){setError('');setMessage('');}
 return <details className="registration-rule-disclosure supplier-comparison">
  <summary>구매처 가격 비교 · 확장에서 담기 {relevant.length>0&&<strong>{relevant.length}개 사이즈</strong>}</summary>
  {!row||!offer?<p className="registration-hint">편집숍 상품 페이지에서 PF 확장을 열고 ‘이 편집숍 가격 담기’를 선택하세요. 이 상품과 품번·색상·사이즈가 일치하는 가격이 표시됩니다. 현재 품번 {product.sku||product.model||'미입력'} · 색상 {product.color||'미입력'}</p>:<>
  <div className="supplier-choice">
   <label className="field">적용할 사이즈<select value={row.size} onChange={e=>{setSize(e.target.value);setOfferId('');clear();}}>{relevant.map(item=><option key={item.size}>{item.size}</option>)}</select></label>
   <label className="field">비교할 구매처<select value={offer.id} onChange={e=>{setOfferId(e.target.value);clear();}}>{candidates.map(item=><option key={item.id} value={item.id}>{item.shopName} · {won(total(item))}{item.inStock?'':' · 재고 없음'}</option>)}</select></label>
  </div>
  <p className="registration-hint">{offer.sku} · {offer.color} · {offer.size}　<a href={offer.url} target="_blank" rel="noopener noreferrer">{offer.shopName} 상품 보기</a> · {new Date(offer.capturedAt).toLocaleString('ko-KR')} 확인</p>
  <div className="supplier-table"><table><caption className="sr-only">{row.size} 사이즈 국내 구매 원가 비교</caption><thead><tr><th>비교 항목</th><th>KREAM</th><th>{offer.shopName}</th></tr></thead><tbody>
   <tr><th>상품가</th><td>{baseline?.availability==='out-of-stock'?'구매입찰':won(kream?.price)}</td><td>{offer.inStock?won(offer.priceKrw):'재고 없음'}</td></tr>
   <tr><th>국내 배송비</th><td>{won(kream?.shipping)}</td><td>{won(offer.shippingKrw)}</td></tr>
   <tr><th>구매 수수료</th><td>{won(kream?.fee)}</td><td>{won(offer.feeKrw)}</td></tr>
   {costs.extra>0&&<tr><th>공통 추가 비용</th><td>{won(costs.extra)}</td><td>{won(costs.extra)}</td></tr>}
   <tr><th>국내 구매 원가</th><td>{won(kream?.total)}</td><td><b>{offer.inStock?won(supplierTotal):'재고 없음'}</b></td></tr>
   <tr><th>같은 판매가 기준 이익</th><td>{won(profit(kream?.total))}</td><td>{offer.inStock?won(profit(supplierTotal)):'—'}</td></tr>
  </tbody></table></div>
  <p>현재 적용 원가 <b>{applied?.shopName||'KREAM'} · {won(rowCost(row,costs.costs,costs.premium,costs.fast,costs.extra)?.total)}</b>{offer.inStock&&difference!==null&&<> · {difference===0?'두 구매처의 원가가 같습니다.':won(Math.abs(difference))+(difference>0?' 절감 가능':' 더 높음')}</>}</p>
  {ambiguous&&<p className="profit-warning">같은 규격의 사이즈가 중복되어 있습니다. 사이즈명을 먼저 확인하세요.</p>}
  <div className="supplier-actions"><button type="button" className="primary" disabled={!offer.inStock||ambiguous||offer.id===applied?.id} onClick={()=>save(offer)}>{offer.id===applied?.id?'적용 완료':row.size+'에 이 구매처 원가 적용'}</button>
   {applied&&<button type="button" onClick={()=>save(null)}>이 사이즈 KREAM 원가로 복원</button>}</div>
  </>}
  {message&&<p role="status">{message}</p>}{error&&<p className="registration-quick-error" role="alert">{error}</p>}
 </details>;
}
