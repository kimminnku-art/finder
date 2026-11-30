import type {Settings,Packing,Category,Product,Match} from './types';
import {compareProducts} from './product-match';
export const defaults:Settings={regular:3,premium:2,vat:10,cap:300000,capIncludesVat:false,normalShipping:3000,fastShipping:5000,rounding:'round'};
export const nonnegative=(v:number)=>Number.isFinite(v)&&v>=0;
export function cost(price:number|null,s:Settings,premium:boolean,fast:boolean,extra:number,feeOverride?:number|null){
 if(price===null || !nonnegative(price))return null;
 const rate=premium?s.premium:s.regular;
 if(![rate,s.vat,s.cap,s.normalShipping,s.fastShipping,extra].every(nonnegative))return null;
 const raw=price*rate/100;const fee=s.capIncludesVat?Math.min(raw*(1+s.vat/100),s.cap):Math.min(raw,s.cap)*(1+s.vat/100);
 if(feeOverride!=null&&(!nonnegative(feeOverride)||!Number.isInteger(feeOverride)))return null;
 const rounded=feeOverride??Math[s.rounding](fee+ (s.rounding==='floor'?1e-8:0));
 const shipping=fast?s.fastShipping:s.normalShipping;
 return {price,fee:rounded,feeSource:feeOverride!=null?'manual':'calculated',shipping,extra,total:price+rounded+shipping+extra};
}
export const packingDefaults=(cat:Category):Packing=>{
 const values:Record<Category,number[]>={'의류':[600,20,250,30,10,35,28,12],'신발':[850,350,400,50,15,40,30,15],'가방':[700,100,350,80,15,40,30,15],'모자':[120,0,180,30,10,30,25,10],'액세서리':[100,80,180,30,10,30,25,10],'기타':[500,50,250,50,10,35,28,12]};
 const [product,pkg,box,cushion,tape,length,width,height]=values[cat];
 return {product,package:pkg,box,cushion,tape,length,width,height,divisor:6000,included:false,basis:'추정값',source:'카테고리별 작업용 기본 추정치 (통계 평균 아님)',referenceSize:''};
};
export function weight(p:Packing){
 if(![p.product,p.package,p.box,p.cushion,p.tape,p.length,p.width,p.height,p.divisor].every(nonnegative)||!p.divisor||!p.length||!p.width||!p.height)return null;
 const materials=(p.included?0:p.package)+p.box+p.cushion+p.tape;
 const actual=(p.product+materials)/1000,volumetric=p.length*p.width*p.height/p.divisor;
 return {materials,actual,volumetric,comparison:Math.max(actual,volumetric)};
}
export const normalizeModel=(s:string)=>s.normalize('NFKC').trim().toUpperCase().replace(/\s+/g,'');
export function match(a:Product,b:Product):Match{
 const {status,reason}=compareProducts(a,b);return {status,reason};
}
export function premiumEligible(p:Product){return (p.category==='가방'&&/^(chanel|hermes|hermès)$/i.test(p.brand.trim()))||(p.category==='액세서리'&&/^(rolex|audemars piguet|patek philippe|vacheron constantin)$/i.test(p.brand.trim())&&/\bwatch(?:es)?\b|시계|腕時計/i.test(p.name+' '+p.originalName));}
