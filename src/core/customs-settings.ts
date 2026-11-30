import {classifyJapanCustoms} from './japan-customs';
import {batchSourceId} from './product-identity';
import type {SaleSettings} from './sales';
import type {StorageAdapter} from './storage';
import type {Product} from './types';

export type TaxPreference=Pick<SaleSettings,'customsMode'|'customsRatePercent'|'taxJpy'>;
export const taxPreferenceKey=(product:Product)=>'pf.japan-tax.v1:'+batchSourceId(product);

export function scopedSaleSettings(product:Product,settings:SaleSettings,storage?:StorageAdapter):SaleSettings {
 const key=batchSourceId(product);
 const {customsProfile:_profile,...base}=settings;
 const saved=storage?.read<TaxPreference|null>(taxPreferenceKey(product),null);
 const scoped=saved&&['auto','legacy'].includes(saved.customsMode??'')?saved:(!base.customsProductKey||base.customsProductKey===key?base:null);
 const rate=scoped?.customsRatePercent;
 return {...base,customsProductKey:key,customsMode:scoped?.customsMode,customsRatePercent:typeof rate==='number'&&Number.isFinite(rate)&&rate>=0&&rate<=100?rate:null,taxJpy:Math.max(0,Number(scoped?.taxJpy)||0)};
}

export function productSaleSettings(product:Product,candidate:Product|null,settings:SaleSettings):SaleSettings {
 return {...scopedSaleSettings(product,settings),customsProfile:classifyJapanCustoms(product,candidate)};
}

export function usesLegacyTax(settings:SaleSettings){
 return settings.customsMode==='legacy'||(!settings.customsMode&&settings.taxJpy>0);
}
