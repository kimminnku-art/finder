import {cleanSizeLabel,sortSizeItems} from './size-rows';

export const BUYMA_EXTRA_FEE_GUIDE='https://qa.buyma.com/shopper/sell/26913.html';
export type SizeChargeRule='auto'|'charge'|'waive'|'inquiry'|'manual';
export type DiscountConsultationRule='auto'|'show'|'hide';
export type ListingPricingOptions={roundTo:1|100;waiveSmallExtra:boolean;autoInquiry:boolean;overrides:Record<string,SizeChargeRule>;manualExtras?:Record<string,number>;discountOverrides?:Record<string,DiscountConsultationRule>};
export const listingPricingDefaults=():ListingPricingOptions=>({roundTo:100,waiveSmallExtra:true,autoInquiry:true,overrides:{}});
export const validManualExtra=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
export function isListingPricingOptions(value:unknown):value is ListingPricingOptions{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const v=value as ListingPricingOptions;
 return [1,100].includes(v.roundTo)&&typeof v.waiveSmallExtra==='boolean'&&typeof v.autoInquiry==='boolean'&&!!v.overrides&&typeof v.overrides==='object'&&!Array.isArray(v.overrides)&&Object.values(v.overrides).every(rule=>['auto','charge','waive','inquiry','manual'].includes(rule))
  &&(v.manualExtras===undefined||(!!v.manualExtras&&typeof v.manualExtras==='object'&&!Array.isArray(v.manualExtras)&&Object.values(v.manualExtras).every(validManualExtra)))
  &&(v.discountOverrides===undefined||(!!v.discountOverrides&&typeof v.discountOverrides==='object'&&!Array.isArray(v.discountOverrides)&&Object.values(v.discountOverrides).every(rule=>['auto','show','hide'].includes(rule))));
}
export const discountConsultationLabel=(label:string,eligible:boolean)=>label.replace(/(?:\s+割引相談可)+$/,'').trim()+(eligible?' 割引相談可':'');
export const offerSizeKey=(size:string)=>cleanSizeLabel(discountConsultationLabel(size,false)).replace(/\s+お問い合わせ$/,'').trim();
export const discountConsultationRule=(options:ListingPricingOptions|undefined,size:string):DiscountConsultationRule=>options?.discountOverrides?.[offerSizeKey(size)]??'auto';
export function discountConsultationEligible(size:string,automatic:boolean,unavailable:boolean,options?:ListingPricingOptions){
 const rule=discountConsultationRule(options,size);return !unavailable&&(rule==='show'||rule==='auto'&&automatic);
}

export const validYenPrice=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0;
export function listingBasePrice(value:unknown,options?:ListingPricingOptions):number|null{
 if(!validYenPrice(value))return null;
 const price=options?.roundTo===100?Math.round(value/100)*100:value;
 return validYenPrice(price)?price:null;
}

// Always derive from the analysis price and clean source name, never a previous offer.
export function listingSizeOffer(size:string,analysisPrice:unknown,basePrice:unknown){
 const label=cleanSizeLabel(size);
 if(!validYenPrice(basePrice)||!validYenPrice(analysisPrice))return {label,extraJpy:null,totalJpy:null};
 const extraJpy=Math.max(analysisPrice-basePrice,0);
 return {label:extraJpy?`${label} +${extraJpy}円`:label,extraJpy,totalJpy:Math.max(basePrice,analysisPrice)};
}

export function lowestAnalysisPrice(prices:unknown[]):number|null{
 return prices.length&&prices.every(validYenPrice)?Math.min(...prices as number[]):null;
}

