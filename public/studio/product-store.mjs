import {partitionProductPhotos} from './photo-versions.mjs';
const DB='product-finder-photos-v1';
let connection;
export const PHOTO_LIMITS={count:100,bytes:4*1024*1024*1024,file:64*1024*1024};
export function assertPhotoStorageCapacity(existingBytes,incomingBytes){if(existingBytes+incomingBytes>PHOTO_LIMITS.bytes)throw Error('사진 보관함의 4GB 한도를 넘었습니다. 기존 사진은 유지됩니다. 결과를 파일로 저장해 주세요.');}
export const PHOTO_JOB_TTL=86400000;
export function validatePhotoJob(job,now=Date.now()){
 if(!job||typeof job.id!=='string'||!job.id||typeof job.productKey!=='string'||!job.productKey||!Array.isArray(job.photoIds)||job.photoIds.some(id=>typeof id!=='string'||!id)||new Set(job.photoIds).size!==job.photoIds.length||!Number.isFinite(job.createdAt)||job.createdAt>now||now-job.createdAt>=PHOTO_JOB_TTL)throw Error('편집 연결이 만료됐거나 올바르지 않습니다. Product Finder에서 다시 열어 주세요.');
 return job;
}
export function isPhotoJobMessage(event,{origin,source,job}){return !!job&&!!source&&event.origin===origin&&event.source===source&&event.data?.channel==='pf-studio-v1'&&event.data?.jobId===job.id&&event.data?.productKey===job.productKey;}
export function assignPhotoOrders(existing,photos,deselectIds=[]){
 const sameProduct=existing.filter(p=>p.productKey===photos[0]?.productKey),sources=new Map(sameProduct.map(p=>[p.id,p])),replaced=new Set(deselectIds);let next=sameProduct.reduce((n,p)=>Math.max(n,p.order+1),0);
 return photos.map(p=>{const parent=p.kind==='edited'&&replaced.has(p.parentId)?sources.get(p.parentId):null,ordered={...p,order:parent&&Number.isFinite(parent.order)?parent.order:next++};sources.set(p.id,ordered);return ordered;});
}
export function productPhotoKey(p){if(p.url){try{const u=new URL(p.url),host=u.hostname.replace(/^www\./,'');const id=u.pathname.match(/^\/(item|products)\/(\d+)\/?$/);if(id&&['buyma.com','kream.co.kr'].includes(host))return 'url:'+host+'/'+id[1]+'/'+id[2];u.hash='';return 'url:'+u.href;}catch{return 'url:'+p.url.replace(/#.*$/,'');}}return [p.brand,p.model,p.color,p.name].some(Boolean)?'manual:'+JSON.stringify([p.brand,p.model,p.color,p.name]):'';}
export function validatePhoto(p){if(!p||typeof p.id!=='string'||!p.id||typeof p.productKey!=='string'||!p.productKey||!(p.blob instanceof Blob)||!/^image\/(png|jpeg|webp)$/.test(p.blob.type)||!p.blob.size||p.blob.size>PHOTO_LIMITS.file||!Number.isInteger(p.width)||!Number.isInteger(p.height)||p.width<1||p.height<1||p.width*p.height>32000000)throw Error('사진 형식·해상도·용량을 확인해 주세요.');}
function database(){if(!connection)connection=new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{const db=r.result;db.createObjectStore('photos',{keyPath:'id'}).createIndex('productKey','productKey');db.createObjectStore('jobs',{keyPath:'id'});};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('다른 편집 탭을 닫고 다시 시도하세요.'));r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();connection=null;};resolve(r.result);};}).catch(e=>{connection=null;throw e;});return connection;}
export async function listProductPhotos(key){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('photos'),r=tx.objectStore('photos').index('productKey').getAll(key);tx.oncomplete=()=>resolve(r.result.sort((a,b)=>a.order-b.order||a.createdAt-b.createdAt));tx.onerror=tx.onabort=()=>reject(tx.error);});}
export async function addProductPhotos(photos,{deselectIds=[]}={}){for(const p of photos)validatePhoto(p);if(new Set(photos.map(p=>p.productKey)).size>1)throw Error('다른 상품 사진을 함께 저장할 수 없습니다.');const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('photos','readwrite'),s=tx.objectStore('photos'),r=s.getAll();let failure;r.onsuccess=()=>{try{const all=r.result,existing=new Set(all.map(p=>p.id)),fresh=photos.filter(p=>!existing.has(p.id));assertPhotoStorageCapacity(all.reduce((n,p)=>n+p.blob.size,0),fresh.reduce((n,p)=>n+p.blob.size,0));if(photos.length&&all.filter(p=>p.productKey===photos[0].productKey).length+fresh.length>PHOTO_LIMITS.count)throw Error('상품당 사진은 최대 100장입니다.');for(const p of all)if(deselectIds.includes(p.id)&&p.productKey===photos[0]?.productKey)s.put({...p,selected:false,...(fresh.some(edit=>edit.kind==='edited'&&edit.parentId===p.id)?{keepInCurrent:false}:{})});for(const p of assignPhotoOrders(all,fresh,deselectIds))s.add(p);}catch(e){failure=e;tx.abort();}};tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(failure||tx.error);});}
export async function updateProductPhotos(key,changes){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('photos','readwrite'),s=tx.objectStore('photos');for(const change of changes){const r=s.get(change.id);r.onsuccess=()=>{const p=r.result;if(p?.productKey===key)s.put({...p,...Object.fromEntries(Object.entries(change).filter(([k])=>['selected','order','hidden','keepInCurrent'].includes(k)))});};}tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);});}
export async function putPhotoJob(job){validatePhotoJob(job);const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('jobs','readwrite'),s=tx.objectStore('jobs'),r=s.getAll();r.onsuccess=()=>{for(const old of r.result)if(old.createdAt<=Date.now()-PHOTO_JOB_TTL)s.delete(old.id);s.put(job);};tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);});}
export async function getPhotoJob(id){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('jobs'),r=tx.objectStore('jobs').get(id);tx.oncomplete=()=>resolve(r.result);tx.onabort=tx.onerror=()=>reject(tx.error);});}
export async function makePhoto(blob,name,productKey,extra={}){if(!/^image\/(png|jpeg|webp)$/.test(blob.type)||blob.size>PHOTO_LIMITS.file)throw Error('64MB 이하 JPG·PNG·WebP 사진을 선택하세요.');const bitmap=await createImageBitmap(blob);try{const p={id:crypto.randomUUID(),productKey,name:name.slice(0,180),blob,width:bitmap.width,height:bitmap.height,createdAt:Date.now(),order:0,kind:'original',selected:true,hidden:false,...extra};validatePhoto(p);return p;}finally{bitmap.close();}}
// A cover is an additional presentation image: retain the previous representative
// as the next selected photo, including its visibility despite the edit lineage.
export function planProductCover(existing,photo,expectedId){
 const own=existing.filter(p=>p.productKey===photo.productKey),selected=partitionProductPhotos(own).current.filter(p=>p.selected).sort((a,b)=>a.order-b.order||a.createdAt-b.createdAt),previous=selected[0];
 if(!previous||previous.id!==expectedId||photo.parentId!==expectedId)throw Error('대표사진이 변경되었습니다. 다시 미리보세요.');
 if(existing.some(p=>p.id===photo.id))throw Error('이미 저장한 표지입니다.');
 if(selected.length>=19)throw Error('등록 사진이 이미 19장입니다. 기존 사진을 보존하기 위해 표지 저장을 보류했습니다.');
 return {previous:{...previous,keepInCurrent:true},cover:{...photo,order:previous.order-1,selected:true,hidden:false}};
}
export async function saveProductCover(photo,expectedId){
 validatePhoto(photo);const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('photos','readwrite'),s=tx.objectStore('photos'),r=s.getAll();let failure;
 r.onsuccess=()=>{try{const all=r.result;if(all.filter(p=>p.productKey===photo.productKey).length>=PHOTO_LIMITS.count)throw Error('상품당 사진은 최대 100장입니다.');assertPhotoStorageCapacity(all.reduce((n,p)=>n+p.blob.size,0),photo.blob.size);const plan=planProductCover(all,photo,expectedId);s.put(plan.previous);s.add(plan.cover);}catch(e){failure=e;tx.abort();}};tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(failure||tx.error);});
}
export function planProductCoverReplacement(existing,photo,expectedId){
 const own=existing.filter(p=>p.productKey===photo.productKey),selected=partitionProductPhotos(own).current.filter(p=>p.selected).sort((a,b)=>a.order-b.order||a.createdAt-b.createdAt),previous=selected[0];
 if(!previous||previous.id!==expectedId||previous.coverVersion!=='brand-cover-v1'||photo.coverVersion!=='brand-cover-v1'||photo.parentId!==expectedId)throw Error('교체할 자동 제작 표지가 변경되었습니다. 다시 미리보세요.');
 if(existing.some(p=>p.id===photo.id))throw Error('이미 저장한 표지입니다.');
 return {previous:{...previous,selected:false,hidden:true,keepInCurrent:false},cover:{...photo,order:previous.order,selected:true,hidden:false},remainingIds:selected.slice(1).map(p=>p.id)};
}
export async function replaceProductCover(photo,expectedId){
 validatePhoto(photo);const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('photos','readwrite'),s=tx.objectStore('photos'),r=s.getAll();let failure;
 r.onsuccess=()=>{try{const all=r.result;if(all.filter(p=>p.productKey===photo.productKey).length>=PHOTO_LIMITS.count)throw Error('상품당 사진은 최대 100장입니다.');assertPhotoStorageCapacity(all.reduce((n,p)=>n+p.blob.size,0),photo.blob.size);const plan=planProductCoverReplacement(all,photo,expectedId);s.put(plan.previous);s.add(plan.cover);}catch(e){failure=e;tx.abort();}};tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(failure||tx.error);});
}
export function photoError(e){return e?.name==='QuotaExceededError'?'브라우저 저장 공간이 부족합니다. 기존 사진은 유지됩니다. 결과를 파일로 저장해 주세요.':e?.message||'사진을 저장하지 못했습니다. 다시 시도하세요.';}
