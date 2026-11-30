import {buildDraftCsv,draftItemHeaders,draftSizeHeaders,draftUnitPrice,itemHeadersForImages,newManagementNumber,type DraftCsvInput,type DraftCsvResult} from './buyma-csv';
import type {BuymaBrand} from './buyma-catalog';
import {batchSourceId} from './product-identity';
import {productSaleSettings} from './customs-settings';
import {commonListingSupplier} from './supplier-cost';
import {isSupplierOffer} from '../supplier-offer-inbox';
import {linkedPurchaseUrl} from './purchase-source';
import type {Product,Price,Settings,Packing} from './types';
import type {ShippingSettings,SaleSettings} from './sales';
import type {ExchangeQuote} from './exchange';
import type {StorageAdapter} from './storage';
import {listingStorageKey,registrationStorageKey,registrationBasePriceKey,registrationPricingKey,readListingRecord,registrationSizeLabel,registrationOffers} from './registration';
import {weight,premiumEligible} from './calculations';
import {jkShipping} from './sales';
import {sizeKey} from './size-rows';
import {initialSplitComment,type SplitLinkGroup} from './split-comment-links';
import {lowestAnalysisPrice,isListingPricingOptions,listingPricingDefaults,listingBasePrice,validYenPrice,remapPricingOptions} from './listing-pricing';

