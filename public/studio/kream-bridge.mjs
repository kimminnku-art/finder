import {imageURL,styleURL} from './kream-source.mjs';
const channel='image-studio-kream-v1';
export function productStyleSource(value){const source=styleURL(value),id=source.productId||source.id;if(!id)throw Error('상품별 스타일 목록 URL을 넣어 주세요.');const url=new URL(source.styleUrl||(source.kind==='product'?source.url:`https://kream.co.kr/social/products/${id}`));url.pathname=`/social/products/${id}`;return {id,url:url.href};}
export function photoIdentity(photo){try{const url=new URL(photo.url||new URL(photo.src,'https://editor.invalid').searchParams.get('image'));url.searchParams.delete('type');return url.href;}catch{return '';}}
export function normalizeCollection(raw,productId){
 if(!raw||raw.productId!==productId||!Array.isArray(raw.photos)||raw.photos.length>10000||!Number.isInteger(raw.loadedPosts)||raw.loadedPosts<0||raw.loadedPosts>2000)throw Error('브라우저에서 받은 상품 목록이 올바르지 않습니다.');
 const photos=[],seen=new Set();
 for(const p of raw.photos){const url=imageURL(p.url);if(!url||!/^\d+$/.test(p.postId)||!Number.isInteger(p.imageNumber)||p.imageNumber<1||p.imageNumber>1000)throw Error('브라우저에서 받은 사진 정보가 올바르지 않습니다.');const identity=photoIdentity({url});if(seen.has(identity))continue;seen.add(identity);const preview=new URL(url);preview.searchParams.set('type','m');photos.push({url,index:photos.length,postId:p.postId,imageNumber:p.imageNumber,author:String(p.author||'').slice(0,80),postUrl:`https://kream.co.kr/social/posts/${p.postId}`,src:`/api/studio/kream?image=${encodeURIComponent(url)}`,previewSrc:`/api/studio/kream?image=${encodeURIComponent(preview.href)}`});}
 const totalPosts=Number.isInteger(raw.totalPosts)&&raw.totalPosts>=0?raw.totalPosts:null;
 return {kind:'product',downloadId:`product-${productId}`,photos,loadedPosts:raw.loadedPosts,totalPosts,complete:raw.complete===true&&totalPosts!==null&&raw.loadedPosts>=totalPosts,reason:typeof raw.reason==='string'?raw.reason.slice(0,300):'',videoPosts:Number.isInteger(raw.videoPosts)?raw.videoPosts:0};
}
export function bridgeRequest(action,params={}, {signal,onProgress,onSession,timeout=540000}={}){
 return new Promise((resolve,reject)=>{
  const id=crypto.randomUUID();let timer;
  const send=action=>window.postMessage({channel,from:'editor',id,action,...params},location.origin);
  const cleanup=()=>{clearTimeout(timer);window.removeEventListener('message',receive);signal?.removeEventListener('abort',abort);};
  const abort=()=>{send('cancel');cleanup();reject(new DOMException('취소했습니다.','AbortError'));};
  const receive=e=>{const m=e.data;if(e.source!==window||e.origin!==location.origin||m?.channel!==channel||m.from!=='extension'||m.id!==id)return;
   if(m.type==='progress'){onProgress?.(m.data);return;}if(m.type==='session'){onSession?.(m.session);return;}
   if(m.type==='result'){cleanup();resolve(m.data);}else if(m.type==='error'){cleanup();reject(Error(m.error||'연결 확장 오류입니다.'));}
  };
  if(signal?.aborted){reject(new DOMException('취소했습니다.','AbortError'));return;}
  window.addEventListener('message',receive);signal?.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>{send('cancel');cleanup();reject(Error(action==='hello'?'Chrome 연결 확장을 설치하고 이 에디터를 Chrome에서 새로고침해 주세요.':'수집 응답 시간이 지났어요. KREAM 탭을 확인하고 다시 눌러 주세요.'));},timeout);send(action);
 });
}
