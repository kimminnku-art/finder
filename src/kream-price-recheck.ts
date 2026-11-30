import {IMPORT_CHANNEL} from './core/buyma-import';
import {kreamPriceRow,supplierSizeKey,withKreamPriceRow} from './core/supplier-cost';
import {linkedPurchaseUrl,normalizePurchaseUrl} from './core/purchase-source';
import {batchRegistrationCosts,type BatchEntry} from './core/batch-listing';
import {updateBatchPurchaseRows} from './core/purchase-edit';
import type {Price} from './core/types';

export type CheckedQuote={size:string;amount:number|null};
export type Sheet={url:string;at:string;rows:CheckedQuote[]};
export function kreamLink(entry:BatchEntry){
 try{return normalizePurchaseUrl(linkedPurchaseUrl(entry.workspace));}catch{return '';}
}
export function checkedRows(entry:BatchEntry,sheet:Sheet){
 if(!sheet.url||sheet.url!==kreamLink(entry))throw Error('KREAM 상품 주소가 달라졌습니다. 다시 확인하세요.');
 const {rows,product}=entry.workspace, key=(s:string)=>supplierSizeKey(s,product.category==='신발');
 const sizeCounts=new Map<string,number>(),quotes=new Map<string,CheckedQuote|null>();
 for(const row of rows){const k=key(row.size);sizeCounts.set(k,(sizeCounts.get(k)??0)+1);}
 for(const quote of sheet.rows){const k=key(quote.size);quotes.set(k,quotes.has(k)?null:quote);}
 return rows.map(row=>{
  const k=key(row.size),quote=quotes.get(k);
  if(!quote||sizeCounts.get(k)!==1)return {before:row,after:row,matched:false,changed:false};
  const old=kreamPriceRow(row),availability=quote.amount===null?'out-of-stock':'available';
  const next:Price={...old,amount:quote.amount,availability,source:'public',sourceUrl:sheet.url,observedAt:sheet.at,
   feeOverride:quote.amount===old.amount?old.feeOverride:null,note:'KREAM 구매 옵션에서 재확인'};
  return {before:row,after:withKreamPriceRow(row,next),matched:true,changed:old.amount!==quote.amount||((old.availability==='out-of-stock')!==(availability==='out-of-stock'))};
 });
}
export function applyCheckedSheet(entry:BatchEntry,sheet:Sheet){
 const rows=checkedRows(entry,sheet);
 if(!rows.some(r=>r.matched))return entry;
 const workspace={...entry.workspace,rows:rows.map(r=>r.after)};
 return updateBatchPurchaseRows([entry],workspace,batchRegistrationCosts(workspace),undefined,rows.filter(row=>row.changed&&!row.before.supplierOffer).map(row=>row.before.size))[0];
}
export function requestKreamSheet(url:string,signal:AbortSignal):Promise<Sheet>{
 return new Promise((resolve,reject)=>{
  const id=crypto.randomUUID();
  let timer:number;
  const cleanup=()=>{clearTimeout(timer);window.removeEventListener('message',receive);signal.removeEventListener('abort',abort);};
  function fail(message:string){cleanup();reject(new Error(message));}
  function abort(){fail('재확인을 중단했습니다.');}
  function receive(e:MessageEvent){
   const m=e.data;
   if(e.source!==window||e.origin!==location.origin||m?.channel!==IMPORT_CHANNEL||m.id!==id||m.url!==url)return;
   if(m.type==='PF_KREAM_RECHECK_STARTED'){clearTimeout(timer);timer=window.setTimeout(()=>fail('KREAM 응답 시간이 초과되었습니다.'),35000);return;}
   if(m.type!=='PF_KREAM_RECHECK_RESULT')return;
   const r=m.result;
   if(!r?.ok){fail(typeof r?.error==='string'?r.error:'KREAM 가격을 확인하지 못했습니다.');return;}
   if(r.url!==url||!Number.isFinite(Date.parse(r.at))||!Array.isArray(r.rows)||!r.rows.length||r.rows.length>500||
    !r.rows.every((v:CheckedQuote)=>v&&typeof v.size==='string'&&v.size.trim().length>0&&v.size.length<=80&&(v.amount===null||Number.isSafeInteger(v.amount)&&v.amount>0&&v.amount<=100_000_000))){fail('KREAM 응답의 상품·가격을 확인할 수 없습니다.');return;}
   cleanup();resolve({url,at:r.at,rows:r.rows});
  }
  if(signal.aborted){abort();return;}
  timer=window.setTimeout(()=>fail('통합 확장을 업데이트하고 이 페이지를 새로고침하세요.'),2200);
  window.addEventListener('message',receive);signal.addEventListener('abort',abort,{once:true});
  window.postMessage({channel:IMPORT_CHANNEL,type:'PF_KREAM_RECHECK',id,url},location.origin);
 });
}
