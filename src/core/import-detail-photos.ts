import type {Product} from './types';
import {buymaUrl} from './buyma-import';
// @ts-ignore Shared browser modules also used by the embedded editor.
import {readPublicPost} from '../../public/studio/kream-reader.mjs';
// @ts-ignore Shared CDN allowlist; do not broaden it for batch imports.
import {imageURL} from '../../public/studio/kream-source.mjs';
// @ts-ignore Shared IndexedDB store preserves originals and appends new records.
import {productPhotoKey,listProductPhotos,makePhoto,addProductPhotos,photoError} from '../../public/studio/product-store.mjs';

export const IMPORT_DETAIL_PHOTO_LIMIT=40;
const LIST_TIMEOUT=45_000,IMAGE_TIMEOUT=25_000,COLLECTION_TIMEOUT=180_000,IMAGE_BYTES=20*1024*1024;
export type ImportDetailPhotoResult={saved:number;existing:number;failed:number;total:number;warnings:string[];gallerySourceUrls?:string[]};
export type ImportDetailPhotoRecord={id:string;productKey:string;blob:Blob;kind:string;sourceUrl?:string;[key:string]:unknown};
type PhotoExtra={id:string;kind:'original';sourceUrl:string;sourceGroup:'gallery'};
export type ImportDetailPhotoDependencies={
 readPublicPost?:(url:string,options:{mode:'detail';signal:AbortSignal;fetcher:typeof fetch})=>Promise<unknown>;
 fetcher?:typeof fetch;
 listProductPhotos?:(key:string)=>Promise<ImportDetailPhotoRecord[]>;
 makePhoto?:(blob:Blob,name:string,key:string,extra:PhotoExtra)=>Promise<ImportDetailPhotoRecord>;
 addProductPhotos?:(photos:ImportDetailPhotoRecord[])=>Promise<void>;
 signal?:AbortSignal;
 isCurrent?:()=>boolean;
 origin?:string;
};
type Candidate={sourceUrl:string;group:'gallery';error?:string};
const queues=new Map<string,Promise<void>>();
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);

function detailUrl(value:unknown){
 if(typeof value!=='string')throw Error('KREAM 상품 상세 주소를 확인하세요.');
 let url:URL;try{url=new URL(value.trim());}catch{throw Error('KREAM 상품 상세 주소를 확인하세요.');}
 const id=url.pathname.match(/^\/products\/([1-9]\d{0,11})\/?$/)?.[1];
 if(url.protocol!=='https:'||!['kream.co.kr','www.kream.co.kr'].includes(url.hostname)||url.port||url.username||url.password||!id)throw Error('https://kream.co.kr/products/상품번호 형식의 상세 주소만 지원합니다.');
 return {id,url:'https://kream.co.kr/products/'+id};
}
function originalUrl(value:unknown):string{
 if(typeof value!=='string'||!imageURL(value))throw Error('허용된 KREAM 원본 이미지 주소가 아닙니다.');
 const url=new URL(value);url.hash='';url.searchParams.delete('type');url.searchParams.sort();return url.href;
}
function candidateSource(value:unknown,origin:string){
 if(typeof value!=='string')throw Error('상세 사진 주소가 없습니다.');
 const proxy=new URL(value,origin);
 if(proxy.origin!==origin||proxy.pathname!=='/api/studio/kream'||proxy.username||proxy.password||proxy.hash||proxy.searchParams.getAll('image').length!==1||[...proxy.searchParams.keys()].some(key=>key!=='image'))throw Error('상세 사진의 다운로드 경로가 올바르지 않습니다.');
 return originalUrl(proxy.searchParams.get('image'));
}
function abortError(){return new DOMException('사진 수집을 중단했습니다. 저장한 사진은 유지됩니다.','AbortError');}
async function timed<T>(run:(signal:AbortSignal)=>Promise<T>,milliseconds:number,external?:AbortSignal):Promise<T>{
 if(external?.aborted)throw abortError();
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,stop=()=>{};
 const timeout=new Promise<never>((_,reject)=>{
  stop=()=>{controller.abort();reject(abortError());};
  timer=setTimeout(()=>{controller.abort();reject(Error('사진 요청 시간이 초과됐습니다. 다시 수집하면 저장하지 못한 사진만 재시도합니다.'));},Math.max(1,milliseconds));
  external?.addEventListener('abort',stop,{once:true});
 });
 try{return await Promise.race([run(controller.signal),timeout]);}
 finally{clearTimeout(timer);external?.removeEventListener('abort',stop);}
}
async function imageBlob(src:string,fetcher:typeof fetch,signal:AbortSignal){
 const response=await fetcher(src,{signal,redirect:'error',credentials:'same-origin',headers:{Accept:'image/png,image/jpeg,image/webp'}});
 if(!response.ok){await response.body?.cancel();throw Error(`사진 서버 응답 오류 (${response.status})`);}
 const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 if(!/^image\/(png|jpeg|webp)$/.test(type)){await response.body?.cancel();throw Error('JPG·PNG·WebP 원본 사진 응답이 아닙니다.');}
 if(Number(response.headers.get('content-length'))>IMAGE_BYTES){await response.body?.cancel();throw Error('원격 사진은 20MB 이하만 가져올 수 있습니다.');}
 const reader=response.body?.getReader();if(!reader)throw Error('빈 사진 응답입니다.');
 const chunks:Uint8Array<ArrayBuffer>[]= [];let length=0;
 try{while(true){if(signal.aborted)throw abortError();const next=await reader.read();if(next.done)break;length+=next.value.length;if(length>IMAGE_BYTES)throw Error('사진이 20MB를 넘었습니다.');chunks.push(new Uint8Array(next.value));}}
 catch(error){await reader.cancel();throw error;}
 if(!length)throw Error('빈 사진 응답입니다.');
 return new Blob(chunks,{type});
}
async function originalId(key:string,sourceUrl:string){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key+'\n'+sourceUrl));
 return 'import-detail:'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}

