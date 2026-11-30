import {BATCH_LIMIT,batchProductId,upsertBatch,validWorkspace,type BatchEntry,type BatchWorkspace} from './batch-listing';
import {newManagementNumber,type DraftCsvInput} from './buyma-csv';
import {premiumEligible,weight} from './calculations';
import {listingBasePrice,listingPricingDefaults,validYenPrice} from './listing-pricing';
import {analysisReferencePrice} from './reference-price';
import {registrationPrices,registrationSizeLabel} from './registration';
import {scopedSaleSettings,productSaleSettings} from './customs-settings';
import {jkShipping} from './sales';
import {kreamProductUrl} from './sheet-import';
import {sizeKey,sortSizeItems} from './size-rows';
import type {Price,Product} from './types';

export type ColorListingInput={url:string;name:string;color:string;colorNameJa?:string;colorId?:string;model:string;image:string;sizes:string[];prices:Price[];title?:string;description?:string;basePriceJpy?:number|null};
export type PreparedColorListing={workspace:BatchWorkspace;draft:DraftCsvInput;warnings:string[]};

const colorWords=[['black','블랙','검정','ブラック'],['white','화이트','흰색','ホワイト'],['brown','브라운','갈색','ブラウン'],['green','그린','초록','グリーン'],['grey','gray','그레이','회색','グレー'],['navy','네이비','남색','ネイビー'],['blue','블루','파랑','ブルー'],['red','레드','빨강','レッド'],['pink','핑크','ピンク'],['beige','베이지','ベージュ'],['yellow','옐로우','노랑','イエロー']];
function literalExpression(old:string){
 const escaped=old.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 // English color words must not replace a substring of a brand or model name.
 return /^[a-z0-9 ]+$/i.test(old)?`(?<![a-z0-9])${escaped}(?![a-z0-9])`:escaped;
}
function colorText(text:string,source:Product,sourceDraft:DraftCsvInput,input:ColorListingInput){
 const japanese=input.colorNameJa?.trim()||input.color.trim();
 const oldColors=new Set([source.color,sourceDraft.settings.colorName].filter(value=>value&&value!=='色指定なし'));
 for(const value of [...oldColors])for(const aliases of colorWords)if(aliases.some(alias=>alias.toLowerCase()===value.toLowerCase()))for(const alias of aliases)oldColors.add(alias);
 // One pass avoids replacing color words inside freshly inserted text (e.g. ライトグリーン).
 const replacements=[...(source.model&&source.model!==input.model?[{old:source.model,next:input.model||'品番未確認'}]:[]),...[...oldColors].sort((a,b)=>b.length-a.length).map(old=>({old,next:japanese}))];
 if(!replacements.length)return text;
 const expression=replacements.map(({old})=>`(${literalExpression(old)})`).join('|');
 return text.replace(new RegExp(expression,'gi'),(...matches)=>replacements[matches.slice(1,1+replacements.length).findIndex(value=>value!==undefined)].next);
}
function canonicalOrEmpty(value:string){try{return kreamProductUrl(value);}catch{return '';}}
export function existingKreamUrls(entries:BatchEntry[]){
 const urls=new Set<string>();
 for(const entry of entries)for(const value of [entry.workspace.kurl,entry.workspace.product.url,entry.workspace.candidate?.url||'']){const canonical=canonicalOrEmpty(value);if(canonical)urls.add(canonical);}
 return urls;
}

