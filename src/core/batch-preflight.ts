import {issueTarget,type RegistrationTarget} from './batch-actions';
import {batchEntryResult,type BatchEntry} from './batch-listing';
import type {BuymaBrand} from './buyma-catalog';
import {buymaReferenceSizes} from './buyma-category';
import {BUYMA_PRODUCT_IMAGE_LIMIT} from './buyma-csv';
import {resolveBuymaDelivery} from './buyma-delivery';
import {normalizeBuymaCsvText} from './buyma-safe-text';
import {listingOffers,offerSizeKey} from './listing-pricing';
import {normalizeSizeName,sizeKey} from './size-rows';

export type BatchPreflightIssue={
 severity:'error'|'warning';
 message:string;
 target:RegistrationTarget;
 sizes:string[];
};
export type BatchPreflightRow={entry:BatchEntry;issues:BatchPreflightIssue[]};
type Result=ReturnType<typeof batchEntryResult>;

function duplicates(values:string[]){
 const seen=new Set<string>(),repeated=new Set<string>();
 for(const value of values){
  if(!value)continue;
  if(seen.has(value))repeated.add(value);
  seen.add(value);
 }
 return repeated;
}

// The emitted rows include restored legacy out-of-stock options and exclude sizes omitted by the seller.
function inspectEntry(entry:BatchEntry,result:Result,photoCount:number|undefined,repeatedManagement:boolean):BatchPreflightRow{
 const issues:BatchPreflightIssue[]=[];
 const add=(severity:BatchPreflightIssue['severity'],message:string,target:RegistrationTarget,sizes:string[]=[])=>{
  if(!issues.some(issue=>issue.message===message&&issue.severity===severity)){
   issues.push({severity,message,target,sizes:[...new Set(sizes.filter(Boolean))]});
  }
 };
 const {headers,rows}=result.colorsizes;
 const nameIndex=headers.indexOf('サイズ名称'),refIndex=headers.indexOf('検索用サイズ'),stockIndex=headers.indexOf('在庫ステータス');
 const sizeRows=rows.map(row=>({name:offerSizeKey(row[nameIndex]),reference:row[refIndex],inStock:row[stockIndex]==='1'}));
 const available=sizeRows.filter(row=>row.inStock);
 const savedSizeKey=(name:string)=>sizeKey(offerSizeKey(normalizeBuymaCsvText(name)));
 const draftSizes=new Map(entry.draft.sizes.map(row=>[savedSizeKey(row.size),row]));
 const pricing=listingOffers(available.map(row=>({size:row.name,sale:draftSizes.get(savedSizeKey(row.name))?.sale})),entry.draft.basePriceJpy,entry.draft.pricingOptions);
 const duplicateSizes=duplicates(sizeRows.map(row=>normalizeSizeName(row.name)));
 const references=buymaReferenceSizes(entry.draft.settings.categoryId.trim());

 const csvIssue=(severity:BatchPreflightIssue['severity'],message:string)=>{
  let target=issueTarget(message),sizes:string[]=[];
  if(message.includes('일본 기준 사이즈')){
   target='reference-sizes';
   sizes=sizeRows.filter(row=>references.length?!references.some(ref=>ref.id===row.reference):row.reference!=='0').map(row=>row.name);
  }else if(message.includes('사이즈명이 중복')){
   target='sizes';
   sizes=sizeRows.filter(row=>duplicateSizes.has(normalizeSizeName(row.name))).map(row=>row.name);
  }else if(message.includes('사이즈명과 분석 판매가')||message.includes('반올림한 사이즈 판매가')){
   target='sizes';
   sizes=available.filter((row,index)=>{
    const sale=draftSizes.get(savedSizeKey(row.name))?.sale,offer=pricing.offers[index];
    return !row.name||((!Number.isSafeInteger(sale)||(sale??0)<=0)&&!(offer.rule==='manual'&&offer.totalJpy!==null));
   }).map(row=>row.name);
  }else if(message.includes('사이즈별 재고 상태')){
   sizes=entry.draft.sizes.filter(row=>row.availability!==undefined&&!['available','out-of-stock'].includes(row.availability)).map(row=>row.size);
  }else if(message.startsWith('수동 추가요금')){
   target='sizes';
   sizes=pricing.offers.filter(row=>row.rule==='manual'&&row.totalJpy===null).map(row=>row.sourceLabel);
  }else if(message.startsWith('문의 표시')||message.startsWith('실제 추가요금 대상')){
   target='sizes';
   sizes=pricing.offers.filter(row=>message.startsWith('문의 표시')?row.inquiry:(row.extraJpy??0)>0).map(row=>row.sourceLabel);
  }else if(message.startsWith('배송방법이 ')){
   target='sizes';
   const delivery=resolveBuymaDelivery(pricing.offers,pricing.ready);
   const amounts=message.includes('없는 추가요금')?delivery.missingAmounts:delivery.overflowAmounts;
   sizes=pricing.offers.filter(row=>row.extraJpy!==null&&amounts.includes(row.extraJpy)).map(row=>row.sourceLabel);
  }else if(message.startsWith('모든 사이즈가 재고 없음')){
   sizes=sizeRows.map(row=>row.name);
  }else if(message.startsWith('위 표에서 판매가가 계산된 사이즈')){
   target='sizes';
  }else if(message.startsWith('사이즈명의 첫 문자')){
   sizes=sizeRows.filter(row=>/^[\s\uFEFF]*[=+@-]/.test(row.name)).map(row=>row.name);
  }
  add(severity,message,target,sizes);
 };
 const missingMandatoryField=(target:RegistrationTarget)=>
  (target==='title'&&!entry.draft.title.trim())||(target==='body'&&!entry.draft.description.trim())||(target==='brand'&&!entry.draft.settings.brandId.trim());
 for(const message of result.errors){
  const target=issueTarget(message);
  if(missingMandatoryField(target)&&issues.some(issue=>issue.target===target))continue;
  csvIssue('error',message);
 }
 for(const message of result.warnings){
  // An incomplete draft may report the same missing mandatory field as both a warning and a batch error.
  if(message.includes('비어 있')&&issues.some(issue=>issue.severity==='error'&&issue.target===issueTarget(message)))continue;
  csvIssue('warning',message);
 }
 if(repeatedManagement)add('error','같은 관리번호를 쓰는 다른 상품이 있습니다. 함께 내보내려면 관리번호를 다르게 입력하세요.','management');
 if(photoCount!==undefined&&photoCount>BUYMA_PRODUCT_IMAGE_LIMIT)add('error','상품 사진 '+photoCount+'장이 선택되어 있습니다. 안내 이미지 1장을 포함하려면 '+BUYMA_PRODUCT_IMAGE_LIMIT+'장 이하로 줄이세요.','photos');
 if(photoCount===0)add('warning','선택한 상품 사진이 없어 공통 안내 이미지만 CSV에 들어갑니다.','photos');
 if(photoCount===-1)add('warning','등록 사진 수를 읽지 못했습니다. 사진 상태를 다시 확인하세요.','photos');

 const costs=new Map(entry.workspace.rows.map(row=>[savedSizeKey(row.size),row.amount]));
 const missingCost=available.filter(row=>(costs.get(savedSizeKey(row.name))??0)<=0);
 if(missingCost.length)add('warning','구매 원가가 비어 있거나 0원입니다. 재고 상태와 즉시 구매가를 확인하세요.','sizes',missingCost.map(row=>row.name));
 const estimates=result.offers.filter(row=>!row.unavailable&&!row.inquiry&&row.totalJpy!==null&&(costs.get(savedSizeKey(row.size))??0)>0);
 const unknownProfit=estimates.filter(row=>!row.profit);
 if(unknownProfit.length)add('warning','예상 이익을 계산할 수 없습니다. 환율·배송비·판매 설정을 확인하세요.','price',unknownProfit.map(row=>row.sourceLabel));
 const losses=estimates.filter(row=>row.profit&&row.profit.profitKrw<0);
 if(losses.length)add('warning','현재 출품가로 판매하면 예상 적자입니다.','price',losses.map(row=>row.sourceLabel));
 const belowMinimum=estimates.filter(row=>row.profit&&row.profit.profitKrw>=0&&!row.profit.minimumMet);
 if(belowMinimum.length)add('warning','설정한 최소 이익 '+(entry.workspace.saleSettings.minProfitKrw??0).toLocaleString('ko-KR')+'원에 미달합니다.','price',belowMinimum.map(row=>row.sourceLabel));
 return {entry,issues};
}

export function inspectBatchListings(
 entries:readonly BatchEntry[],brands:readonly BuymaBrand[],photoCounts:Readonly<Record<string,number|undefined>>={},
 results?:readonly Result[],
):BatchPreflightRow[]{
 const repeated=duplicates(entries.map(entry=>entry.draft.settings.managementNumber.trim()));
 return entries.map((entry,index)=>inspectEntry(entry,results?.[index]??batchEntryResult(entry,brands),photoCounts[entry.id],repeated.has(entry.draft.settings.managementNumber.trim())));
}
