import {browserPhotoAddressCache,verifyPublishedPhoto,type PhotoAddressCache} from './csv-photo-cache';
// @ts-ignore Shared experiment switches.
import {isExperimentEnabled} from '../../public/studio/experimental.mjs';
import {BUYMA_PRODUCT_IMAGE_LIMIT,isPublicCsvImageUrl} from './buyma-csv';
import type {Product} from './types';
// @ts-ignore Shared browser module, also used by the product photo library.
import {productPhotoKey,listProductPhotos} from '../../public/studio/product-store.mjs';
// @ts-ignore Shared version filter also used by the photo library.
import {partitionProductPhotos} from '../../public/studio/photo-versions.mjs';

export const CSV_IMAGE_MAX_BYTES=10*1024*1024;
export type CsvExportPhoto={id:string;productKey:string;blob:Blob;selected:boolean;hidden:boolean;order:number;createdAt?:number;kind?:string;sourceUrl?:string;parentId?:string;keepInCurrent?:boolean};
export type CsvPhotoRequest={managementNumber:string;product:Product;label:string};
export type CsvPhotoProgress={total:number;completed:number;productIndex:number;productCount:number;label:string;photoIndex:number;photoCount:number};
type PublishedPhoto={url:string;sha256:string};
type Options={reusePublished?:boolean;cache?:PhotoAddressCache;verifyPublished?:(hash:string,url:string,signal?:AbortSignal)=>Promise<boolean>;signal?:AbortSignal;onProgress?:(progress:CsvPhotoProgress)=>void;readPhotos?:(key:string)=>Promise<CsvExportPhoto[]>;publish?:(blob:Blob,signal?:AbortSignal)=>Promise<PublishedPhoto>;convertWebp?:(blob:Blob)=>Promise<Blob>};
const cancelled=(signal?:AbortSignal)=>{if(signal?.aborted)throw new DOMException('사진 내보내기가 취소되었습니다.','AbortError');};
export const csvPhotoProgressText=(p:CsvPhotoProgress)=>`상품 ${p.productIndex}/${p.productCount} · ${p.label} · 사진 ${p.photoIndex}/${p.photoCount} 준비 중 (전체 ${p.completed}/${p.total}장 완료)`;
export async function imageSha256(blob:Blob){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');}
async function validateImage(blob:Blob,allowWebp:boolean){
 if(!(blob instanceof Blob)||!blob.size||blob.size>CSV_IMAGE_MAX_BYTES)throw Error('사진은 한 장당 10MB 이하이어야 합니다. 이미지 편집에서 용량을 줄여 주세요.');
 const b=new Uint8Array(await blob.slice(0,16).arrayBuffer());
 const png=b.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n),jpg=b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255;
 const webp=b.length>=12&&String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP';
 if(!((blob.type==='image/png'&&png)||(blob.type==='image/jpeg'&&jpg)||(allowWebp&&blob.type==='image/webp'&&webp)))throw Error('사진 파일의 실제 형식과 확장 정보가 일치하지 않습니다. JPG·PNG·WebP 이미지를 다시 저장해 주세요.');
}
async function webpToPng(blob:Blob):Promise<Blob>{
 const image=await createImageBitmap(blob);
 try{
  if(image.width*image.height>32000000)throw Error('사진 해상도가 너무 큽니다. 이미지 편집에서 크기를 줄여 주세요.');
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
  const context=canvas.getContext('2d');if(!context)throw Error('이미지 변환을 시작하지 못했습니다.');context.drawImage(image,0,0);
  return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('WebP 사진을 PNG로 변환하지 못했습니다.')),'image/png'));
 }finally{image.close();}
}
export async function publishCsvPhoto(blob:Blob,signal?:AbortSignal):Promise<PublishedPhoto>{
 const controller=new AbortController(),abort=()=>controller.abort(),timeout=setTimeout(()=>controller.abort(),90000);signal?.addEventListener('abort',abort,{once:true});
 try{
  cancelled(signal);
  const response=await fetch('/api/listing-images',{method:'POST',headers:{'Content-Type':blob.type},body:blob,credentials:'same-origin',signal:controller.signal});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw Error(typeof data?.error==='string'?data.error.slice(0,300):typeof data?.message==='string'?data.message.slice(0,300):`사진 공개 저장에 실패했습니다 (${response.status}). 로그인과 연결 상태를 확인하세요.`);
  if(!data||!isPublicCsvImageUrl(data.url)||typeof data.sha256!=='string'||!/^[a-f0-9]{64}$/.test(data.sha256))throw Error('사진 저장 주소를 확인하지 못해 CSV 다운로드를 중단했습니다.');
  return {url:data.url,sha256:data.sha256};
 }catch(error){if(signal?.aborted)cancelled(signal);if(controller.signal.aborted)throw Error('사진 저장 응답 시간이 초과됐습니다. 다시 다운로드하면 이미 저장된 사진은 중복 저장되지 않습니다.');throw error;}
 finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);}
}
export async function prepareCsvPhotoExports(requests:CsvPhotoRequest[],options:Options={}){
 const reuse=options.reusePublished??isExperimentEnabled('photoExportCache'),cache=options.cache??browserPhotoAddressCache(),verified=new Map<string,PublishedPhoto>();let reused=0;
 const snapshot=structuredClone(requests),seen=new Set<string>(),read=options.readPhotos??listProductPhotos,publish=options.publish??publishCsvPhoto;
 const groups:{request:CsvPhotoRequest;photos:CsvExportPhoto[]}[]=[];
 for(const request of snapshot){
  cancelled(options.signal);const id=request.managementNumber.trim(),key=productPhotoKey(request.product);
  if(!id||seen.has(id))throw Error('사진을 연결할 상품관리번호가 없거나 중복입니다.');seen.add(id);
  if(!key)throw Error(`${request.label}: 사진을 연결할 상품 정보가 없습니다.`);
  const stored=await read(key) as CsvExportPhoto[];cancelled(options.signal);
  if(stored.some(photo=>photo.productKey!==key))throw Error(`${request.label}: 다른 상품의 사진이 조회되어 내보내기를 중단했습니다.`);
  const current=partitionProductPhotos(stored).current as CsvExportPhoto[];
  const photos=current.filter(photo=>photo.selected).sort((a,b)=>a.order-b.order||(a.createdAt??0)-(b.createdAt??0));
  if(photos.length>BUYMA_PRODUCT_IMAGE_LIMIT)throw Error(`${request.label}: 사진 ${photos.length}장이 선택되어 있습니다. 안내 이미지 1장을 포함하려면 상품 사진을 19장 이하로 선택하세요.`);
  for(const photo of photos){try{await validateImage(photo.blob,true);}catch(error){throw Error(`${request.label}: ${(error as Error).message}`);}}
  groups.push({request:{...request,managementNumber:id},photos});
 }
 const total=groups.reduce((sum,group)=>sum+group.photos.length,0),imageUrlsByManagementNumber=new Map<string,string[]>(),emptyProducts:string[]=[];let completed=0;
 for(const [groupIndex,{request,photos}] of groups.entries()){
  const urls:string[]=[];if(!photos.length)emptyProducts.push(request.label);
  for(const [index,photo] of photos.entries()){
   cancelled(options.signal);options.onProgress?.({total,completed,productIndex:groupIndex+1,productCount:groups.length,label:request.label,photoIndex:index+1,photoCount:photos.length});
   try{
    // Always publish the selected Blob; an edited photo's sourceUrl points to its original.
    const blob=photo.blob.type==='image/webp'?await (options.convertWebp??webpToPng)(photo.blob):photo.blob;
    await validateImage(blob,false);cancelled(options.signal);
    const sha256=await imageSha256(blob);let published:PublishedPhoto|undefined;
    if(reuse){
     published=verified.get(sha256);const cached=cache.get(sha256);
     if(!published&&cached){let exists=false;try{exists=await (options.verifyPublished??verifyPublishedPhoto)(sha256,cached,options.signal);}catch{cancelled(options.signal);}cancelled(options.signal);if(exists)published={url:cached,sha256};else cache.delete(sha256);}
     if(published)reused++;
    }
    if(!published)published=await publish(blob,options.signal);cancelled(options.signal);
    if(!isPublicCsvImageUrl(published.url)||published.sha256!==sha256)throw Error('저장된 사진과 선택한 사진의 내용이 일치하지 않습니다.');
    if(reuse){cache.set(sha256,published.url);verified.set(sha256,published);}
    urls.push(published.url);completed++;
   }catch(error){if(options.signal?.aborted)cancelled(options.signal);throw Error(`${request.label} · ${index+1}번 사진: ${(error as Error).message} CSV는 다운로드하지 않았습니다.`);}
  }
  imageUrlsByManagementNumber.set(request.managementNumber,urls);
 }
 return {imageUrlsByManagementNumber,total,emptyProducts,reused};
}
