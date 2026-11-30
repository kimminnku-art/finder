import {useState,type ReactNode} from 'react';
import {brandLabel} from '../core/brands';
import {safeImageUrl} from '../core/research';
import {registrationPrices,type RegistrationCosts} from '../core/registration';
import {rowCost} from '../core/supplier-cost';
import type {Price,Product} from '../core/types';

type Props={children?:ReactNode;product:Product;kreamLink:string;rows:Price[];costs:RegistrationCosts;onPrice:(size:string,amount:number|null)=>void;onAvailability:(size:string,availability:'available'|'out-of-stock')=>void};
const won=(value:number)=>Math.round(value).toLocaleString('ko-KR')+'원';
export function RegistrationSidebar(p:Props){
 const [message,setMessage]=useState(''),[error,setError]=useState('');
 const sales=registrationPrices(p.rows,p.costs);
 function edit(action:()=>void){try{action();setError('');setMessage('변경한 구매가·재고를 저장했습니다. 아래 예상 가격에도 반영됩니다.');}catch(e){setMessage('');setError(e instanceof Error?e.message:'저장하지 못했습니다. 다시 시도해 주세요.');}}
 return <aside className="registration-sidebar" aria-label="현재 상품 링크·예상 수입세·구매 원가">
  <div className="registration-sidebar-product">
   <div className="registration-sidebar-identity">
    {safeImageUrl(p.product.image)&&<img src={p.product.image} alt={p.product.name}/>}
    <div><strong>{brandLabel(p.product)||'현재 상품'}</strong><p>{p.product.name}</p></div>
   </div>
   <p className="registration-sidebar-model">{[p.product.model,p.product.color].filter(Boolean).join(' · ')}</p>
   <nav className="registration-sidebar-links" aria-label="현재 상품 원본 링크">
    {safeImageUrl(p.product.url)&&<a href={p.product.url} target="_blank" rel="noopener noreferrer">원본 상품 보기</a>}
    {p.kreamLink?<a href={p.kreamLink} target="_blank" rel="noopener noreferrer">KREAM 상품 보기</a>:<span>KREAM 링크가 아직 없습니다.</span>}
   </nav>
  </div>
  {p.children}
  <details className="registration-quick-cost">
   <summary><span>사이즈별 구매 원가<small>{p.rows.length}개 사이즈 · 확인·수정</small></span></summary>
   <div className="registration-quick-cost-body">
    <p className="registration-quick-cost-help">구매가는 원화로 입력하세요. 구매입찰은 ‘재고 없음’으로 선택합니다. 상품 기본 판매가는 유지됩니다.</p>
    {error&&<p className="registration-quick-cost-error" role="alert">{error}</p>}
    <p className="registration-quick-cost-message" role="status">{message}</p>
    {!p.rows.length&&<p>등록된 사이즈가 없습니다. 상품 분석에서 사이즈를 먼저 추가하세요.</p>}
    <ul>{p.rows.map((row,index)=>{
     const unavailable=row.availability==='out-of-stock',sale=sales[index];
     const total=rowCost(row,p.costs.costs,p.costs.premium,p.costs.fast,p.costs.extra);
     return <li key={row.size}>
      <div className="registration-quick-cost-row"><strong>{row.size}</strong><div>
       <label><span className="sr-only">{row.size} 빠른 수정 재고</span><select disabled={!!row.supplierOffer} value={unavailable?'out-of-stock':'available'} onChange={e=>edit(()=>p.onAvailability(row.size,e.target.value as 'available'|'out-of-stock'))}><option value="available">구매 가능</option><option value="out-of-stock">재고 없음 · 구매입찰</option></select></label>
       <label className="registration-quick-price"><span className="sr-only">{row.size} 빠른 수정 구매가 (원)</span><input type="number" min="1" step="1" inputMode="numeric" disabled={unavailable||!!row.supplierOffer} value={unavailable?'':row.amount??''} placeholder={unavailable?'재고 없음':'구매가 입력'} onChange={e=>{const value=e.target.value,amount=value===''?null:Number(value);if(amount!==null&&(!Number.isSafeInteger(amount)||amount<1)){setError('구매가는 1원 이상의 정수로 입력하세요.');return;}edit(()=>p.onPrice(row.size,amount));}}/><span aria-hidden="true">원</span></label>
      </div></div>
      {row.supplierOffer&&<a href={row.supplierOffer.url} target="_blank" rel="noopener noreferrer">{row.supplierOffer.shopName} 구매처 보기 · 변경은 구매처 가격 비교에서</a>}
      <div className="registration-quick-cost-totals">{unavailable?<span>BUYMA에도 재고 없음으로 반영</span>:<><span>국내 구매 원가 <b>{total?won(total.total):'입력 필요'}</b></span><span>분석 판매가 <b>{sale.saleJpy===null?'계산 대기':'¥'+Math.round(sale.saleJpy).toLocaleString('ja-JP')}</b></span></>}</div>
     </li>;
    })}</ul>
   </div>
  </details>
 </aside>;
}
