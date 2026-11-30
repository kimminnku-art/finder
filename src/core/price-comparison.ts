import type {Price} from './types';
import {registrationOffers,registrationPrices,type RegistrationCosts} from './registration';
import {analysisReferencePrice} from './reference-price';
import {listingOffers,offerSizeKey,validManualExtra,validYenPrice,type ListingPricingOptions} from './listing-pricing';
import {resolveBuymaDelivery} from './buyma-delivery';

export function comparePricePlans(rows:Price[],costs:RegistrationCosts,currentBase:number|null,options:ListingPricingOptions,excluded:string[]=[]){
 const selected=registrationPrices(rows,costs).filter(row=>!row.unavailable&&!excluded.includes(row.size));
 const sizes=selected.map(row=>({size:row.label,sale:row.saleJpy}));
 const reference=analysisReferencePrice(selected),total=selected.length,minimumProfitKrw=costs.settings.minProfitKrw??0;
 const manual=(size:string)=>options.overrides[offerSizeKey(size)]==='manual'?options.manualExtras?.[offerSizeKey(size)]:undefined;
 const missingPriceCount=selected.filter(row=>!validYenPrice(row.saleJpy)&&!validManualExtra(manual(row.label))).length;
 const plan=(id:'current'|'average'|'balanced',title:string,base:number|null,reason='')=>{
  const pricing=listingOffers(sizes,base,options);
  const offers=registrationOffers(rows,costs,base,options,excluded).filter(row=>!row.unavailable&&!excluded.includes(row.size));
  const known=offers.flatMap(row=>row.profit?[row.profit.profitKrw]:[]);
  const detail=reason||(!total?'구매 가능한 사이즈를 선택하세요.':pricing.basePriceJpy===null?'기본 판매가를 입력하세요.':missingPriceCount?'분석 판매가 또는 유효한 수동 추가요금이 없는 사이즈가 있습니다.':!pricing.ready?'가격이 계산 범위를 벗어났습니다.':'');
  return {id,title,basePriceJpy:pricing.basePriceJpy,ready:pricing.ready&&!reason,reason:detail,rows:offers,
   extraCount:pricing.actualExtraCount,inquiryCount:pricing.inquiryCount,halfOrMore:pricing.halfOrMore,
   delivery:resolveBuymaDelivery(pricing.offers,pricing.ready),minimumProfitKrw:known.length?Math.min(...known):null,
   belowMinimumCount:offers.filter(row=>row.profit&&!row.profit.minimumMet).length,
   unknownProfitCount:offers.length-known.length,missingPriceCount};
 };

 let balancedBase:number|null=null,balancedReason='';
 if(!total)balancedReason='구매 가능한 사이즈를 선택하세요.';
 else if(missingPriceCount)balancedReason='분석 판매가 또는 유효한 수동 추가요금을 먼저 입력하세요.';
 else if(!reference)balancedReason='분석 최저가를 정할 유효한 분석 판매가가 없습니다.';
 else{
  const fixedCount=selected.filter(row=>{const extra=manual(row.label);return validManualExtra(extra)&&extra>0;}).length;
  if(fixedCount*2>=total)balancedReason='수동 추가요금이 있는 사이즈가 절반 이상입니다. 기본가만 바꾸어 줄일 수 없으므로 수동 추가요금을 조정하거나 가격대별 출품을 검토하세요.';
  else{
   const step=options.roundTo,lowest=Math.ceil(reference.lowest/step)*step;
   const highest=Math.max(lowest,Math.ceil(Math.max(...selected.flatMap(row=>validYenPrice(row.saleJpy)?[row.saleJpy]:[]))/step)*step);
   const acceptable=(base:number)=>{const result=listingOffers(sizes,base,options);return result.ready&&result.actualExtraCount*2<total;};
   // Search applied-price steps, not raw input prices. The surcharge count is monotone;
   // inquiry changes only labels, and fixed manual extras never shrink with the base.
   if(!validYenPrice(lowest)||!validYenPrice(highest)||!acceptable(highest))balancedReason='현재 가격·수동 추가요금으로 안전하게 계산할 수 있는 기본가를 찾지 못했습니다.';
   else{
    let low=Math.ceil(lowest/step),high=Math.floor(highest/step);
    while(low<high){const middle=low+Math.floor((high-low)/2);if(acceptable(middle*step))high=middle;else low=middle+1;}
    balancedBase=low*step;
   }
  }
 }
 return {total,minimumProfitKrw,balancedReason,plans:[
  plan('current','현재 입력가',currentBase),
  plan('average','최저가·중앙값 평균',reference?.priceJpy??null,reference?'':'유효한 분석 판매가가 없습니다.'),
  plan('balanced','추가요금 절반 미만',balancedBase,balancedReason),
 ]};
}
