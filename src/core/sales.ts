import {estimateJapanTaxes,GENERAL_TARIFF_FROM_SALE_JPY,type CustomsProfile} from './japan-customs';

export const JK_PRICES=[8950,11350,14900,16950,19850,22200,25100,26850,29750,31850,35750,37300,40400,42200,44950,46700,49250,51000,53850,55750,62900,64760,67630,69500,72370,74250,77140,79030,81920,83820,87730,89640,92550,94470,97400,99330,102260,104200,107150,109100,113550,115510,118480,120450,123420,125400,128390,130380,133370,135370,138380,140390,143400,145420,148450,150480,153510,155550,158600,160650] as const;
export const JK_RATES=JK_PRICES.map((krw,i)=>({kg:(i+1)/2,krw}));

export type ShippingSettings={basis:'max'|'actual'|'manual';manualKg:number|null;surcharge:number};
export type SaleSettings={
 mode:'price'|'margin';saleJpy:number|null;marginPercent:number|null;minProfitKrw?:number;
 feePercent:number;taxJpy:number;roundTo:1|10|100;
 customsProfile?:CustomsProfile;customsRatePercent?:number|null;customsMode?:'auto'|'legacy';customsProductKey?:string;
};
export const shippingDefaults:ShippingSettings={basis:'max',manualKg:null,surcharge:0};
export const saleDefaults:SaleSettings={mode:'price',saleJpy:null,marginPercent:20,minProfitKrw:15000,feePercent:7.7,taxJpy:0,roundTo:1};
export const SHEET_URL=''; // Optional private calculation reference; keep out of public source.
const valid=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
export const BUYMA_FIXED_FEE_NOTICE='https://buyersinfo.buyma.com/?p=95495';
export function buymaFixedFee(price:number|null|undefined){return valid(price)&&price>0?(price<10000?55:price<20000?110:price<100000?165:220):null;}
export function usesEstimatedCustoms(settings:SaleSettings){
 return !!settings.customsProfile && settings.customsMode!=='legacy' &&
  (settings.customsMode==='auto'||settings.taxJpy===0);
}

export function importTaxForPricing(fullTaxJpy:number){
 return Math.round(fullTaxJpy/3);
}

