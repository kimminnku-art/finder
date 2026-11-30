import {rowCost} from './supplier-cost';
import {productStorageModel} from './product-identity';
import {saleForCost,type SaleSettings} from './sales';
import type {Price,Product,Settings} from './types';
import type {StorageAdapter} from './storage';
import {FIXED_PURCHASE_NOTICE} from './buyma-description';
import {listingOffers,listingBasePrice,validYenPrice,listingPricingDefaults,isListingPricingOptions,offerSizeKey,discountConsultationLabel,discountConsultationEligible,type ListingPricingOptions} from './listing-pricing';

type RegistrationProduct=Pick<Product,'url'|'model'|'listingVariantId'>&Partial<Pick<Product,'provenance'>>;
const registrationIdentity=(p:RegistrationProduct)=>encodeURIComponent(p.url+'|'+productStorageModel(p))+(p.listingVariantId?'|split:'+encodeURIComponent(p.listingVariantId):'');
export const listingStorageKey=(p:RegistrationProduct)=>'pf.listing.v1:'+registrationIdentity(p);
export const registrationStorageKey=(p:RegistrationProduct)=>'pf.registration.v1:'+registrationIdentity(p);
export const registrationBasePriceKey=(p:RegistrationProduct)=>'pf.registration-price.v1:'+registrationIdentity(p);
export const registrationPricingKey=(p:RegistrationProduct)=>'pf.registration-rules.v1:'+registrationIdentity(p);
export function readRegistrationPricing(storage:StorageAdapter,p:RegistrationProduct){
 const value=storage.read<unknown>(registrationPricingKey(p),null);
 return isListingPricingOptions(value)?value:listingPricingDefaults();
}
export function readRegistrationBasePrice(storage:StorageAdapter,p:RegistrationProduct){
 const value=storage.read<unknown>(registrationBasePriceKey(p),null);
 return typeof value==='number'&&Number.isFinite(value)?value:null;
}
export function readListingRecord(storage:StorageAdapter,key:string):Record<string,unknown>{const value=storage.read<unknown>(key,{});return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};}
export function listingText(record:Record<string,unknown>){return {title:typeof record.title==='string'?record.title:'',body:typeof record.body==='string'?record.body:'',bodyBasis:typeof record.bodyBasis==='string'?record.bodyBasis:'',...(record.splitCommentManual===true?{splitCommentManual:true}:{})};}
export function patchListingText(storage:StorageAdapter,key:string,change:Partial<{title:string;body:string;splitCommentManual:boolean}>){
 const current=readListingRecord(storage,key),next:Record<string,unknown>={...current,...change};
 if(typeof change.body==='string'&&change.body!==current.body)next.bodyBasis=typeof current.bodyBasis==='string'&&current.bodyBasis?current.bodyBasis.replace(/ · 등록 준비에서 편집$/,'')+' · 등록 준비에서 편집':'등록 준비에서 직접 작성';
 return storage.write(key,next);
}
export type RegistrationCosts={costs:Settings;premium:boolean;fast:boolean;extra:number;shippingKrw:number|null;rate:number|null;settings:SaleSettings;prices:Record<string,number|null>};
export const validRegistrationPrice=validYenPrice;
export function registrationPrices(rows:Price[],p:RegistrationCosts){return rows.map(row=>{
 if(row.availability==='out-of-stock')return {size:row.size,label:registrationSizeLabel(row.size),sale:null,saleJpy:null,unavailable:true};
 const manual=p.prices[row.size]??null;
 const sale=saleForCost(rowCost(row,p.costs,p.premium,p.fast,p.extra)?.total,p.shippingKrw,p.rate,{...p.settings,saleJpy:validRegistrationPrice(manual)?manual:null});
 const value=p.settings.mode==='price'?manual:sale?.sale;
 return {size:row.size,label:registrationSizeLabel(row.size),unavailable:false,sale,saleJpy:validRegistrationPrice(value)?value:null};
});}
// Switching from automatic margins must retain the other sizes' currently shown prices.
export function editRegistrationPrices(rows:Price[],p:RegistrationCosts,changes:Record<string,number|null>){
 const prices={...p.prices};
 if(p.settings.mode==='margin')for(const row of registrationPrices(rows,p))prices[row.size]=row.saleJpy;
 for(const row of rows)if(Object.hasOwn(changes,row.size))prices[row.size]=changes[row.size];
 return {settings:{...p.settings,mode:'price' as const},prices};
}
export const registrationSizeLabel=offerSizeKey;
export function registrationOffers(rows:Price[],p:RegistrationCosts,basePrice:number|null,options?:ListingPricingOptions,excluded:string[]=[]){
 const prices=registrationPrices(rows,p),selected=prices.filter(row=>!row.unavailable&&!excluded.includes(row.size));
 const result=listingOffers(selected.map(row=>({size:row.label,sale:row.saleJpy})),basePrice,options),bySize=new Map(selected.map((row,i)=>[row.size,result.offers[i]]));
 return prices.map((row,i)=>{
  const offer=bySize.get(row.size)??listingOffers([{size:row.label,sale:row.saleJpy}],basePrice,options?{...options,autoInquiry:false}:undefined).offers[0];
  const profit=offer.totalJpy===null?null:saleForCost(rowCost(rows[i],p.costs,p.premium,p.fast,p.extra)?.total,p.shippingKrw,p.rate,{...p.settings,mode:'price',saleJpy:offer.totalJpy},result.basePriceJpy??undefined);
  const discountEligible=discountConsultationEligible(row.size,profit!==null&&Number.isFinite(profit.marginPercent)&&profit.marginPercent>30+1e-9,row.unavailable,options);
  return {...row,...offer,label:discountConsultationLabel(offer.label,discountEligible),discountEligible,...(row.unavailable?{label:row.label,extraJpy:null,totalJpy:null,inquiry:false}:{}),profit:row.unavailable?null:profit};
 });
}
export function registrationOfferText(rows:ReturnType<typeof registrationOffers>,excluded:string[],basePrice:number|null,options?:ListingPricingOptions){
 const selected=rows.filter(row=>!row.unavailable&&!excluded.includes(row.size));
 const base=listingBasePrice(basePrice,options);
 if(base===null||!selected.length||selected.some(row=>row.totalJpy===null))return '';
 return [`商品価格：${base.toLocaleString('ja-JP')}円`,...selected.map(row=>row.inquiry?`${row.label}（価格はご購入前にお問い合わせください）`:`${row.label}（合計 ${row.totalJpy!.toLocaleString('ja-JP')}円）`)].join('\n');
}
export function registrationPriceText(rows:ReturnType<typeof registrationPrices>,excluded:string[]){
 return rows.filter(row=>!row.unavailable&&row.saleJpy!==null&&!excluded.includes(row.size)).map(row=>`${row.label}：${row.saleJpy!.toLocaleString('ja-JP')}円`).join('\n');
}
export type RegistrationCopy='title'|'body'|'notice'|'prices'|'all';
export function registrationCopyText(kind:RegistrationCopy,title:string,body:string,prices:string){
 const notice=FIXED_PURCHASE_NOTICE;
 if(kind==='title')return title.trim();if(kind==='body')return body.trim();if(kind==='notice')return notice.trim();if(kind==='prices')return prices;
 return [['商品名',title.trim()],['商品コメント',body.trim()],['色・サイズ補足情報',notice.trim()],['サイズ・販売価格',prices]].filter(([,value])=>value).map(([label,value])=>`【${label}】\n${value}`).join('\n\n');
}
