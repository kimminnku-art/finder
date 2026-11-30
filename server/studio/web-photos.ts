import {load} from 'cheerio/slim';
import {safeFetch,robotsAllowed,FetchError} from '../safe-fetch';
// @ts-ignore Shared browser/server URL validation.
import {normalizeWebPhotoSource,webImageURL} from '../../public/studio/web-photo-source.mjs';
type Source={kind:'naver'|'buyma';url:string;id:string;blogId?:string};
export function pageUrl(value:string){const u=new URL(value);if(u.protocol!=='https:'||u.port||u.username||u.password||!['blog.naver.com','www.buyma.com'].includes(u.hostname))throw new FetchError('URL','허용되지 않은 페이지 주소입니다.');if(u.pathname==='/robots.txt')return u;
 if(u.hostname==='blog.naver.com'&&u.pathname==='/PostView.naver'&&/^[a-zA-Z0-9_-]{1,64}$/.test(u.searchParams.get('blogId')||'')&&/^\d{1,20}$/.test(u.searchParams.get('logNo')||'')&&[...u.searchParams.keys()].every(k=>['blogId','logNo'].includes(k)))return u;
 if(u.hostname==='www.buyma.com'&&/^\/item\/\d{1,12}\/?$/.test(u.pathname)&&!u.search)return u;
 throw new FetchError('URL','게시물 본문 주소만 읽을 수 있습니다.');}
export function parseWebPhotos(html:string,source:Source){
 const $=load(html);if(/captcha|access denied|just a moment/i.test($('title').text()))throw Error('접근 제한 화면입니다. 원본 사이트에서 확인해 주세요.');
 const photos:{index:number;src:string;previewSrc:string;sourceUrl:string;sourcePage:string;imageNumber:number}[]=[],seen=new Set<string>();
 const add=(raw:unknown)=>{if(typeof raw!=='string')return;let absolute;try{absolute=new URL(raw,source.url).href;}catch{return;}const valid=webImageURL(absolute);if(!valid)return;const url=new URL(valid);
  if(source.kind==='naver'&&url.hostname!=='postfiles.pstatic.net')return;
  if(source.kind==='buyma'&&(url.hostname!=='cdn-images.buyma.com'||!url.pathname.includes('/'+source.id.padStart(10,'0')+'/')))return;
  const identity=source.kind==='naver'?url.origin+url.pathname:url.origin+url.pathname.replace(/\/[^/]+$/,'');if(seen.has(identity)||photos.length>=100)return;seen.add(identity);
  const sourceUrl=url.href,src='/api/studio/web-photos?image='+encodeURIComponent(sourceUrl);photos.push({index:photos.length,src,previewSrc:src,sourceUrl,sourcePage:source.url,imageNumber:photos.length+1});
 };
 if(source.kind==='naver'){
  const scope=['.se-main-container','#postViewArea','#post-view'].map(s=>$(s).first()).find(s=>s.length);if(!scope)throw Error('공개 블로그 본문을 찾지 못했습니다. 비공개·삭제·로그인 필요 게시물은 가져올 수 없습니다.');
  scope.find('img').each((_,e)=>{const image=$(e);if(image.closest('.se-sticker,[class*=profile],[class*=banner],[class*=recommend],header,footer,aside').length)return;add(image.attr('data-lazy-src')||image.attr('data-original')||image.attr('data-src')||image.attr('src'));});
 }else{
  $('img').each((_,e)=>{const img=$(e);if(img.closest('[class*=recommend],[class*=related],header,footer,aside').length)return;add(img.attr('data-original')||img.attr('data-src')||img.attr('src'));});
  $('meta[property="og:image"]').each((_,e)=>add($(e).attr('content')));
 }
 if(!photos.length)throw Error('본문에서 가져올 JPG·PNG·WebP 사진을 찾지 못했습니다.');
 return {kind:'web',post:source.url,sourcePage:source.url,downloadId:'web-'+(source.kind==='naver'?'naver-'+source.blogId:'buyma')+'-'+source.id,title:($('title').text()||'웹페이지').trim().slice(0,300),photos,partial:photos.length>=100};
}
async function imageResponse(value:string,request:Request,fetcher:typeof fetch){let url=webImageURL(value);if(!url)throw Error('지원하는 블로그·BUYMA 이미지 주소가 아닙니다.');const signal=AbortSignal.any([request.signal,AbortSignal.timeout(25000)]);
 for(let i=0;i<4;i++){
  const r=await fetcher(url,{redirect:'manual',credentials:'omit',signal,headers:{Accept:'image/jpeg,image/png,image/webp'}});
  if(r.status>=300&&r.status<400){const next=r.headers.get('location');await r.body?.cancel();url=next?webImageURL(new URL(next,url).href):null;if(!url)throw Error('허용되지 않은 이미지 이동 주소입니다.');continue;}
  if(!r.ok){await r.body?.cancel();throw Error('원본 이미지 서버에서 사진을 가져오지 못했습니다.');}
  const type=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();if(!/^image\/(jpeg|png|webp)$/.test(type)){await r.body?.cancel();throw Error('JPG·PNG·WebP 사진만 지원합니다.');}
  const max=20*1024*1024;if(Number(r.headers.get('content-length'))>max){await r.body?.cancel();throw Error('사진은 20MB 이하만 가져올 수 있습니다.');}
  const reader=r.body?.getReader();if(!reader)throw Error('사진 응답이 비어 있습니다.');const parts:Uint8Array<ArrayBuffer>[]=[];let length=0;
  try{while(true){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>max)throw Error('사진은 20MB 이하만 가져올 수 있습니다.');parts.push(new Uint8Array(part.value));}}finally{await reader.cancel();}
  return new Response(new Blob(parts,{type}),{headers:{'Content-Type':type,'Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'}});
 }throw Error('이미지 주소 이동이 너무 많습니다.');}
export async function handleWebPhotos(request:Request,fetcher:typeof fetch=fetch){try{
 const url=new URL(request.url),origin=request.headers.get('origin');if(request.method!=='GET'||origin&&origin!==url.origin)return new Response('Forbidden',{status:403});
 if(url.searchParams.has('image'))return await imageResponse(url.searchParams.get('image')||'',request,fetcher);
 const source:Source=normalizeWebPhotoSource(url.searchParams.get('url'));
 const target=source.kind==='naver'?'https://blog.naver.com/PostView.naver?blogId='+source.blogId+'&logNo='+source.id:source.url;
 const reader:typeof fetch=(input,init)=>fetcher(input,{...init,credentials:'omit',signal:AbortSignal.any([request.signal,...(init?.signal?[init.signal]:[])])});
 const u=pageUrl(target);let robots;try{robots=await safeFetch(u.origin+'/robots.txt',reader,200000,pageUrl);}catch{throw Error('사이트 접근 정책을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');}
 if(!robotsAllowed(robots,u.pathname+u.search))throw Error('사이트에서 이 페이지의 자동 조회를 허용하지 않습니다.');
 const html=await safeFetch(target,reader,3*1024*1024,pageUrl);return Response.json(parseWebPhotos(html,source),{headers:{'Cache-Control':'no-store'}});
 }catch(e){return Response.json({error:e instanceof Error?e.message:'사진을 가져오지 못했습니다.'},{status:400,headers:{'Cache-Control':'no-store'}});}}
