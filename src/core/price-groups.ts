import type {Price} from './types';
import type {DraftCsvInput} from './buyma-csv';
import {registrationPrices,registrationSizeLabel,type RegistrationCosts} from './registration';
import {comparePricePlans} from './price-comparison';
import {isListingPricingOptions,listingBasePrice,listingPricingDefaults,offerSizeKey,remapPricingOptions,validYenPrice,type ListingPricingOptions} from './listing-pricing';

export type PriceGroup={id:string;label:string;sizes:string[];basePriceJpy:number|null;pricingOptions?:ListingPricingOptions};
export type PriceGroupDraft={groupId:string;label:string;draft:DraftCsvInput};
export const priceGroupRows=(rows:Price[],costs:RegistrationCosts,excluded:string[])=>registrationPrices(rows,costs).filter(row=>!excluded.includes(row.size));
export function priceGroupOptions(group:PriceGroup,fallback:ListingPricingOptions):ListingPricingOptions{
 return remapPricingOptions(group.pricingOptions??fallback,{},group.sizes);
}
export function validPriceGroups(value:unknown):value is PriceGroup[]{
 return Array.isArray(value)&&value.length<=100&&value.every(group=>group&&typeof group==='object'&&typeof group.id==='string'&&!!group.id&&typeof group.label==='string'&&Array.isArray(group.sizes)&&group.sizes.every((size:unknown)=>typeof size==='string')&&(group.basePriceJpy===null||typeof group.basePriceJpy==='number'&&Number.isFinite(group.basePriceJpy))&&(group.pricingOptions===undefined||isListingPricingOptions(group.pricingOptions)))&&new Set(value.map(group=>group.id)).size===value.length;
}
export function reconcilePriceGroups(groups:PriceGroup[],validSizes:string[]){
 const valid=new Set(validSizes),seen=new Set<string>();
 return groups.map(group=>{const next={...group,sizes:group.sizes.filter(size=>{if(!valid.has(size)||seen.has(size))return false;seen.add(size);return true;})};return {...next,...(group.pricingOptions?{pricingOptions:priceGroupOptions(next,group.pricingOptions)}:{})};});
}
export function movePriceGroupSize(groups:PriceGroup[],size:string,target:string,fallback:ListingPricingOptions=listingPricingDefaults()){
 if(target&&!groups.some(group=>group.id===target))throw Error('이동할 묶음을 찾지 못했습니다.');
 const source=groups.find(group=>group.sizes.includes(size));
 if(source?.id===target)return groups;
 const sizeKey=offerSizeKey(size),sourceOptions=source?priceGroupOptions(source,fallback):fallback;
 return groups.map(group=>{
  const current=priceGroupOptions(group,fallback),next={...group,sizes:[...group.sizes.filter(value=>value!==size),...(group.id===target?[size]:[])]};
  if(group.id===target){
   delete current.overrides[sizeKey];if(current.manualExtras)delete current.manualExtras[sizeKey];if(current.discountOverrides)delete current.discountOverrides[sizeKey];
   if(sourceOptions.overrides[sizeKey]!==undefined)current.overrides[sizeKey]=sourceOptions.overrides[sizeKey];
   if(sourceOptions.manualExtras?.[sizeKey]!==undefined)current.manualExtras={...current.manualExtras,[sizeKey]:sourceOptions.manualExtras[sizeKey]};
   if(sourceOptions.discountOverrides?.[sizeKey]!==undefined)current.discountOverrides={...current.discountOverrides,[sizeKey]:sourceOptions.discountOverrides[sizeKey]};
  }
  return {...next,pricingOptions:priceGroupOptions({...next,pricingOptions:current},fallback)};
 });
}
export function recommendPriceGroups(rows:Price[],costs:RegistrationCosts,options:ListingPricingOptions,excluded:string[]=[],makeId:()=>string=()=>crypto.randomUUID()):PriceGroup[]{
 const available=priceGroupRows(rows,costs,excluded),priced=available.filter(row=>!row.unavailable&&validYenPrice(row.saleJpy)).sort((a,b)=>a.saleJpy!-b.saleJpy!);
 const bands:typeof priced[]=[];
 for(const row of priced){const last=bands.at(-1),previous=last?.at(-1);if(!previous||row.saleJpy!-previous.saleJpy!>Math.max(5000,previous.saleJpy!*.15))bands.push([row]);else last!.push(row);}
 return bands.map((band,index)=>{
  const names=new Set(band.map(row=>row.size)),subset=rows.filter(row=>names.has(row.size)),balanced=comparePricePlans(subset,costs,null,options).plans[2];
  const upper=Math.ceil(Math.max(...band.map(row=>row.saleJpy!))/options.roundTo)*options.roundTo;
  const group={id:makeId(),label:`묶음 ${index+1}`,sizes:[...band.map(row=>row.size),...(index===0?available.filter(row=>row.unavailable).map(row=>row.size):[])],basePriceJpy:balanced.basePriceJpy??(validYenPrice(upper)?upper:null)};
  return {...group,pricingOptions:priceGroupOptions(group,options)};
 });
}
export function validatePriceGroups(groups:PriceGroup[],rows:Price[],costs:RegistrationCosts,options:ListingPricingOptions,excluded:string[]=[]){
 const eligible=priceGroupRows(rows,costs,excluded),valid=new Set(eligible.map(row=>row.size)),seen=new Set<string>(),errors:string[]=[];
 if(!groups.length)errors.push('묶음을 추천받거나 새 묶음을 추가하세요.');
 if(groups.length>100)errors.push('묶음은 최대 100개까지 만들 수 있습니다.');
 if(new Set(groups.map(group=>group.id)).size!==groups.length)errors.push('묶음 번호가 중복되었습니다. 다시 추천받으세요.');
 if(new Set(eligible.map(row=>offerSizeKey(row.label))).size!==eligible.length)errors.push('같은 이름으로 정리되는 사이즈가 있습니다. 분석 화면에서 사이즈명을 구분하세요.');
 for(const group of groups){
  const groupOptions=priceGroupOptions(group,options);
  if(!group.label.trim())errors.push('묶음 이름을 입력하세요.');
  if(!group.sizes.length)errors.push(`${group.label}: 빈 묶음은 삭제하거나 사이즈를 옮겨 넣으세요.`);
  for(const size of group.sizes){if(!valid.has(size))errors.push(`${group.label}: 현재 선택에 없는 ${size} 사이즈가 있습니다.`);if(seen.has(size))errors.push(`${size}: 여러 묶음에 중복되었습니다.`);seen.add(size);}
  if(listingBasePrice(group.basePriceJpy,groupOptions)===null)errors.push(`${group.label}: 1엔 이상의 유효한 기본가를 입력하세요.`);
  const subset=rows.filter(row=>group.sizes.includes(row.size)),plan=comparePricePlans(subset,costs,group.basePriceJpy,groupOptions).plans[0];
  if(subset.length&&!subset.some(row=>row.availability!=='out-of-stock'))errors.push(`${group.label}: 구매 가능한 사이즈를 하나 이상 넣으세요.`);
  else if(subset.length&&!plan.ready)errors.push(`${group.label}: ${plan.reason||'분석 판매가 또는 수동 추가요금을 확인하세요.'}`);
 }
 const unassigned=eligible.filter(row=>!seen.has(row.size));
 if(unassigned.length)errors.push(`묶음을 지정하지 않은 사이즈: ${unassigned.map(row=>row.label).join(', ')}`);
 return {errors:[...new Set(errors)],unassigned};
}
export function priceGroupDrafts(groups:PriceGroup[],rows:Price[],costs:RegistrationCosts,options:ListingPricingOptions,excluded:string[],draft:DraftCsvInput):PriceGroupDraft[]{
 const validation=validatePriceGroups(groups,rows,costs,options,excluded);if(validation.errors.length)throw Error(validation.errors.join(' '));
 return groups.map(group=>{
  const groupOptions=priceGroupOptions(group,options);
  const names=new Set(group.sizes.map(registrationSizeLabel)),sizes=draft.sizes.filter(size=>names.has(registrationSizeLabel(size.size)));
  if(sizes.length!==group.sizes.length)throw Error(`${group.label}: CSV 사이즈와 현재 선택이 다릅니다. 화면을 다시 확인하세요.`);
  const subset=rows.filter(row=>group.sizes.includes(row.size)),plan=comparePricePlans(subset,costs,group.basePriceJpy,groupOptions).plans[0];
  const eligibility=new Map(plan.rows.map(row=>[registrationSizeLabel(row.size),row.discountEligible]));
  const groupSizes=sizes.map(row=>({...row,discountEligible:row.availability!=='out-of-stock'&&eligibility.get(registrationSizeLabel(row.size))===true}));
  return {groupId:group.id,label:group.label.trim(),draft:structuredClone({...draft,sizes:groupSizes,basePriceJpy:group.basePriceJpy,pricingOptions:groupOptions,settings:{...draft.settings,...(plan.halfOrMore?{listingMode:'draft' as const}:{})}})};
 });
}
