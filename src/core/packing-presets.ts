import {packingDefaults,weight} from './calculations';
import type {Packing,Category} from './types';

export type PackingPreset={id:string;name:string;packing:Packing;savedAt:string;productName:string};
export const starterPackingPresets:PackingPreset[]=(['의류','신발','가방','모자'] as Category[]).map(category=>({id:'default-'+category,name:category==='신발'?'신발 · 기본 상자 포함':category+' · 기본 포장',packing:packingDefaults(category),savedAt:'',productName:'카테고리별 작업용 추정치'}));
export function validPackingPreset(value:unknown):value is PackingPreset{
 const p=value as PackingPreset;if(!p||typeof p.id!=='string'||!p.id||typeof p.name!=='string'||!p.name.trim()||typeof p.savedAt!=='string'||typeof p.productName!=='string'||!p.packing)return false;
 const box=p.packing;return typeof box.included==='boolean'&&typeof box.source==='string'&&typeof box.referenceSize==='string'&&['추정값','실측값','공식 자료'].includes(box.basis)&&!!weight(box);
}
export function appliedPackingPreset(preset:PackingPreset):Packing{
 return {...preset.packing,basis:'추정값',referenceSize:'',source:preset.name+' 저장값 참고 · 현재 상품의 실제 중량 확인 필요'};
}
