import {styleURL,parsePhotos,parseStyleList,parseProductDetail} from './kream-source.mjs';
import {readWebPhotos} from './web-photo-reader.mjs';
const cache=new Map();
let retryAt=0;
export async function readPublicPost(value,{signal,fetcher=fetch,mode='auto'}={}){
 let host='';try{host=new URL(String(value).trim()).hostname;}catch{}
 if(!['kream.co.kr','www.kream.co.kr'].includes(host))return readWebPhotos(value,{signal,fetcher});
 let source=styleURL(value);
 const productId=source.productId||source.id;
 if(productId&&mode==='style')source=styleURL(source.styleUrl||(source.kind==='product'?source.url:`https://kream.co.kr/social/products/${productId}?sort=featured`));
 if(productId&&mode==='detail')source=styleURL(`https://kream.co.kr/products/${productId}`);
 const post=source.url;
 const cached=cache.get(post);
 if(fetcher===fetch && cached?.until>Date.now())return cached.data;
 if(retryAt>Date.now())throw Error('요청이 많아요. 잠시 기다린 후 다시 시도해 주세요.');
 let response;try{response=await fetcher(`https://r.jina.ai/${post}`,{credentials:'omit',redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(45000)]):AbortSignal.timeout(45000),headers:{'X-Respond-With':'html'}});}catch(e){if(signal?.aborted)throw e;throw Error(e.name==='TimeoutError'?'사진 목록 응답이 늦어지고 있어요. 사진 찾기를 다시 눌러 주세요.':'사진 목록 서비스에 연결하지 못했어요. 연결 상태를 확인하고 사진 찾기를 다시 눌러 주세요.');}
 if(!response.ok){await response.body?.cancel();if(response.status===429){const wait=Number(response.headers.get('retry-after'));retryAt=Date.now()+Math.max(60,Number.isFinite(wait)?wait:60)*1000;}throw Error(response.status===429?'요청이 많아요. 잠시 기다린 후 다시 시도해 주세요.':'공개 게시물의 사진 목록을 읽지 못했어요. URL을 확인하고 다시 시도해 주세요.');}
 const max=3*1024*1024;
 if(Number(response.headers.get('content-length'))>max){await response.body?.cancel();throw Error('게시물 내용이 너무 큽니다.');}
 const reader=response.body.getReader(),parts=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error('게시물 내용이 너무 큽니다.');parts.push(value);}}catch(e){await reader.cancel();throw e;}
 const html=await new Blob(parts).text(),parsed=source.kind==='product'?parseStyleList(html,source.id):source.kind==='detail'?parseProductDetail(html,source.id):parsePhotos(html);
 const data={...parsed,kind:source.kind,post,downloadId:source.id?`${source.kind==='detail'?'detail':'product'}-${source.id}`:post.split('/').pop(),photos:parsed.photos.map(({url,...p})=>{const preview=new URL(url);preview.searchParams.set('type','m');return {...p,src:`/api/studio/kream?image=${encodeURIComponent(url)}`,previewSrc:`/api/studio/kream?image=${encodeURIComponent(preview.href)}`};})};
 if(fetcher===fetch){if(cache.size>=10)cache.delete(cache.keys().next().value);cache.set(post,{data,until:Date.now()+600000});}
 return data;
}
