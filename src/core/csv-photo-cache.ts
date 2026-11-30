export const PUBLIC_PHOTO_ORIGIN='https://listing-images.example.chatgpt.site';
const KEY='pf.csv-photo-addresses.v1';
export type PhotoAddressCache={get:(hash:string)=>string|null;set:(hash:string,url:string)=>void;delete:(hash:string)=>void};
export function validCachedPhoto(hash:string,url:unknown):url is string{return /^[a-f0-9]{64}$/.test(hash)&&typeof url==='string'&&[`${PUBLIC_PHOTO_ORIGIN}/images/${hash}.png`,`${PUBLIC_PHOTO_ORIGIN}/images/${hash}.jpg`].includes(url);}
export function photoAddressCache(storage?:Storage):PhotoAddressCache{
 const read=():Record<string,string>=>{try{const value=JSON.parse(storage?.getItem(KEY)||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}};
 const write=(value:Record<string,string>)=>{try{storage?.setItem(KEY,JSON.stringify(Object.fromEntries(Object.entries(value).slice(-5000))));}catch{/* Cache is optional, original publication still works. */}};
 return {get:hash=>{const value=read()[hash];return validCachedPhoto(hash,value)?value:null;},set:(hash,url)=>{if(!validCachedPhoto(hash,url))return;const value=read();delete value[hash];value[hash]=url;write(value);},delete:hash=>{const value=read();delete value[hash];write(value);}};
}
export function browserPhotoAddressCache(){try{return photoAddressCache(globalThis.localStorage);}catch{return photoAddressCache();}}
export async function verifyPublishedPhoto(sha256:string,url:string,signal?:AbortSignal){
 if(!validCachedPhoto(sha256,url))return false;
 const controller=new AbortController(),abort=()=>controller.abort(),timeout=setTimeout(abort,35000);signal?.addEventListener('abort',abort,{once:true});
 try{if(signal?.aborted)throw new DOMException('취소되었습니다.','AbortError');const response=await fetch('/api/listing-images',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({sha256,type:url.endsWith('.png')?'image/png':'image/jpeg'}),signal:controller.signal});const value=await response.json();return response.ok&&value.exists===true&&value.sha256===sha256&&value.url===url;}catch{if(signal?.aborted)throw new DOMException('사진 내보내기가 취소되었습니다.','AbortError');return false;}finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);}
}
