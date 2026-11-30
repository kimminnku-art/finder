import type {ListingPricingOptions,SizeChargeRule,DiscountConsultationRule} from './listing-pricing';
import {offerSizeKey} from './listing-pricing';
import {movePriceGroupSize,priceGroupOptions,type PriceGroup} from './price-groups';
export const copyGroupOptions=(options:ListingPricingOptions):ListingPricingOptions=>({...options,overrides:{...options.overrides},manualExtras:{...options.manualExtras},discountOverrides:{...options.discountOverrides}});
export function rememberGroupSizes(group:PriceGroup,sizes:string[],fallback:ListingPricingOptions,unassigned:ListingPricingOptions){
 const next=copyGroupOptions(unassigned),pricing=priceGroupOptions(group,fallback);
 for(const size of sizes){const id=offerSizeKey(size);next.overrides[id]=pricing.overrides[id]??'auto';delete next.manualExtras![id];if(pricing.manualExtras?.[id]!==undefined)next.manualExtras![id]=pricing.manualExtras[id];next.discountOverrides![id]=pricing.discountOverrides?.[id]??'auto';}
 return next;
}
export function moveGroupSizes(groups:PriceGroup[],sizes:string[],target:string,options:ListingPricingOptions,unassigned:ListingPricingOptions){
 const fallback={...options,overrides:{...options.overrides,...unassigned.overrides},manualExtras:{...options.manualExtras,...unassigned.manualExtras},discountOverrides:{...options.discountOverrides,...unassigned.discountOverrides}};
 for(const id of Object.keys(unassigned.overrides))if(!Object.hasOwn(unassigned.manualExtras??{},id))delete fallback.manualExtras[id];
 let next=groups,retained=copyGroupOptions(unassigned);
 for(const size of new Set(sizes)){const source=next.find(group=>group.sizes.includes(size));if(source?.id===target||(!source&&!target))continue;if(!target&&source)retained=rememberGroupSizes(source,[size],options,retained);if(target){const id=offerSizeKey(size);delete retained.overrides[id];delete retained.manualExtras![id];delete retained.discountOverrides![id];}next=movePriceGroupSize(next,size,target,fallback);}
 return {groups:next,unassigned:retained};
}
export type GroupTreatment={charge:SizeChargeRule;amount?:number}|{discount:DiscountConsultationRule};
export function treatGroupSizes(groups:PriceGroup[],sizes:string[],options:ListingPricingOptions,unassigned:ListingPricingOptions,treatment:GroupTreatment){
 const selected=new Set(sizes);
 const apply=(pricing:ListingPricingOptions,names:string[])=>{const next=copyGroupOptions(pricing);for(const size of names){const id=offerSizeKey(size);if('discount'in treatment)next.discountOverrides![id]=treatment.discount;else{next.overrides[id]=treatment.charge;if(treatment.charge==='manual'&&treatment.amount!==undefined)next.manualExtras![id]=treatment.amount;else if(treatment.charge!=='manual')delete next.manualExtras![id];}}return next;};
 const assigned=new Set(groups.flatMap(group=>group.sizes));
 return {groups:groups.map(group=>{const names=group.sizes.filter(size=>selected.has(size));return names.length?{...group,pricingOptions:apply(priceGroupOptions(group,options),names)}:group;}),unassigned:apply(unassigned,sizes.filter(size=>!assigned.has(size)))};
}
