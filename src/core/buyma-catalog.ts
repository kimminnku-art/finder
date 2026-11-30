import codes from '../data/buyma-codes.json';
import {canonicalBrand,productBrands} from './brands';
import type {Product} from './types';
export type BuymaBrand=readonly [id:string,name:string,restricted:boolean];
export const buymaCodes=codes;
export const koreaArea=codes.areas.find(a=>a.country==='韓国')!.area;
export const koreaCities=codes.areas.filter(a=>a.area===koreaArea);
const colorLabelsKo:Record<string,string>={'0':'색상 지정 없음','1':'화이트 (흰색)','2':'블랙 (검정)','3':'그레이 (회색)','4':'브라운 (갈색)','5':'베이지','6':'그린 (녹색)','7':'블루 (파랑)','8':'퍼플 (보라)','9':'옐로 (노랑)','10':'핑크 (분홍)','11':'레드 (빨강)','12':'오렌지 (주황)','13':'실버 (은색)','14':'골드 (금색)','15':'클리어 (투명)','16':'네이비 (남색)','99':'멀티컬러 (여러 색상)'};
export const colorFamilies=[{id:'0',name:'色指定なし'},...codes.colors].map(color=>({...color,labelKo:colorLabelsKo[color.id]||color.name}));
export const normalizeBrand=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const names=(brand:BuymaBrand)=>[brand[1],...brand[1].split(/[()（）]/)].filter(Boolean).map(normalizeBrand);
export async function loadBuymaBrands():Promise<BuymaBrand[]>{return (await import('../data/buyma-brands.json')).default as [string,string,boolean][];}
export function searchBuymaBrands(brands:readonly BuymaBrand[],query:string){
 const canonical=canonicalBrand(query),term=normalizeBrand(query),terms=[term,...(canonical?[normalizeBrand(canonical.name),normalizeBrand(canonical.japanese)]:[])].filter(Boolean);
 if(!term)return [];
 return brands.filter(b=>b[0]===query.trim()||names(b).some(n=>terms.some(t=>n.includes(t)))).sort((a,b)=>Number(b[0]===query.trim()||names(b).some(n=>terms.includes(n)))-Number(a[0]===query.trim()||names(a).some(n=>terms.includes(n)))).slice(0,40);
}
export function suggestedBuymaBrands(product:Product,brands:readonly BuymaBrand[]){
 const terms=new Set(productBrands(product).flatMap(b=>[b.name,b.japanese||'',canonicalBrand(b.name)?.japanese||'']).filter(Boolean).map(normalizeBrand));
 return brands.filter(b=>names(b).some(n=>terms.has(n)));
}
export function suggestedColorId(color:string){
 const text=color.normalize('NFKC').toLowerCase();
 const matches:[string,RegExp][]=[['16',/navy|ネイビー|紺|네이비/],['2',/black|ブラック|黒|블랙|검정/],['1',/white|ホワイト|白|화이트|흰색/],['3',/gr[ae]y|グレー|灰|그레이|회색/],['4',/brown|ブラウン|茶|브라운|갈색/],['5',/beige|ベージュ|베이지/],['6',/green|グリーン|緑|그린|녹색/],['7',/blue|ブルー|青|블루|파랑/],['8',/purple|パープル|紫|퍼플|보라/],['9',/yellow|イエロー|黄色|옐로|노랑/],['10',/pink|ピンク|핑크/],['11',/red|レッド|赤|레드|빨강/],['12',/orange|オレンジ|오렌지/],['13',/silver|シルバー|銀|실버/],['14',/gold|ゴールド|金|골드/],['15',/clear|クリア|透明|투명/],['99',/multi|マルチ|멀티/]];
 const found=matches.filter(([,pattern])=>pattern.test(text));
 return found.length===1?found[0][0]:'';
}