// Inquiry changes the label only. Its actual extra cost remains in counts and estimates.
export function listingOffers(sizes:{size:string;sale:unknown}[],basePrice:unknown,options?:ListingPricingOptions){
 const base=listingBasePrice(basePrice,options);
 const offers=sizes.map(row=>{
  const sourceLabel=offerSizeKey(row.size),analysis=listingBasePrice(row.sale),rule=options?.overrides?.[sourceLabel]??'auto';
  const raw=listingSizeOffer(sourceLabel,analysis,base);
  // Round the original difference once: pre-rounding to 100 would turn 13,499 into 14,000.
  // Extra payments use 1,000-yen steps independently of optional base-price rounding.
  // Snapshots without pricing options retain their legacy output until updated.
  const manual=options?.manualExtras?.[sourceLabel];
  const roundedExtra=rule==='manual'?(validManualExtra(manual)?manual:null):raw.extraJpy===null?null:options?Math.round(raw.extraJpy/1000)*1000:raw.extraJpy;
  const waived=roundedExtra!==null&&roundedExtra>0&&(rule==='waive'||(rule==='auto'&&options?.waiveSmallExtra&&roundedExtra<=2000));
  const extraJpy=waived?0:roundedExtra,total=base!==null&&extraJpy!==null?base+extraJpy:null,totalJpy=validYenPrice(total)?total:null;
  return {sourceLabel,label:extraJpy?`${sourceLabel} +${extraJpy}円`:sourceLabel,extraJpy,totalJpy,analysisJpy:analysis,originalExtraJpy:roundedExtra,waived,inquiry:rule==='inquiry'&&(extraJpy??0)>0,rule};
 });
 const ready=base!==null&&offers.length>0&&offers.every(row=>row.totalJpy!==null);
 const maxNumericCount=Math.max(0,Math.floor((offers.length-1)/2));
 if(ready&&options?.autoInquiry){
  const count=offers.filter(row=>(row.extraJpy??0)>0&&!row.inquiry).length;
  // Stable size order breaks equal-price ties identically in the editor and CSV.
  const candidates=sortSizeItems(offers.filter(row=>row.rule==='auto'&&(row.extraJpy??0)>0&&!row.inquiry),row=>row.sourceLabel).sort((a,b)=>b.extraJpy!-a.extraJpy!);
  for(const row of candidates.slice(0,Math.max(0,count-maxNumericCount)))row.inquiry=true;
 }
 for(const row of offers)if(row.inquiry)row.label=row.sourceLabel+' お問い合わせ';
 const actualExtraCount=offers.filter(row=>(row.extraJpy??0)>0).length,inquiryCount=offers.filter(row=>row.inquiry).length,numericExtraCount=actualExtraCount-inquiryCount;
 return {basePriceJpy:base,offers,ready,total:offers.length,maxNumericCount,actualExtraCount,inquiryCount,numericExtraCount,halfOrMore:ready&&actualExtraCount*2>=offers.length,numericHalfOrMore:ready&&numericExtraCount*2>=offers.length};
}

export function listingShippingGroups(offers:{sourceLabel:string;extraJpy:number|null;inquiry:boolean}[]){
 const groups=new Map<number,string[]>();
 for(const row of offers)if(row.extraJpy!==null&&row.extraJpy>0&&!row.inquiry){
  const labels=groups.get(row.extraJpy)??[];labels.push(row.sourceLabel);groups.set(row.extraJpy,labels);
 }
 return [...groups].sort(([a],[b])=>a-b).map(([extraJpy,sizes])=>({extraJpy,sizes}));
}

export function remapPricingOptions(options:ListingPricingOptions,renames:Record<string,string>,validSizes:string[]){
 const valid=new Set(validSizes.map(offerSizeKey)),renamed=new Map(Object.entries(renames).map(([old,next])=>[offerSizeKey(old),offerSizeKey(next)]));
 const remap=<T>(values:Record<string,T>)=>Object.fromEntries(Object.entries(values).map(([size,value])=>[renamed.get(size)??size,value] as [string,T]).filter(([size])=>valid.has(size)));
 return {...options,overrides:remap(options.overrides),...(options.manualExtras===undefined?{}:{manualExtras:remap(options.manualExtras)}),...(options.discountOverrides===undefined?{}:{discountOverrides:remap(options.discountOverrides)})};
}
