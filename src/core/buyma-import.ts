import type {StorageAdapter} from './storage';
import {kreamProductUrl,validateSheetSource,type SheetSource} from './sheet-import';

export const IMPORT_CHANNEL='pf-buyma-import-v1';
export const IMPORT_KEY='pf.imported-products.v1';
export const SITE_ORIGIN='https://product-finder.example.chatgpt.site';
export const SELLER_URL='https://www.buyma.com/r/-B11979211O1/';
export const MAX_TRANSFER=50, MAX_IMPORTED=500;
export interface ImportedProduct {
 id:string;url:string;name:string;brand:string;image:string;priceJpy:number|null;
 category:string;seller:string;sourceUrl:string;capturedAt:string;
 source?:'buyma'|'kream';priceKrw?:number|null;
 sheet?:SheetSource;
}
export interface ImportBatch {version:1;id:string;items:ImportedProduct[];createdAt:string}
export interface ImportStore {version:1;items:ImportedProduct[];receipts:string[]}
function object(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v)}
function line(v:unknown,max:number){if(typeof v!=='string'||v.length>max)throw new Error('상품 정보의 형식이나 길이를 확인하세요.');return v.replace(/[\u0000-\u001f\u007f]/g,' ').trim();}
export function buymaUrl(v:unknown):string {
 if(typeof v!=='string'||v.length>2048)throw new Error('BUYMA 상품 주소가 아닙니다.');
 const u=new URL(v,'https://www.buyma.com');
 if(u.protocol!=='https:'||!['www.buyma.com','buyma.com'].includes(u.hostname)||u.port||u.username||u.password||!/^\/item\/\d{5,12}\/?$/.test(u.pathname))throw new Error('BUYMA 상품 주소가 아닙니다.');
 return 'https://www.buyma.com/item/'+u.pathname.split('/')[2]+'/';
}
function sourceUrl(v:unknown){const u=new URL(line(v,2048));if(u.origin!=='https://www.buyma.com'||!u.pathname.startsWith('/r/')||u.username||u.password)throw new Error('BUYMA 상품 목록 주소가 아닙니다.');return u.origin+u.pathname;}
function iso(v:unknown){const s=line(v,40);if(!/^\d{4}-\d{2}-\d{2}T/.test(s)||!Number.isFinite(Date.parse(s)))throw new Error('가져온 시각이 올바르지 않습니다.');return s;}
export function isKreamListPath(path:string){
 return /^\/(?:search|brands?)(?:\/|$)/.test(path)&&!/^\/search\/(?:style|social|profile)(?:\/|$)/.test(path);
}
export function isKreamRankingPage(url:URL){
 return url.pathname==='/'&&url.searchParams.get('tab')==='home_ranking_v2';
}
function kreamSourceUrl(value:unknown,productUrl:string){
 const u=new URL(line(value,2048));
 if(u.origin==='https://kream.co.kr'&&!u.username&&!u.password){
  if(isKreamRankingPage(u))return u.origin+'/?tab=home_ranking_v2';
  if(isKreamListPath(u.pathname))return u.origin+u.pathname;
  if(u.origin+u.pathname.replace(/\/$/,'')===productUrl)return productUrl;
 }
 throw Error('KREAM 상품 목록 또는 해당 상품의 상세 주소를 확인하세요.');
}
function referencePrice(value:unknown,message:string):number|null{
 if(value===null)return null;
 if(typeof value!=='number'||!Number.isSafeInteger(value)||value<=0||value>100_000_000)throw Error(message);
 return value;
}
const imageHosts={buyma:['cdn-images.buyma.com'],kream:['kream-phinf.pstatic.net','img.kream.co.kr','static.kream.co.kr']};
function importImage(value:unknown,source:keyof typeof imageHosts){
 const image=line(value,2048);if(!image)return '';
 try{const u=new URL(image);if(u.protocol==='https:'&&imageHosts[source].includes(u.hostname)&&!u.port&&!u.username&&!u.password)return u.href;}catch{}
 return '';
}
export function importProduct(v:unknown):ImportedProduct {
 if(!object(v))throw new Error('상품 정보가 올바르지 않습니다.');
 if(v.source!==undefined&&v.source!=='buyma'&&v.source!=='kream')throw Error('지원하지 않는 상품 출처입니다.');
 if(v.source==='kream'){
  const url=kreamProductUrl(v.url),number=url.split('/').pop()!,id='kream:'+number,name=line(v.name,600);
  if(!name||!(/^[1-9]\d{0,11}$/).test(number)||(v.id!==id&&v.id!==number))throw Error('KREAM 상품 번호 또는 상품명을 확인하세요.');
  if(v.sheet!==undefined||v.priceJpy!=null)throw Error('KREAM 상품의 출처와 가격 통화를 확인하세요.');
  return {id,url,name,source:'kream',brand:line(v.brand,200),category:line(v.category,300),image:importImage(v.image,'kream'),
   priceJpy:null,priceKrw:referencePrice(v.priceKrw??null,'KREAM 참고 가격이 올바르지 않습니다.'),seller:'',sourceUrl:kreamSourceUrl(v.sourceUrl,url),capturedAt:iso(v.capturedAt)};
 }
 const url=buymaUrl(v.url),id=url.split('/')[4],name=line(v.name,600);
 if(!name||v.id!==id)throw new Error('상품 번호 또는 상품명을 확인하세요.');
 const price=referencePrice(v.priceJpy,'셀러 판매가가 올바르지 않습니다.');
 const image=importImage(v.image,'buyma');
 const sheet=v.sheet===undefined?undefined:validateSheetSource(v.sheet);
 if(sheet&&v.sourceUrl!==sheet.url)throw Error('시트 출처 주소가 일치하지 않습니다.');
 return {id,url,name,brand:line(v.brand,200),category:line(v.category,300),image,priceJpy:price as number|null,seller:line(v.seller,200),sourceUrl:sheet?sheet.url:sourceUrl(v.sourceUrl),capturedAt:iso(v.capturedAt),...(sheet?{sheet}:{})};
}
export function importBatch(v:unknown):ImportBatch {
 if(!object(v)||v.version!==1||typeof v.id!=='string'||!/^[-a-zA-Z0-9]{8,80}$/.test(v.id)||!Array.isArray(v.items)||v.items.length<1||v.items.length>MAX_TRANSFER)throw new Error('가져오기 파일 형식이 올바르지 않습니다. 한 번에 1~50개 상품을 가져올 수 있습니다.');
 const items=v.items.map(importProduct);if(new Set(items.map(p=>p.id)).size!==items.length)throw new Error('전송 목록에 중복 상품 번호가 있습니다.');
 return {version:1,id:v.id,items,createdAt:iso(v.createdAt)};
}
export function readImports(storage:StorageAdapter):ImportStore {
 const v=storage.read<unknown>(IMPORT_KEY,null);if(v===null)return {version:1,items:[],receipts:[]};
 if(!object(v)||v.version!==1||!Array.isArray(v.items)||v.items.length>MAX_IMPORTED||!Array.isArray(v.receipts)||v.receipts.length>100||!v.receipts.every(s=>typeof s==='string'&&/^[-a-zA-Z0-9]{8,80}$/.test(s)))throw new Error('저장된 가져오기 목록을 읽지 못했습니다. 기존 데이터는 유지됩니다.');
 const items=v.items.map(importProduct);if(new Set(items.map(i=>i.id)).size!==items.length)throw new Error('저장된 상품 목록에 중복이 있습니다.');
 return {version:1,items,receipts:v.receipts as string[]};
}
export function receiveImport(storage:StorageAdapter,raw:unknown){
 const batch=importBatch(raw),current=readImports(storage);
 if(current.receipts.includes(batch.id))return {store:current,added:0,updated:0,repeated:true};
 const incoming=new Map(batch.items.map(p=>[p.id,p])),existing=new Set(current.items.map(p=>p.id));
 const added=batch.items.filter(p=>!existing.has(p.id));
 const items=[...added,...current.items.map(p=>{const next=incoming.get(p.id);return next&&Date.parse(next.capturedAt)>=Date.parse(p.capturedAt)?{...next,...(!next.sheet&&p.sheet?{sheet:p.sheet,sourceUrl:p.sheet.url,seller:p.seller}:{}),...(next.sheet?{image:next.image||p.image,priceJpy:p.priceJpy}: {})}:p;})];
 if(items.length>MAX_IMPORTED)throw new Error('가져온 상품은 최대 500개까지 보관합니다. 일부 상품을 목록에서 뺀 뒤 다시 보내세요.');
 const store:ImportStore={version:1,items,receipts:[batch.id,...current.receipts].slice(0,100)};
 if(!storage.write(IMPORT_KEY,store))throw new Error('브라우저 저장에 실패했습니다. 상품은 확장 프로그램에 보관되어 있으니 공간을 확보한 뒤 다시 보내세요.');
 return {store,added:added.length,updated:batch.items.length-added.length,repeated:false};
}
