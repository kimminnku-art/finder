import type {SupplierOffer} from '../supplier-offer-inbox';
import {cost} from './calculations';
import {colorMatchKey} from './product-match';
import {cleanSizeLabel,normalizeSizeName} from './size-rows';
import {offerSizeKey} from './listing-pricing';
import {normalizePurchaseUrl} from './purchase-source';
import type {Price,PriceSnapshot,Product,Settings} from './types';

function referenceKey(value:string){
 return value.normalize('NFKC').trim().toUpperCase().replace(/\s+/g,'');
}

export function matchesSupplierProduct(product:Product,offer:SupplierOffer){
 const sku=referenceKey(product.sku?.trim()||product.model),color=colorMatchKey(offer.color);
 return !!sku&&sku===referenceKey(offer.sku)&&!!color&&[product.color,product.colorCode??''].some(value=>colorMatchKey(value)===color);
}

export function supplierComparisonProduct(product:Product,candidate:Product|null,linkedUrl:string):Product{
 if(!candidate||!linkedUrl)return product;
 try{
  if(normalizePurchaseUrl(candidate.url)!==normalizePurchaseUrl(linkedUrl))return product;
 }catch{return product;}
 const sku=product.sku?.trim()||product.model.trim(),other=candidate.sku?.trim()||candidate.model.trim();
 const color=product.color.trim(),otherColor=candidate.color.trim();
 if(sku&&other&&referenceKey(sku)!==referenceKey(other))return product;
 if(color&&otherColor&&colorMatchKey(color)!==colorMatchKey(otherColor))return product;
 return {...product,sku:sku||other,color:color||otherColor,colorCode:product.colorCode||candidate.colorCode};
}

export function supplierSizeKey(value:string,shoes:boolean){
 const key=normalizeSizeName(cleanSizeLabel(value));
 if(!shoes)return key;
 // Preserve width, gender and US qualifiers. Only comparable cm/mm measures are converted.
 const shoe=key.match(/^(W?)\s*(\d+(?:\.\d+)?)\s*(MM|CM)?(\s*\(US\s*\d+(?:\.\d+)?\))?$/);
 if(!shoe)return key;
 const [,prefix,n,unit,qualifier='']=shoe;
 const number=Number(n);
 const mm=unit==='CM'||(!unit&&number>=17&&number<=40)?number*10:number;
 return prefix+String(mm)+qualifier.replace(/\s+/g,'');
}

export function matchesSupplierSize(product:Product,size:string,offer:SupplierOffer){
 const shoes=product.category==='신발';
 return !!size.trim()&&supplierSizeKey(size,shoes)===supplierSizeKey(offer.size,shoes);
}

export function latestSupplierOffers(offers:SupplierOffer[],product:Product):SupplierOffer[]{
 const current=new Map<string,SupplierOffer>();
 for(const offer of offers){
  if(!matchesSupplierProduct(product,offer))continue;
  const key=JSON.stringify([offer.url,supplierSizeKey(offer.size,product.category==='신발')]);
  const previous=current.get(key);
  if(!previous||Date.parse(previous.capturedAt)<Date.parse(offer.capturedAt))current.set(key,offer);
 }
 return [...current.values()];
}

export function kreamPriceRow(row:Price):PriceSnapshot{
 if(row.kreamBaseline)return {...row.kreamBaseline,size:row.size};
 if(row.source==='supplier')throw Error('이 사이즈의 KREAM 원가 기록이 없습니다.');
 return row as PriceSnapshot;
}

export function withKreamPriceRow(row:Price,next:Price):Price{
 const baseline=kreamPriceRow(next);
 return row.supplierOffer?{...row,size:next.size,kreamBaseline:baseline}:baseline;
}

export function applySupplierOffer(rows:Price[],product:Product,size:string,offer:SupplierOffer|null):Price[]{
 const selected=rows.filter(row=>row.size===size);
 if(selected.length!==1)throw Error('원가를 적용할 사이즈 한 개를 선택하세요.');
 if(offer){
  if(!offer.inStock||!matchesSupplierProduct(product,offer)||!matchesSupplierSize(product,size,offer))
   throw Error('품번·색상·사이즈가 일치하고 구매 가능한 가격만 적용할 수 있습니다.');
  if(rows.filter(row=>matchesSupplierSize(product,row.size,offer)).length!==1)
   throw Error('같은 규격의 사이즈가 중복됩니다. 사이즈명을 확인하세요.');
 }
 return rows.map(row=>{
  if(row.size!==size)return row;
  const baseline=kreamPriceRow(row);
  if(!offer)return baseline;
  return {size:row.size,amount:offer.priceKrw,feeOverride:offer.feeKrw,kind:'instant-buy',
   availability:'available',source:'supplier',sourceUrl:offer.url,observedAt:offer.capturedAt,
   note:offer.shopName+' · 구매처에서 확인',supplierOffer:{...offer},kreamBaseline:baseline};
 });
}

export function rowCost(row:Price|undefined,settings:Settings,premium:boolean,fast:boolean,extra:number){
 if(!row||row.availability==='out-of-stock')return null;
 const offer=row.supplierOffer;
 if(!offer)return cost(row.amount,settings,premium,fast,extra,row.feeOverride);
 if(!Number.isFinite(extra)||extra<0)return null;
 return {price:offer.priceKrw,shipping:offer.shippingKrw,fee:offer.feeKrw,feeSource:'supplier',
  extra,total:offer.priceKrw+offer.shippingKrw+offer.feeKrw+extra};
}

export function commonListingSupplier(rows:Price[],sizes:{size:string;availability?:string}[]){
 const bySize=new Map(rows.map(row=>[offerSizeKey(row.size),row]));
 const available=sizes.filter(size=>size.availability!=='out-of-stock');
 const offers=available.map(size=>bySize.get(offerSizeKey(size.size))?.supplierOffer);
 const first=offers[0];
 return first&&offers.every(offer=>offer?.url===first.url)?first:undefined;
}
