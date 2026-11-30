import {normalizeWebPhotoSource,webImageURL} from './web-photo-source.mjs';
function imageRoute(value){
 const origin=globalThis.location?.origin||'https://product-finder.invalid';let url;
 try{url=new URL(value,origin);}catch{throw Error('사진의 다운로드 경로가 올바르지 않습니다.');}
 if(url.origin!==origin||url.pathname!=='/api/studio/web-photos'||url.username||url.password||url.hash||url.searchParams.getAll('image').length!==1||[...url.searchParams.keys()].some(key=>key!=='image')||!webImageURL(url.searchParams.get('image')))throw Error('사진의 다운로드 경로가 올바르지 않습니다.');
 return url.pathname+url.search;
}
export async function readWebPhotos(value,{signal,fetcher=fetch}={}){
 const source=normalizeWebPhotoSource(value),timer=AbortSignal.timeout(45000),combined=signal?AbortSignal.any([signal,timer]):timer;
 const response=await fetcher('/api/studio/web-photos?url='+encodeURIComponent(source.url),{credentials:'same-origin',redirect:'error',signal:combined});
 const max=3*1024*1024;if(Number(response.headers.get('content-length'))>max){await response.body?.cancel();throw Error('사진 목록이 너무 큽니다.');}
 const reader=response.body?.getReader();if(!reader)throw Error('사진 목록 응답이 비어 있습니다.');const chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error('사진 목록이 너무 큽니다.');chunks.push(value);}}finally{await reader.cancel();}
 let data;try{data=JSON.parse(await new Blob(chunks).text());}catch{throw Error('사진 목록 응답을 읽지 못했습니다. 잠시 후 다시 시도하세요.');}
 if(!response.ok)throw Error(typeof data.error==='string'?data.error:'공개 페이지의 사진을 읽지 못했습니다.');
 if(data.kind!=='web'||data.post!==source.url||!Array.isArray(data.photos)||!data.photos.length||data.photos.length>100||!/^web-[a-zA-Z0-9_-]{1,100}$/.test(data.downloadId||''))throw Error('사진 목록 형식이 올바르지 않습니다.');
 return {...data,photos:data.photos.map((photo,index)=>{const src=imageRoute(photo.src),previewSrc=imageRoute(photo.previewSrc||photo.src);const sourceUrl=webImageURL(photo.sourceUrl);if(!sourceUrl||sourceUrl!==new URL(src,'https://product-finder.invalid').searchParams.get('image'))throw Error('사진의 원본 출처가 일치하지 않습니다.');return {...photo,index,src,previewSrc,sourceUrl};})};
}