// Tax and the BUYMA fixed fee can jump at adjacent prices. Within a tariff
// regime both are nondecreasing. Today's charges therefore give a lower bound
// on every later price satisfying BOTH the margin and profit constraints.
function requiredSale(cost:number,settings:SaleSettings,margin:number,profit:number,fixedFeeBasisJpy?:number){
 const {roundTo:step,customsProfile:profile}=settings;
 const estimate=usesEstimatedCustoms(settings)&&profile;
 const retained=1-settings.feePercent/100;
 const fixed=buymaFixedFee(fixedFeeBasisJpy);
 // https://qa.buyma.com/shopper/sell/4102.html — maximum publishable listing price.
 // A supplied fixed fee basis only affects fee selection, never the taxable value.
 const regimes=estimate?[[1,GENERAL_TARIFF_FROM_SALE_JPY-1],[GENERAL_TARIFF_FROM_SALE_JPY,9000000]]:[[1,Number.MAX_SAFE_INTEGER]];
 const roundUp=(price:number)=>Math.ceil(price/step-1e-9)*step;
 for(const [start,end] of regimes){
  let candidate=Math.max(step,roundUp(start));
  while(Number.isSafeInteger(candidate)&&candidate<=end){
   const taxes=estimate?estimateJapanTaxes(candidate,estimate,settings.customsRatePercent).totalJpy:settings.taxJpy;
   const expenses=cost+importTaxForPricing(taxes)+(fixed??buymaFixedFee(candidate)!);
   const gain=candidate*retained-expenses;
   if(gain+1e-7>=profit&&gain+1e-7>=candidate*margin)return candidate;
   candidate=Math.max(candidate+step,roundUp((expenses+profit)/retained),roundUp(expenses/(retained-margin)));
  }
 }
 return null;
}
export function jkShipping(kg:number|null|undefined,surcharge=0){
 if(!valid(kg)||kg<=0||!valid(surcharge))return null;
 const row=JK_RATES.find(r=>r.kg+1e-9>=kg);if(!row)return null;
 return {weight:kg,billableKg:row.kg,base:row.krw,surcharge,total:row.krw+surcharge};
}
export function krwToJpy(krw:number|null|undefined,krwPer100Jpy:number|null|undefined){return valid(krw)&&valid(krwPer100Jpy)&&krwPer100Jpy>0?krw*100/krwPer100Jpy:null;}
export function salesResult(costJpy:number|null,settings:SaleSettings,minProfitJpy=0,fixedFeeBasisJpy?:number){
 const {feePercent,taxJpy,mode}=settings;
 if(!valid(costJpy)||!valid(taxJpy)||!valid(feePercent)||feePercent>=100||!valid(minProfitJpy)||![1,10,100].includes(settings.roundTo))return null;
 const estimate=usesEstimatedCustoms(settings)&&settings.customsProfile;
 if(estimate&&settings.customsRatePercent!=null&&(!valid(settings.customsRatePercent)||settings.customsRatePercent>100))return null;
 if(fixedFeeBasisJpy!==undefined&&buymaFixedFee(fixedFeeBasisJpy)===null)return null;
 const priceFor=(margin:number,minimum:number)=>requiredSale(costJpy,settings,margin,minimum,fixedFeeBasisJpy);
 const breakEvenSale=priceFor(0,0),minimumSale=minProfitJpy===0?breakEvenSale:priceFor(0,minProfitJpy);
 let sale=settings.saleJpy,minimumApplied=false;
 if(mode==='margin'){
  if(!valid(settings.marginPercent)||settings.marginPercent+feePercent>=100||costJpy+(estimate?0:importTaxForPricing(taxJpy))<=0)return null;
  const margin=settings.marginPercent/100;
  const marginSale=margin===0?breakEvenSale:priceFor(margin,0);
  sale=margin===0?minimumSale:minProfitJpy===0?marginSale:priceFor(margin,minProfitJpy);
  if(sale===null||marginSale===null)return null;
  minimumApplied=sale>marginSale;
 }
 if(!valid(sale)||sale<=0)return null;
 const taxes=estimate?estimateJapanTaxes(sale,estimate,settings.customsRatePercent):null;
 const importTaxJpy=taxes?.totalJpy??taxJpy;
 const appliedImportTaxJpy=importTaxForPricing(importTaxJpy),totalCost=costJpy+appliedImportTaxJpy;
 const percentageFee=sale*(feePercent/100),fixedFee=buymaFixedFee(fixedFeeBasisJpy??sale)!,fee=percentageFee+fixedFee,profit=sale-totalCost-fee;
 return {sale,dutyJpy:taxes?.dutyJpy??null,consumptionJpy:taxes?.consumptionJpy??null,customsRatePercent:taxes?.ratePercent??null,importTaxJpy,appliedImportTaxJpy,
  percentageFee,fixedFee,fee,net:sale-fee,totalCost,totalExpenses:totalCost+fee,profit,marginPercent:profit/sale*100,breakEvenSale,minimumSale,minimumApplied,minimumMet:profit+1e-7>=minProfitJpy};
}
export function saleForCost(domesticKrw:number|null|undefined,shippingKrw:number|null|undefined,rate:number|null|undefined,settings:SaleSettings,fixedFeeBasisJpy?:number){
 const total=valid(domesticKrw)&&valid(shippingKrw)?domesticKrw+shippingKrw:null;
 const minProfit=krwToJpy(settings.minProfitKrw??0,rate);if(minProfit===null)return null;
 const result=salesResult(krwToJpy(total,rate),settings,minProfit,fixedFeeBasisJpy);
 return result?{...result,profitKrw:result.profit*rate!/100,fixedFeeKrw:result.fixedFee*rate!/100,totalExpensesKrw:result.totalExpenses*rate!/100}:null;
}
