import type {Product} from './types';
import {clampCrop,safeImageUrl,type Crop,type ProductImage} from './research';
// @ts-ignore Shared local photo store also used by the embedded editor.
import {productPhotoKey,listProductPhotos,makePhoto,addProductPhotos} from '../../public/studio/product-store.mjs';

const FILE_BYTES=20*1024*1024,TOTAL_BYTES=256*1024*1024,TIMEOUT=30_000;
export type ResearchImageFile={name:string;blob:Blob;originalBlob:Blob;image:ProductImage};
type StoredPhoto={id:string;productKey:string;kind:string;sourceUrl?:string;blob:Blob;[key:string]:unknown};
type PrepareOptions={signal?:AbortSignal;onProgress?:(completed:number,total:number)=>void;fetcher?:typeof fetch;cropImage?:(blob:Blob,crop:Crop)=>Promise<Blob>};
type StoreDependencies={list?:(key:string)=>Promise<StoredPhoto[]>;make?:(blob:Blob,name:string,key:string,extra:Record<string,unknown>)=>Promise<StoredPhoto>;add?:(photos:StoredPhoto[])=>Promise<unknown>};
function check(signal?:AbortSignal){if(signal?.aborted)throw new DOMException('사진 작업을 취소했습니다.','AbortError');}
const extension=(blob:Blob)=>blob.type==='image/jpeg'?'jpg':blob.type.split('/')[1];
const source=(image:ProductImage)=>safeImageUrl(image.originalUrl||image.thumbnailUrl);

async function croppedBlob(blob:Blob,crop:Crop){
 const bitmap=await createImageBitmap(blob);
 try{
  if(bitmap.width*bitmap.height>32_000_000)throw Error('사진 해상도는 3,200만 화소 이하만 지원합니다.');
  const c=clampCrop(crop),x=Math.floor(bitmap.width*c.x/100),y=Math.floor(bitmap.height*c.y/100);
  const width=Math.max(1,Math.min(bitmap.width-x,Math.round(bitmap.width*c.width/100))),height=Math.max(1,Math.min(bitmap.height-y,Math.round(bitmap.height*c.height/100)));
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d');if(!context)throw Error('사진 자르기를 준비하지 못했습니다.');
  context.drawImage(bitmap,x,y,width,height,0,0,width,height);
  return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('자른 사진을 만들지 못했습니다.')),'image/png'));
 }finally{bitmap.close();}
}
async function fetchImage(url:string,fetcher:typeof fetch,external?:AbortSignal){
 check(external);const controller=new AbortController(),stop=()=>controller.abort();
 external?.addEventListener('abort',stop,{once:true});const timer=setTimeout(stop,TIMEOUT);
 try{
  const response=await fetcher('/api/studio/image?url='+encodeURIComponent(url),{signal:controller.signal,credentials:'same-origin',redirect:'error'});
  if(!response.ok){await response.body?.cancel();throw Error(`원본 사진을 가져오지 못했습니다 (${response.status}).`);}
  const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!/^image\/(png|jpeg|webp)$/.test(type)){await response.body?.cancel();throw Error('JPG·PNG·WebP 사진만 지원합니다.');}
  if(Number(response.headers.get('content-length'))>FILE_BYTES){await response.body?.cancel();throw Error('사진은 한 장당 20MB 이하만 지원합니다.');}
  const reader=response.body?.getReader();if(!reader)throw Error('빈 사진 응답입니다.');
  const chunks:Uint8Array<ArrayBuffer>[]=[];let size=0;
  try{while(true){check(external);const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>FILE_BYTES)throw Error('사진은 한 장당 20MB 이하만 지원합니다.');chunks.push(new Uint8Array(part.value));}}
  catch(error){await reader.cancel();throw error;}
  if(!size)throw Error('빈 사진 응답입니다.');return new Blob(chunks,{type});
 }catch(error){check(external);if(controller.signal.aborted)throw Error('사진 요청 시간이 초과됐습니다. 다시 시도하세요.');throw error;}
 finally{clearTimeout(timer);external?.removeEventListener('abort',stop);}
}

/** The caller supplies the exact checked rows, already ordered across gallery pages. */
export async function prepareResearchImages(images:ProductImage[],options:PrepareOptions={}){
 const files:ResearchImageFile[]=[],failures:string[]=[],seen=new Set<string>();let bytes=0;
 for(let index=0;index<images.length;index++){
  check(options.signal);const image=images[index];
  try{
   if(seen.has(image.id))continue;seen.add(image.id);
   const url=source(image);if(!url)throw Error('이미지 주소를 확인하세요.');
   const originalBlob=await fetchImage(url,options.fetcher??fetch,options.signal);check(options.signal);
   const blob=image.crop?await (options.cropImage??croppedBlob)(originalBlob,clampCrop(image.crop)):originalBlob;check(options.signal);
   if(bytes+originalBlob.size+(blob===originalBlob?0:blob.size)>TOTAL_BYTES)throw Error('선택한 사진의 합계가 256MB를 넘었습니다. 나누어 선택하세요.');
   bytes+=originalBlob.size+(blob===originalBlob?0:blob.size);
   files.push({name:`${String(index+1).padStart(2,'0')}-${image.type}-${image.order}${image.crop?'-crop':''}.${extension(blob)}`,blob,originalBlob,image});
  }catch(error){check(options.signal);failures.push(`이미지 ${image.order}: ${error instanceof Error?error.message:'사진 처리 실패'}`);}
  finally{options.onProgress?.(index+1,images.length);}
 }
 return {files,failures};
}

async function stableId(key:string,identity:string){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key+'\n'+identity));return 'research:'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');}
const queues=new Map<string,Promise<unknown>>();
/** Store originals locally, then return ONLY requested IDs. Existing user edits and flags are never overwritten. */
export async function storeResearchImages(product:Product,files:ResearchImageFile[],signal?:AbortSignal,dependencies:StoreDependencies={}):Promise<string[]>{
 const key:string=productPhotoKey(product);if(!key)throw Error('상품명 또는 상품 URL을 먼저 확인하세요.');
 const run=async()=>{
  check(signal);const list=dependencies.list??listProductPhotos,add=dependencies.add??addProductPhotos;
  const make:NonNullable<StoreDependencies['make']>=dependencies.make??makePhoto;
  const stored:StoredPhoto[]=await list(key),pending:StoredPhoto[]=[],ids:string[]=[];check(signal);
  for(const file of files){
   check(signal);const url=source(file.image);if(!url)throw Error('이미지 주소를 확인하세요.');
   let original=[...stored,...pending].find(p=>p.productKey===key&&p.kind==='original'&&p.sourceUrl===url);
   if(!original){original=await make(file.originalBlob,file.name.replace(/(?:-crop)?\.[^.]+$/,'-original.'+extension(file.originalBlob)),key,{id:await stableId(key,url),kind:'original',sourceUrl:url,selected:!file.image.crop});pending.push(original);}
   let id=original.id;
   if(file.image.crop){
    id=await stableId(key,url+'\n'+JSON.stringify(clampCrop(file.image.crop)));
    if(![...stored,...pending].some(p=>p.id===id&&p.productKey===key))pending.push(await make(file.blob,file.name,key,{id,kind:'edited',parentId:original.id,sourceUrl:url}));
   }
   if(!ids.includes(id))ids.push(id);
  }
  check(signal);if(pending.length)await add(pending);check(signal);return ids;
 };
 const previous=queues.get(key)??Promise.resolve(),result=previous.then(run,run);queues.set(key,result);
 void result.finally(()=>{if(queues.get(key)===result)queues.delete(key);}).catch(()=>{});return result;
}
