import {brandCatalog,productBrands} from './brands';
import {modelLabel} from './listing';
import type {Product} from './types';
export type ProductContext=Pick<Product,'brand'|'brands'|'name'|'originalName'|'model'|'color'|'url'|'englishName'>;
export const folded=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/고스트|ゴースト/g,'ghost').replace(/다크\s*그레이|ダークグレー|dark gray/g,'dark grey').replace(/라이트\s*그레이|ライトグレー/g,'light grey').replace(/스웨이드|スエード/g,'suede').replace(/[^\p{L}\p{N}]/gu,'');
export function productQuery(p:ProductContext){const model=modelLabel(p as Product);return [...productBrands(p).map(b=>b.name),model,p.color&&!folded(model).includes(folded(p.color))?p.color:''].filter(Boolean).join(' ').slice(0,160);}
export function productEvidence(p:ProductContext,text:string){
 const full=folded(text),brands=productBrands(p),matchedBrands=brands.filter(b=>{const aliases=brandCatalog.find(x=>x.name===b.name)?.aliases||[];return [b.name,b.japanese||'',...aliases].filter(Boolean).some(s=>full.includes(folded(s)));}).map(b=>b.name);
 const label=modelLabel(p as Product),tokens=label.split(/[\s_\-]+/).filter(t=>t.length>=2&&!/^(shoes?|sneakers?|jacket|スニーカー|ジャケット|men|women|unisex)$/i.test(t));
 const sku=/[a-z]/i.test(p.model)&&/\d/.test(p.model)&&folded(p.model).length>=6&&full.includes(folded(p.model));
 const modelMatched=!!sku||(tokens.length>0&&tokens.every(t=>full.includes(folded(t))));
 const colorMatched=!p.color||full.includes(folded(p.color));
 return {sku:!!sku,modelMatched,colorMatched,matchedBrands,allBrands:brands.length>0&&matchedBrands.length===brands.length};
}
export function styleLink(value:string){try{const u=new URL(value);const id=u.pathname.match(/^\/products\/(\d+)\/?$/)?.[1];if(u.protocol!=='https:'||u.username||u.password||u.port||!['kream.co.kr','www.kream.co.kr'].includes(u.hostname)||!id)return '';return 'https://kream.co.kr/social/products/'+id+'?sort=featured';}catch{return '';}}
