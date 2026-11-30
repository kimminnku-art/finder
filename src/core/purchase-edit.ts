import type {Price} from './types';
import {batchProductId,batchStockDraft,type BatchEntry,type BatchWorkspace} from './batch-listing';
import {registrationPrices,registrationSizeLabel,type RegistrationCosts} from './registration';
import {sizeKey} from './size-rows';

export function purchasePriceRows(rows:Price[],size:string,amount:number|null,now=new Date().toISOString()):Price[]{
 if(amount!==null&&(!Number.isFinite(amount)||amount<0))throw new Error('구매가는 0 이상의 숫자로 입력하세요.');
 if(rows.some(row=>row.size===size&&row.supplierOffer))throw Error('등록 준비의 구매처 가격 비교에서 KREAM 원가를 복원한 뒤 수정하세요.');
 return rows.map(row=>row.size!==size?row:{...row,amount,availability:amount!==null&&amount>0?'available':row.availability,feeOverride:amount===row.amount?row.feeOverride:null,source:amount===null?'unavailable':'manual',observedAt:amount===null?null:now,note:amount===null?'조회 불가':'현재 구매가 직접 확인 필요'});
}

// Keep the saved listing's content and pricing rules, while refreshing its current
// workspace and the size prices that depend on purchase costs. Never create a listing.
export function updateBatchPurchaseRows(entries:BatchEntry[],workspace:BatchWorkspace,costs:RegistrationCosts,now=new Date().toISOString(),affectedSizes?:readonly string[]):BatchEntry[]{
 const id=batchProductId(workspace.product),entry=entries.find(item=>item.id===id);
 if(!entry)return entries;
 const prices=new Map(registrationPrices(workspace.rows,costs).map(row=>[sizeKey(row.label),row]));
 const affected=affectedSizes?new Set(affectedSizes.map(size=>sizeKey(registrationSizeLabel(size)))):null;
 const draft={...entry.draft,sizes:entry.draft.sizes.map(row=>{
  if(affected&&!affected.has(sizeKey(registrationSizeLabel(row.size))))return row;
  const price=prices.get(sizeKey(registrationSizeLabel(row.size)));
  return !price?row:{...row,sale:price.saleJpy??0,availability:price.unavailable?'out-of-stock' as const:'available' as const};
 })};
 const next=structuredClone({...entry,workspace,draft:batchStockDraft({workspace,draft}),updatedAt:now});
 return entries.map(item=>item.id===id?next:item);
}