/** Creates an independent color workspace; caller saves only after the complete batch validates. */
export function prepareColorListing(source:BatchWorkspace,sourceDraft:DraftCsvInput,input:ColorListingInput,now=new Date().toISOString()):PreparedColorListing{
 const url=kreamProductUrl(input.url),warnings:string[]=[];
 if(!input.name.trim()||!input.color.trim())throw Error('새 색상의 상품명과 색상을 확인하세요.');
 if([source.kurl,source.product.url,source.candidate?.url||''].some(value=>canonicalOrEmpty(value)===url))throw Error('기준 상품과 같은 KREAM 상품입니다. 다른 색상을 선택하세요.');
 const sizes=sortSizeItems([...new Set([...input.sizes,...input.prices.map(row=>row.size)].map(value=>value.trim()).filter(Boolean))],value=>value);
 if(new Set(sizes.map(sizeKey)).size!==sizes.length)throw Error('새 색상의 사이즈명이 중복됩니다. 사이즈를 확인하세요.');
 const prices=new Map<string,Price>();
 for(const row of input.prices){
  const key=sizeKey(row.size);if(prices.has(key))throw Error('새 색상의 사이즈별 가격이 중복됩니다.');
  if(row.sourceUrl&&canonicalOrEmpty(row.sourceUrl)!==url)throw Error('다른 색상의 가격 정보가 포함되어 있습니다. 새 색상의 구매가를 확인하세요.');
  prices.set(key,row);
 }
 const rows:Price[]=sizes.map(size=>{
  const row=prices.get(sizeKey(size)),out=row?.availability==='out-of-stock';
  const amount=!out&&row&&row.source!=='unavailable'&&Number.isSafeInteger(row.amount)&&row.amount!>0?row.amount:null;
  return {size,amount,kind:'instant-buy',source:row?.source??'unavailable',sourceUrl:url,observedAt:row?.observedAt??null,note:out?'구매입찰 · 재고 없음':amount===null?'이 색상의 구매가·재고 미확인':row?.note||'',...(out?{availability:'out-of-stock' as const}:amount!==null?{availability:'available' as const}:{}),...(amount!==null&&row?.feeOverride!==undefined?{feeOverride:row.feeOverride}:{})};
 });
 const product:Product={platform:'kream',url,brand:source.product.brand,brands:structuredClone(source.product.brands),category:source.product.category,buymaCategoryId:source.product.buymaCategoryId,name:input.name.trim(),originalName:input.name.trim(),model:input.model.trim(),color:input.color.trim(),image:input.image.trim(),sizes,fetchedAt:now,provenance:{colorSource:url,cloneSource:source.product.url,cloneReferenceBuyma:source.product.platform==='buyma'||/buyma\.com\/item\//.test(source.product.url)?source.product.url:source.product.provenance.cloneReferenceBuyma||'',textBasis:'기준 상품 설명 참고 · 새 색상 설명 검토 필요'}};
 const workspace:BatchWorkspace={...structuredClone(source),product,candidate:null,url,kurl:url,rows,selected:rows[0]?.size||'',official:null,packing:{...structuredClone(source.packing),basis:'추정값',source:'기준 상품의 포장 설정 참고 · 새 색상 실제 중량·포장 재확인 필요',referenceSize:''},saleSettings:scopedSaleSettings(product,{...scopedSaleSettings(source.product,source.saleSettings),mode:'margin',saleJpy:null}),salePrices:{}};
 const weights=weight(workspace.packing),shipping=workspace.internationalShipping;
 const shippingKg=shipping.basis==='manual'?shipping.manualKg:shipping.basis==='actual'?weights?.actual:weights?.comparison;
 const computed=registrationPrices(rows,{costs:workspace.settings,premium:workspace.feeMode==='premium'||workspace.feeMode==='auto'&&premiumEligible(product),fast:workspace.fast,extra:workspace.extra,shippingKrw:jkShipping(shippingKg,shipping.surcharge)?.total??null,rate:workspace.fx?.krwPer100Jpy??null,settings:productSaleSettings(product,null,workspace.saleSettings),prices:{}});
 const pricingOptions={...(sourceDraft.pricingOptions||listingPricingDefaults()),overrides:{},manualExtras:{},discountOverrides:{}};
 const reference=analysisReferencePrice(computed),requested=input.basePriceJpy===undefined?reference?.priceJpy??null:input.basePriceJpy;
 if(requested!==null&&!validYenPrice(requested))throw Error('새 색상의 기본 판매가는 1엔 이상의 정수로 입력하세요.');
 const basePriceJpy=listingBasePrice(requested,pricingOptions);
 const draftSizes=computed.flatMap<DraftCsvInput['sizes'][number]>(row=>row.unavailable?[{size:registrationSizeLabel(row.size),sale:0,availability:'out-of-stock'}]:row.saleJpy!==null?[{size:registrationSizeLabel(row.size),sale:row.saleJpy,availability:'available'}]:[]);
 const unknown=!rows.length||rows.some(row=>row.availability!=='out-of-stock'&&(row.amount===null||computed.find(p=>p.size===row.size)?.saleJpy==null));
 if(unknown)warnings.push('이 색상의 구매가·재고 또는 계산 기준이 미확인입니다. 미확인 사이즈는 CSV에서 제외하고 초안으로 준비합니다.');
 if(!input.model.trim())warnings.push('이 색상의 품번이 미확인입니다. 기준 상품 품번은 복사하지 않았습니다.');
 if(!input.colorNameJa?.trim()||!input.colorId?.trim())warnings.push('이 색상의 일본어 색 명칭과 색 계통을 확인하세요.');
 if(input.title===undefined||input.description===undefined)warnings.push('기준 상품의 상품명·설명을 참고해 색상과 품번을 바꿨습니다. 새 색상의 소재·디테일과 남은 색상 표현을 검토하세요.');
 warnings.push('기준 상품의 포장 추정 설정을 재사용했습니다. 새 색상의 실제 중량·포장을 확인하세요.');
 const draft:DraftCsvInput={purchaseUrl:url,title:input.title!==undefined?input.title:colorText(sourceDraft.title,source.product,sourceDraft,input),description:input.description!==undefined?input.description:colorText(sourceDraft.description,source.product,sourceDraft,input),sizes:draftSizes,basePriceJpy,pricingOptions,imageUrls:[],settings:{...structuredClone(sourceDraft.settings),managementNumber:newManagementNumber(Date.parse(now)),colorName:input.colorNameJa?.trim()||input.color.trim(),colorId:input.colorId?.trim()||'',listingMode:unknown||basePriceJpy===null||!input.colorId?.trim()||!input.model.trim()||input.title===undefined||input.description===undefined?'draft':sourceDraft.settings.listingMode??'auto'}};
 return {workspace,draft,warnings};
}

export function appendColorListings(entries:BatchEntry[],prepared:PreparedColorListing[],now=new Date().toISOString()):BatchEntry[]{
 if(!prepared.length)throw Error('추가할 색상을 선택하세요.');
 if(entries.length+prepared.length>BATCH_LIMIT)throw Error(`일괄 출품에는 최대 ${BATCH_LIMIT}개까지 담을 수 있습니다. 선택한 색상 수만큼 목록 공간을 확보하세요.`);
 const urls=existingKreamUrls(entries),ids=new Set(entries.map(entry=>entry.id)),numbers=new Set(entries.map(entry=>entry.draft.settings.managementNumber.trim()));
 const additions=prepared.map(item=>{
  const copy=structuredClone(item),url=kreamProductUrl(copy.workspace.product.url);
  if(!validWorkspace(copy.workspace)||copy.workspace.product.listingVariantId||copy.workspace.kurl!==url||copy.workspace.product.url!==url)throw Error('새 색상의 독립 상품 정보를 확인하세요.');
  if(urls.has(url))throw Error('이미 일괄 출품에 담긴 KREAM 상품입니다: '+url);urls.add(url);
  const id=batchProductId(copy.workspace.product);if(ids.has(id))throw Error('새 색상의 상품 번호가 중복됩니다.');ids.add(id);
  let number=copy.draft.settings.managementNumber.trim(),tries=0;
  while(!number||numbers.has(number)){if(++tries>20)throw Error('고유 상품관리번호를 만들지 못했습니다. 다시 시도하세요.');number=newManagementNumber();}
  numbers.add(number);copy.draft.settings.managementNumber=number;
  return {...upsertBatch([],copy.workspace,copy.draft,now)[0],included:false};
 });
 return [...entries,...additions];
}
