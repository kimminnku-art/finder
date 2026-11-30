import {supplierSearchText} from '../../src/core/supplier-query';
import {sourcingSites} from '../../src/core/sourcing-sites';
import {FetchError,publicHtml} from '../safe-fetch';
import {naverMediaRequest} from './naver-media';
import type {NaverEnv} from './naver';
import {verifiedSupplierOffers,type SupplierRequest} from './supplier-offers';

const maxPages=8;
const withoutWww=(host:string)=>host.toLowerCase().replace(/^www\./,'');
function shopLabel(url:URL){
 const host=withoutWww(url.hostname),slug=url.pathname.split('/')[1];
 const matches=sourcingSites.filter(site=>host===site.host||host.endsWith('.'+site.host));
 const storefront=matches.find(site=>site.store&&site.store===slug);
 if(storefront)return storefront.name;
 return matches.some(site=>!site.store)?host:'';
}
function supplierUrl(input:string){
 let u:URL;
 try{u=new URL(input);}catch{throw new FetchError('INVALID_URL','판매처 주소를 확인하세요.');}
 if(input.length>2048||u.protocol!=='https:'||u.port||u.username||u.password||!shopLabel(u))throw new FetchError('UNSUPPORTED_URL','등록된 소싱처만 조회할 수 있습니다.');
 u.hash='';
 return u;
}

export function discoverSupplierPages(links:unknown[]){
 const unique=new Set<string>();
 for(const candidate of links){
  if(typeof candidate!=='string')continue;
  try{
   const url=supplierUrl(candidate);
   if(url.pathname==='/'||/\/(?:search|category|categories|collections|boards?|login|account|cart|api|admin|redirect|logout)(?:[/.]|$)/i.test(url.pathname))continue;
   for(const k of [...url.searchParams.keys()])if(/^utm_|^(?:gclid|fbclid|NaPm)$/i.test(k))url.searchParams.delete(k);
   unique.add(url.href);
  }catch{/* Off-catalog links and malformed search results are not candidates. */}
 }
 return [...unique];
}
const bounded=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max;
const validCost=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=1_000_000_000;
export function validSupplierRequest(b:SupplierRequest){
 return !!b&&bounded(b.query,160)&&bounded(b.identity,120)&&bounded(b.sku,150)&&bounded(b.color,150)&&
  (b.brand===undefined||bounded(b.brand,200))&&(b.names===undefined||Array.isArray(b.names)&&b.names.length<=4&&b.names.every(s=>bounded(s,300)))&&
  (b.colorCode===undefined||bounded(b.colorCode,150))&&bounded(b.category,30)&&validCost(b.extra)&&
  Array.isArray(b.sizes)&&b.sizes.length<=128&&b.sizes.every(row=>row&&bounded(row.size,80)&&row.size.trim()&&validCost(row.currentTotal))&&
  (b.urls===undefined||Array.isArray(b.urls)&&b.urls.length<=maxPages&&b.urls.every(v=>bounded(v,2048)));
}

export async function searchSuppliers(input:SupplierRequest,env:NaverEnv,readPage=publicHtml,search=naverMediaRequest){
 const query=supplierSearchText(input.query),sku=input.sku.trim();
 if(!query||!sku||!input.sizes.some(row=>row.currentTotal>0)||!(input.color||input.colorCode)?.trim())return {offers:[],partial:false,checked:0};
 // Use one existing index search per interaction. Every catalog domain is eligible,
 // but a search index is not a live inventory feed from every merchant.
 const urls=input.urls??(await search('webkr',query,env)).map((item:{link?:unknown})=>item?.link);
 const pages=discoverSupplierPages(urls);
 const checked=pages.slice(0,maxPages),now=new Date();
 const results=await Promise.allSettled(checked.map(async url=>{
  const html=await readPage(url,supplierUrl);
  return verifiedSupplierOffers(html,url,shopLabel(new URL(url)),input,now);
 }));
 const offers=results.flatMap(r=>r.status==='fulfilled'?r.value:[]);
 return {offers,partial:pages.length>maxPages||results.some(r=>r.status==='rejected'),checked:results.filter(r=>r.status==='fulfilled').length};
}