/** Only product gallery images are imported. Description/style images never become automatic listing photos. */
export async function collectImportDetailPhotos(product:Product,kreamUrl:string,dependencies:ImportDetailPhotoDependencies={}):Promise<ImportDetailPhotoResult>{
 const source=detailUrl(kreamUrl);
 let productUrl:string;
 try{productUrl=buymaUrl(product.url);}catch{
  productUrl=detailUrl(product.url).url;
  if(productUrl!==source.url)throw Error('색상 상품과 사진의 KREAM 상품 번호가 다릅니다.');
 }
 const key:string=productPhotoKey({...product,url:productUrl});
 const task=async()=>{
  if(dependencies.signal?.aborted||dependencies.isCurrent?.()===false)throw abortError();
  const read=dependencies.readPublicPost??readPublicPost,fetcher=dependencies.fetcher??fetch,list=dependencies.listProductPhotos??listProductPhotos,make=dependencies.makePhoto??makePhoto,add=dependencies.addProductPhotos??addProductPhotos;
  const origin=new URL(dependencies.origin??(typeof location==='undefined'?'https://product-finder.invalid':location.origin)).origin;
  const started=Date.now(),result:ImportDetailPhotoResult={saved:0,existing:0,failed:0,total:0,warnings:[]};
  let stored:ImportDetailPhotoRecord[];
  try{stored=await list(key);}catch(error){throw Error('사진 보관함을 읽지 못해 상세 사진 수집을 시작하지 않았습니다. '+photoError(error));}
  const known=new Set<string>();
  for(const photo of stored)if(photo.productKey===key&&photo.kind==='original'&&photo.sourceUrl){try{known.add(originalUrl(photo.sourceUrl));}catch{/* An unrelated original is preserved. */}}
  let response:unknown;
  try{response=await timed(signal=>read(source.url,{mode:'detail',signal,fetcher}),LIST_TIMEOUT,dependencies.signal);}
  catch(error){throw Error('KREAM 상세 사진 목록을 가져오지 못했습니다. '+photoError(error));}
  if(!object(response)||response.kind!=='detail'||!Array.isArray(response.photos))throw Error('KREAM 상품 상세 사진 응답이 아닙니다. 스타일 사진은 저장하지 않았습니다.');
  if(detailUrl(response.post).url!==source.url||(response.downloadId!==undefined&&response.downloadId!=='detail-'+source.id))throw Error('요청한 KREAM 상품과 상세 사진 목록의 상품 번호가 다릅니다. 사진을 저장하지 않았습니다.');
  const candidates:Candidate[]=[],seen=new Set<string>();let ignored=0;
  for(const raw of response.photos){
   if(!object(raw)||raw.group!=='gallery'){ignored++;continue;}
   const group=raw.group as Candidate['group'];let sourceUrl='',error:string|undefined;
   try{sourceUrl=candidateSource(raw.src,origin);}catch(e){error=photoError(e);}
   const identity=sourceUrl||'invalid:'+String(raw.src);if(seen.has(identity))continue;seen.add(identity);candidates.push({sourceUrl,group,error});
  }
  if(!candidates.length)throw Error('이 상품에서 저장할 상품 갤러리 사진을 찾지 못했습니다. 상세설명·스타일 사진은 자동으로 가져오지 않습니다.');
  if(ignored)result.warnings.push(`상세설명·스타일 등 상품 갤러리 밖의 항목 ${ignored}개는 제외했습니다.`);
  if(response.partial===true)result.warnings.push('상세 사진 목록이 일부만 반환됐습니다. 공개 상세페이지를 확인하세요.');
  if(candidates.length>IMPORT_DETAIL_PHOTO_LIMIT)result.warnings.push(`상세 사진 ${candidates.length}장 중 앞 ${IMPORT_DETAIL_PHOTO_LIMIT}장까지만 확인했습니다.`);
  const selected=candidates.slice(0,IMPORT_DETAIL_PHOTO_LIMIT);result.total=selected.length;
  result.gallerySourceUrls=selected.filter(photo=>!photo.error).map(photo=>photo.sourceUrl);
  for(let index=0;index<selected.length;index++){
   const photo=selected[index];
   if(photo.error){result.failed++;result.warnings.push(`상세 사진 ${index+1}: ${photo.error}`);continue;}
   if(known.has(photo.sourceUrl)){result.existing++;continue;}
   const remaining=COLLECTION_TIMEOUT-(Date.now()-started);
   if(dependencies.signal?.aborted||dependencies.isCurrent?.()===false||remaining<=0){for(const pending of selected.slice(index)){if(!pending.error&&known.has(pending.sourceUrl))result.existing++;else result.failed++;}result.warnings.push('사진 수집이 중단되거나 제한 시간을 넘었습니다. 저장한 사진은 유지되며 나머지는 다시 수집할 수 있습니다.');break;}
   try{
    const blob=await timed(signal=>imageBlob('/api/studio/kream?image='+encodeURIComponent(photo.sourceUrl),fetcher,signal),Math.min(IMAGE_TIMEOUT,remaining),dependencies.signal);
    const id=await originalId(key,photo.sourceUrl),extension=blob.type==='image/jpeg'?'jpg':blob.type.split('/')[1];
    const record:ImportDetailPhotoRecord=await make(blob,`kream-${source.id}-${photo.group}-${String(index+1).padStart(2,'0')}.${extension}`,key,{id,kind:'original',sourceUrl:photo.sourceUrl,sourceGroup:'gallery'});
    if(record.id!==id||record.productKey!==key||record.kind!=='original'||record.sourceUrl!==photo.sourceUrl||record.blob!==blob)throw Error('원본 사진의 상품 연결을 확인하지 못했습니다. 저장하지 않았습니다.');
    if(dependencies.signal?.aborted||dependencies.isCurrent?.()===false)throw abortError();
    // Await the real transaction; a storage timeout could otherwise report failure after a later commit.
    await add([record]);known.add(photo.sourceUrl);result.saved++;
   }catch(error){result.failed++;result.warnings.push(`상세 사진 ${index+1}: ${photoError(error)}`);}
  }
  return result;
 };
 // Repeated imports for one BUYMA product are serialized; other products retain independent stores.
 const previous=queues.get(key)??Promise.resolve(),run=previous.then(task,task),settled=run.then(()=>{},()=>{});
 queues.set(key,settled);void settled.then(()=>{if(queues.get(key)===settled)queues.delete(key);});
 return run;
}