export const BATCH_LIMIT=100;
export const BATCH_STORAGE_KEY='pf.batch-listing.v1';
export type BatchWorkspace={version:1;product:Product;candidate:Product|null;url:string;kurl:string;rows:Price[];selected:string;settings:Settings;packing:Packing;extra:number;fast:boolean;feeMode:'auto'|'regular'|'premium';official:{grams:number;size:string;source:string;checkedAt:string}|null;internationalShipping:ShippingSettings;saleSettings:SaleSettings;salePrices:Record<string,number|null>;fx:ExchangeQuote|null};
export type BatchSaveAction='stay'|'previous'|'next';
export type BatchQueue='listing'|'unpriced';
type SplitMember={groupId:string;managementId:string;sizes:string[]};
export type BatchEntry={id:string;draft:DraftCsvInput;workspace:BatchWorkspace;included:boolean;addedAt:string;updatedAt:string;queue?:BatchQueue;split?:{sourceId:string;groupId:string;label:string;members?:SplitMember[]}};
export type SplitBatchDraft={groupId:string;label:string;draft:DraftCsvInput};
export type BatchStore={version:1;entries:BatchEntry[]};
const record=(v:unknown):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const strings=(v:unknown,keys:string[])=>record(v)&&keys.every(k=>typeof v[k]==='string');
const numbers=(v:unknown,keys:string[])=>record(v)&&keys.every(k=>typeof v[k]==='number'&&Number.isFinite(v[k]));
function validSplitMembers(value:unknown){
 return value===undefined||(Array.isArray(value)&&value.every(member=>record(member)&&strings(member,['groupId','managementId'])&&Array.isArray(member.sizes)&&member.sizes.every((size:unknown)=>typeof size==='string')));
}
export function validProduct(v:unknown):v is Product{return strings(v,['platform','url','brand','name','originalName','model','color','image','fetchedAt'])&&record(v)&&(v.listingVariantId===undefined||(typeof v.listingVariantId==='string'&&!!v.listingVariantId.trim()))&&['의류','신발','가방','모자','액세서리','기타'].includes(v.category)&&Array.isArray(v.sizes)&&v.sizes.every((s:unknown)=>typeof s==='string')&&record(v.provenance);}
function validEntry(v:unknown):v is BatchEntry{
 if(!record(v)||!strings(v,['id','addedAt','updatedAt'])||!v.id||typeof v.included!=='boolean')return false;
 if(v.queue!==undefined&&v.queue!=='listing'&&v.queue!=='unpriced')return false;
 const d=v.draft,w=v.workspace;
 return strings(d,['title','description'])&&record(d)&&strings(d.settings,['managementNumber','brandId','brandName','categoryId','colorName','colorId','purchaseArea','purchaseCity','shippingArea','shippingCity'])&&Array.isArray(d.sizes)&&d.sizes.every((s:unknown)=>strings(s,['size'])&&numbers(s,['sale'])&&record(s)&&(s.referenceSizeId===undefined||typeof s.referenceSizeId==='string')&&(s.availability===undefined||s.availability==='available'||s.availability==='out-of-stock'))
  &&(d.splitCommentManual===undefined||typeof d.splitCommentManual==='boolean')
  &&(d.basePriceJpy===undefined||d.basePriceJpy===null||(typeof d.basePriceJpy==='number'&&Number.isFinite(d.basePriceJpy)))
  &&(d.settings.themeId===undefined||typeof d.settings.themeId==='string')
  &&(d.supplierPurchase===undefined||isSupplierOffer(d.supplierPurchase))
  &&(d.purchaseUrl===undefined||typeof d.purchaseUrl==='string')
  &&(d.excludedStockSizes===undefined||(Array.isArray(d.excludedStockSizes)&&d.excludedStockSizes.every((size:unknown)=>typeof size==='string')))
  &&(d.settings.listingMode===undefined||d.settings.listingMode==='draft'||d.settings.listingMode==='publish'||d.settings.listingMode==='auto')
  &&(d.pricingOptions===undefined||isListingPricingOptions(d.pricingOptions))&&(d.imageUrls===undefined||(Array.isArray(d.imageUrls)&&d.imageUrls.every((url:unknown)=>typeof url==='string')))&&validWorkspace(w)
  &&(v.split===undefined?!w.product.listingVariantId:strings(v.split,['sourceId','groupId','label'])&&validSplitMembers(v.split.members)&&!!v.split.sourceId&&!!v.split.groupId&&!!v.split.label.trim()&&w.product.listingVariantId===v.split.groupId&&v.split.sourceId===batchSourceId(w.product)&&v.id===batchProductId(w.product));
}
function validAppliedSupplier(row:Record<string,any>){
 if(row.supplierOffer===undefined&&row.kreamBaseline===undefined)return row.source!=='supplier';
 const offer=row.supplierOffer,base=row.kreamBaseline;
 return isSupplierOffer(offer)&&offer.inStock&&row.source==='supplier'&&row.amount===offer.priceKrw&&row.sourceUrl===offer.url&&row.feeOverride===offer.feeKrw&&row.availability==='available'&&record(base)&&base.supplierOffer===undefined&&base.kreamBaseline===undefined&&strings(base,['size','note','sourceUrl'])&&['unavailable','manual','public','image'].includes(base.source)&&(base.amount===null||numbers(base,['amount']));
}
export function validWorkspace(w:unknown):w is BatchWorkspace{
 return record(w)&&w.version===1&&validProduct(w.product)&&(w.candidate===null||validProduct(w.candidate))&&strings(w,['url','kurl','selected'])&&Array.isArray(w.rows)&&w.rows.every((r:unknown)=>record(r)&&strings(r,['size','source','sourceUrl','note'])&&(r.amount===null||numbers(r,['amount']))&&validAppliedSupplier(r))
  &&numbers(w.settings,['regular','premium','vat','cap','normalShipping','fastShipping'])&&typeof w.settings.capIncludesVat==='boolean'&&['round','floor','ceil'].includes(w.settings.rounding)
  &&numbers(w.packing,['product','package','box','cushion','tape','length','width','height','divisor'])&&strings(w.packing,['basis','source','referenceSize'])&&typeof w.packing.included==='boolean'
  &&numbers(w,['extra'])&&typeof w.fast==='boolean'&&['auto','regular','premium'].includes(w.feeMode)
  &&numbers(w.internationalShipping,['surcharge'])&&['max','actual','manual'].includes(w.internationalShipping.basis)&&(w.internationalShipping.manualKg===null||numbers(w.internationalShipping,['manualKg']))
  &&numbers(w.saleSettings,['feePercent','taxJpy','roundTo'])&&['price','margin'].includes(w.saleSettings.mode)&&record(w.salePrices)&&Object.values(w.salePrices).every(n=>n===null||(typeof n==='number'&&Number.isFinite(n)))
  &&(w.fx===null||(numbers(w.fx,['krwPer100Jpy'])&&strings(w.fx,['date','requestedDate','checkedAt','source','sourceUrl','note','method'])))
  &&(w.official===null||(numbers(w.official,['grams'])&&strings(w.official,['size','source','checkedAt'])));
}
export {draftUnitPrice as batchEntryPrice};
function entryUnitPrice(entry:BatchEntry){
 // Old snapshots can still have a price on a size marked out of stock in the workspace.
 return draftUnitPrice(entry.draft.basePriceJpy===undefined?{...entry.draft,sizes:batchStockSizes(entry)}:entry.draft);
}
export function batchQueue(entry:BatchEntry):BatchQueue{
 return entry.queue==='unpriced'||entryUnitPrice(entry)===null?'unpriced':'listing';
}
function normalizeBatchQueue(entry:BatchEntry,price=entryUnitPrice(entry)):BatchEntry{
 const queue=entry.queue==='unpriced'||price===null?'unpriced':'listing';
 const included=price!==null&&entry.included;
 return entry.queue===queue&&entry.included===included?entry:{...entry,queue,included};
}
function storedBatchEntry(entry:BatchEntry){
 const draft=batchStockDraft(entry);
 return normalizeBatchQueue({...entry,draft},draftUnitPrice(draft));
}
export function readBatch(storage:StorageAdapter):{entries:BatchEntry[];error:string}{
 const value=storage.read<unknown>(BATCH_STORAGE_KEY,null);
 if(value===null)return {entries:[],error:''};
 if(!record(value)||value.version!==1||!Array.isArray(value.entries)||value.entries.length>BATCH_LIMIT||!value.entries.every(validEntry)||new Set(value.entries.map(e=>e.id)).size!==value.entries.length)return {entries:[],error:'저장된 일괄 출품 목록을 읽지 못했습니다. 기존 저장 데이터를 보호하기 위해 변경을 중단했습니다.'};
 return {entries:withSplitMembers(value.entries.map(storedBatchEntry)),error:''};
}
export function saveBatch(storage:StorageAdapter,entries:BatchEntry[]){
 if(entries.length>BATCH_LIMIT||!entries.every(validEntry))throw new Error('일괄 출품 데이터 형식을 확인하세요.');
 const normalized=withSplitMembers(entries.map(storedBatchEntry));
 if(!storage.write(BATCH_STORAGE_KEY,{version:1,entries:normalized} satisfies BatchStore))throw new Error('일괄 출품 목록을 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.');
 return normalized;
}
export {batchSourceId} from './product-identity';
export function batchProductId(p:Product){return batchSourceId(p)+(p.listingVariantId?'|split:'+encodeURIComponent(p.listingVariantId):'');}
export function upsertBatch(entries:BatchEntry[],workspace:BatchWorkspace,draft:DraftCsvInput,now=new Date().toISOString()){
 const id=batchProductId(workspace.product),previous=entries.find(e=>e.id===id);
 if(!workspace.product.listingVariantId&&entries.some(e=>e.split?.sourceId===id))throw new Error('이 상품은 가격대별 묶음으로 담겨 있습니다. 각 묶음을 확인·수정하거나 가격대별 나누기에서 전체 묶음을 다시 담으세요.');
 if(workspace.product.listingVariantId&&!previous?.split)throw new Error('수정하던 가격대별 묶음이 목록에서 변경되거나 제외되었습니다. 일괄 출품 목록에서 다시 열어 주세요.');
 if(previous?.split){const allowed=new Set(previous.workspace.rows.map(r=>sizeKey(r.size)));if(workspace.rows.some(r=>!allowed.has(sizeKey(r.size)))||draft.sizes.some(r=>!allowed.has(sizeKey(r.size))))throw new Error('다른 묶음의 사이즈를 이 묶음에 추가할 수 없습니다. 원본 상품의 가격대별 나누기에서 사이즈를 이동하세요.');}
 if(!previous&&entries.length>=BATCH_LIMIT)throw new Error(`일괄 출품에는 최대 ${BATCH_LIMIT}개까지 담을 수 있습니다. 목록에서 상품을 뺀 뒤 다시 담으세요.`);
 const prior=previous&&normalizeBatchQueue(previous);
 const next=normalizeBatchQueue(structuredClone({id,workspace,draft:batchStockDraft({workspace,draft}),included:prior?.included??true,queue:prior?.queue,addedAt:previous?.addedAt??now,updatedAt:now,...(previous?.split?{split:previous.split}:{})}));
 return previous?withSplitMembers(entries.map(e=>e.id===id?next:e)):[...entries,next];
}
// Build a complete replacement in memory; callers persist it once, after every group validates.
export function upsertSplitBatch(entries:BatchEntry[],workspace:BatchWorkspace,groups:SplitBatchDraft[],now=new Date().toISOString()){
 if(workspace.product.listingVariantId)throw new Error('전체 상품의 등록 준비에서 가격대별 묶음을 조정하세요.');
 if(!groups.length||groups.length>BATCH_LIMIT)throw new Error('가격대별 묶음을 1개 이상, 100개 이하로 준비하세요.');
 const sourceId=batchSourceId(workspace.product),family=(e:BatchEntry)=>e.id===sourceId||e.split?.sourceId===sourceId,others=entries.filter(e=>!family(e));
 if(others.length+groups.length>BATCH_LIMIT)throw new Error(`일괄 출품에는 최대 ${BATCH_LIMIT}개까지 담을 수 있습니다. 분리할 묶음 수만큼 목록 공간을 확보하세요.`);
 const previousFamily=entries.filter(family);
 const familyQueue=previousFamily.length&&previousFamily.every(e=>batchQueue(e)==='unpriced')?'unpriced':'listing';
 const rowByKey=new Map<string,Price>();
 for(const row of workspace.rows){const key=sizeKey(registrationSizeLabel(row.size));if(rowByKey.has(key))throw new Error('원본 사이즈명이 중복되어 묶음을 나눌 수 없습니다. 사이즈명을 먼저 확인하세요.');rowByKey.set(key,row);}
 const usedSizes=new Set<string>(),groupIds=new Set<string>(),managementNumbers=new Set(others.map(e=>e.draft.settings.managementNumber.trim()));
 const replacements=groups.map(group=>{
  if(!group.groupId.trim()||!group.label.trim()||groupIds.has(group.groupId))throw new Error('묶음 이름과 고유 번호를 확인하세요.');groupIds.add(group.groupId);
  const draft=group.draft;
  if(!draft.sizes.length)throw new Error(`${group.label}: 사이즈가 없는 묶음은 담을 수 없습니다.`);
  if(!validYenPrice(draft.basePriceJpy)||listingBasePrice(draft.basePriceJpy,draft.pricingOptions)===null)throw new Error(`${group.label}: 유효한 기본 판매가를 입력하세요.`);
  const selectedRows=draft.sizes.map(size=>{
   const key=sizeKey(registrationSizeLabel(size.size)),row=rowByKey.get(key);
   if(!row)throw new Error(`${group.label}: 원본에 없는 사이즈입니다: ${size.size}`);
   if(usedSizes.has(key))throw new Error(`${size.size}: 같은 사이즈를 여러 묶음에 담을 수 없습니다.`);usedSizes.add(key);return row;
  });
  const childProduct={...workspace.product,listingVariantId:group.groupId,sizes:selectedRows.map(r=>r.size)},id=batchProductId(childProduct),previous=entries.find(e=>e.id===id&&e.split?.sourceId===sourceId);
  let managementNumber=previous?.draft.settings.managementNumber.trim();
  if(!managementNumber||managementNumbers.has(managementNumber)){let tries=0;do{managementNumber=newManagementNumber();if(++tries>20)throw new Error('고유 상품관리번호를 만들지 못했습니다. 다시 시도하세요.');}while(managementNumbers.has(managementNumber));}
  managementNumbers.add(managementNumber);
  const selected=new Set(selectedRows.map(r=>r.size)),childWorkspace:BatchWorkspace={...workspace,product:childProduct,rows:selectedRows,selected:selected.has(workspace.selected)?workspace.selected:selectedRows[0].size,salePrices:Object.fromEntries(Object.entries(workspace.salePrices).filter(([key])=>selected.has(key)))};
  const childDraft:DraftCsvInput={...draft,settings:{...draft.settings,managementNumber},...(draft.pricingOptions?{pricingOptions:remapPricingOptions(draft.pricingOptions,{},selectedRows.map(r=>r.size))}:{})};
  const prior=previous&&normalizeBatchQueue(previous),queue=prior?.queue??familyQueue;
  const entry=normalizeBatchQueue({id,workspace:childWorkspace,draft:batchStockDraft({workspace:childWorkspace,draft:childDraft}),split:{sourceId,groupId:group.groupId,label:group.label},included:prior?.included??(queue!=='unpriced'),queue,addedAt:previous?.addedAt??now,updatedAt:now});
  if(!validEntry(entry))throw new Error(`${group.label}: 묶음 저장 데이터 형식을 확인하세요.`);
  return structuredClone(entry);
 });
 const first=entries.findIndex(family),insertAt=first<0?others.length:entries.slice(0,first).filter(e=>!family(e)).length;
 return [...others.slice(0,insertAt),...withSplitMembers(replacements),...others.slice(insertAt)];
}
// Batch preparation is deliberately stricter than an individual incomplete BUYMA draft.
function batchStockSizes(entry:Pick<BatchEntry,'workspace'|'draft'>){
 const unavailable=entry.workspace.rows.filter(r=>r.availability==='out-of-stock'),keys=new Set(unavailable.map(r=>sizeKey(r.size)));
 const sizes=entry.draft.sizes.map(r=>keys.has(sizeKey(r.size))?{...r,availability:'out-of-stock' as const}:r);
 // Restore stock status 0 for legacy omissions, while respecting the seller's explicit exclusions.
 const excluded=new Set(entry.draft.excludedStockSizes?.map(registrationSizeLabel));
 for(const row of unavailable){
  const size=registrationSizeLabel(row.size);
  if(!excluded.has(size)&&!sizes.some(r=>sizeKey(r.size)===sizeKey(row.size)))sizes.push({size,sale:0,availability:'out-of-stock'});
 }
 return sizes;
}
// Keep children of a split together even after a sibling is removed from the export queue.
// A newly regrouped family starts with fresh entries, so obsolete groups cannot reappear.
function withSplitMembers(entries:BatchEntry[]):BatchEntry[]{
 const families=new Map<string,Map<string,SplitMember>>();
 for(const {split} of entries){
  if(!split)continue;
  const members=families.get(split.sourceId)??new Map<string,SplitMember>();
  for(const member of split.members??[])members.set(member.groupId,member);
  families.set(split.sourceId,members);
 }
 if(!families.size)return entries;
 for(const entry of entries){
  if(!entry.split)continue;
  const sizes=batchStockSizes(entry).filter(row=>row.availability!=='out-of-stock').map(row=>registrationSizeLabel(row.size)).filter(Boolean);
  families.get(entry.split.sourceId)!.set(entry.split.groupId,{groupId:entry.split.groupId,managementId:entry.draft.settings.managementNumber.trim(),sizes});
 }
 return entries.map(entry=>entry.split?{...entry,split:{...entry.split,members:Array.from(families.get(entry.split.sourceId)!.values())}}:entry);
}
export function batchSplitSiblings(entry:BatchEntry,familyEntries?:readonly BatchEntry[]):SplitLinkGroup[]{
 if(!entry.split)return [];
 const split=entry.split;
 const members=familyEntries?.length
  ?withSplitMembers([...familyEntries.filter(item=>item.id!==entry.id&&item.split?.sourceId===split.sourceId),entry]).at(-1)!.split!.members
  :split.members;
 return (members??[]).filter(member=>member.groupId!==split.groupId&&member.sizes.length>0)
  .map(member=>({familyId:split.sourceId,managementId:member.managementId,sizes:member.sizes}));
}
export function batchRegistrationCosts(workspace:BatchWorkspace){
 const weights=weight(workspace.packing),shipping=workspace.internationalShipping;
 const shippingKg=shipping.basis==='manual'?shipping.manualKg:shipping.basis==='actual'?weights?.actual:weights?.comparison;
 return {costs:workspace.settings,premium:workspace.feeMode==='premium'||workspace.feeMode==='auto'&&premiumEligible(workspace.product),fast:workspace.fast,extra:workspace.extra,shippingKrw:jkShipping(shippingKg,shipping.surcharge)?.total??null,rate:workspace.fx?.krwPer100Jpy??null,settings:productSaleSettings(workspace.product,workspace.candidate,workspace.saleSettings),prices:workspace.salePrices};
}
function batchOffers(entry:Pick<BatchEntry,'workspace'|'draft'>,sizes:DraftCsvInput['sizes']){
 const workspace=entry.workspace,costs=batchRegistrationCosts(workspace);
 const bySize=new Map(sizes.map(row=>[sizeKey(registrationSizeLabel(row.size)),row]));
 const sourceRows=workspace.rows.filter(row=>bySize.has(sizeKey(registrationSizeLabel(row.size)))).map(row=>bySize.get(sizeKey(registrationSizeLabel(row.size)))!.availability==='out-of-stock'?{...row,availability:'out-of-stock' as const}:row);
 const prices=Object.fromEntries(sourceRows.map(row=>[row.size,bySize.get(sizeKey(registrationSizeLabel(row.size)))!.sale]));
 return registrationOffers(sourceRows,{...costs,settings:{...costs.settings,mode:'price'},prices},entry.draft.basePriceJpy??null,entry.draft.pricingOptions);
}
function pricedBatchDraft(entry:Pick<BatchEntry,'workspace'|'draft'>){
 const workspace=entry.workspace,sizes=batchStockSizes(entry),offers=batchOffers(entry,sizes);
 const eligibility=new Map(offers.map(row=>[sizeKey(registrationSizeLabel(row.size)),row.discountEligible]));
 const draft={...entry.draft,supplierPurchase:commonListingSupplier(workspace.rows,sizes),purchaseUrl:linkedPurchaseUrl(workspace)||entry.draft.purchaseUrl,sizes:sizes.map(row=>({...row,discountEligible:row.availability!=='out-of-stock'&&eligibility.get(sizeKey(registrationSizeLabel(row.size)))===true}))};
 return {draft,offers};
}
export function batchStockDraft(entry:Pick<BatchEntry,'workspace'|'draft'>):DraftCsvInput{
 return pricedBatchDraft(entry).draft;
}
export function batchEntryResult(entry:BatchEntry,brands:readonly BuymaBrand[]){
 const {draft,offers}=pricedBatchDraft(entry);
 const description=draft.splitCommentManual?draft.description:initialSplitComment(draft.description,batchSplitSiblings(entry));
 const result=buildDraftCsv({...draft,description},brands),errors=[...result.errors];
 const active=offers.filter(row=>!row.unavailable&&!row.inquiry);
 const profits=active.flatMap(row=>row.profit?[Math.round(row.profit.profitKrw)]:[]);
 const profitRange=profits.length?{min:Math.min(...profits),max:Math.max(...profits),count:profits.length}:null;
 if(!entry.draft.title.trim())errors.push('일본어 상품명을 입력하세요.');
 if(!entry.draft.description.trim())errors.push('일본어 상품 설명을 입력하세요.');
 if(!entry.draft.settings.brandId.trim())errors.push('대표 브랜드를 선택하세요.');
 if(entry.draft.basePriceJpy===undefined)result.warnings.push('이전에 담은 상품입니다. 확인·수정에서 기본가와 사이즈 추가요금을 확인한 뒤 일괄 출품 내용을 업데이트하세요.');
 else if(entry.draft.pricingOptions===undefined)result.warnings.push('이전 가격 설정으로 담은 상품입니다. 100엔 반올림·추가금 면제·문의 표시를 적용하려면 확인·수정 후 일괄 출품 내용을 업데이트하세요.');
 return {...result,errors,profitRange,offers};
}
export function buildBatchCsv(entries:BatchEntry[],brands:readonly BuymaBrand[]):DraftCsvResult{
 const selected=withSplitMembers(entries).filter(e=>e.included),errors:string[]=[],warnings:string[]=[];
 if(!selected.length)errors.push('내려받을 상품을 하나 이상 선택하세요.');
 if(entries.length>BATCH_LIMIT)errors.push(`일괄 출품은 최대 ${BATCH_LIMIT}개까지 지원합니다.`);
 const seen=new Set<string>(),results=selected.map((entry)=>{
  const r=batchEntryResult(entry,brands),id=entry.draft.settings.managementNumber.trim(),label=`${entries.findIndex(item=>item.id===entry.id)+1}번 · ${entry.draft.title||entry.workspace.product.name||id||'상품명 미입력'}`;
  if(seen.has(id))errors.push(`${label}: 상품관리번호가 중복됩니다. 확인·수정에서 고유 번호로 변경하세요.`);seen.add(id);
  errors.push(...r.errors.map(e=>`${label}: ${e}`));warnings.push(...r.warnings.map(e=>`${label}: ${e}`));return r;
 });
 const headers=itemHeadersForImages(Math.max(1,...results.map(r=>r.items.headers.length-draftItemHeaders.length+1)));
 return {items:{headers,rows:results.flatMap(r=>r.items.rows.map(row=>[...row,...Array(headers.length-row.length).fill('')]))},colorsizes:{headers:draftSizeHeaders,rows:results.flatMap(r=>r.colorsizes.rows)},minPrice:null,errors,warnings};
}
// Restore the frozen listing into the existing editor without losing its other saved research fields.
export function restoreBatchEditor(storage:StorageAdapter,entry:BatchEntry){
 entry={...entry,draft:batchStockDraft(entry)};
 const p=entry.workspace.product,key=listingStorageKey(p),csvKey='pf.csv.v1:'+key;
 const refs=Object.fromEntries(entry.draft.sizes.filter(s=>s.referenceSizeId!==undefined).map(s=>[entry.draft.settings.categoryId+'|'+s.size,s.referenceSizeId]));
 const included=new Set(entry.draft.sizes.map(s=>s.size));
 const writes:[string,unknown][]=[
  [key,{...readListingRecord(storage,key),title:entry.draft.title,body:entry.draft.description,...(entry.split?{splitCommentManual:entry.draft.splitCommentManual===true}:{})}],
  [csvKey,entry.draft.settings],[csvKey+':sizes',refs],
  [registrationBasePriceKey(p),entry.draft.basePriceJpy===undefined?lowestAnalysisPrice(entry.draft.sizes.filter(s=>s.availability!=='out-of-stock').map(s=>s.sale)):entry.draft.basePriceJpy],
  [registrationPricingKey(p),entry.draft.pricingOptions??listingPricingDefaults()],
  [registrationStorageKey(p),entry.workspace.rows.filter(r=>!included.has(registrationSizeLabel(r.size))).map(r=>r.size)]
 ];
 const before=writes.map(([k])=>[k,storage.read<unknown>(k,null)] as const);
 for(const [k,value] of writes)if(!storage.write(k,value)){for(const [oldKey,old] of before)storage.write(oldKey,old);throw new Error('수정 화면을 복원하지 못했습니다. 브라우저 저장 공간을 확인하세요.');}
 return structuredClone(entry.workspace);
}
