import {postURL,imageURL,parsePhotos} from '../../public/studio/kream-source.mjs';
export {postURL,imageURL,parsePhotos} from '../../public/studio/kream-source.mjs';
export async function limitedFetch(url,max,fetcher=fetch,options={}){
  const res=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(options.timeout||20000),headers:{Accept:url.includes('/social/posts/')?'text/html':'image/jpeg,image/png,image/webp','User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36','Accept-Language':'ko-KR,ko;q=0.9',...options.headers}});
  if(!res.ok){await res.body?.cancel();const e=Error(res.status===429?'요청이 많아 잠시 대기 중이에요. 1분 후 다시 시도해 주세요.':'KREAM 사진을 읽지 못했어요. 공개 게시물인지 확인하고 잠시 후 다시 시도해 주세요.');e.status=res.status;throw e;}
  if(Number(res.headers.get('content-length'))>max)throw Error('가져올 파일이 너무 큽니다.');
  const reader=res.body.getReader(),parts=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error('가져올 파일이 너무 큽니다.');parts.push(value);}}catch(e){await reader.cancel();throw e;}
  return {blob:new Blob(parts,{type:res.headers.get('content-type')||''}),type:res.headers.get('content-type')||''};
}
const postCache=new Map();
export async function readPost(post,fetcher=fetch){
  try{const {blob}=await limitedFetch(post,3*1024*1024,fetcher,{timeout:8000});return parsePhotos(await blob.text());}
  catch(e){
   // Do not retry private/missing posts or access-denied responses through another service.
   if(e.status && e.status<500)throw e;
   const {blob}=await limitedFetch(`https://r.jina.ai/${post}`,3*1024*1024,fetcher,{timeout:45000,headers:{'X-Respond-With':'html','X-Return-Format':'html'}});
   return parsePhotos(await blob.text());
  }
}
export async function handleKream(request,fetcher=fetch){
 try{
  const u=new URL(request.url);
  if(u.searchParams.has('image')){
   const url=imageURL(u.searchParams.get('image'));if(!url)throw Error('KREAM 공개 이미지 주소만 지원합니다.');
   const file=await limitedFetch(url,20*1024*1024,fetcher);
   if(!/^image\/(jpeg|png|webp)(;|$)/i.test(file.type))throw Error('지원하지 않는 이미지 형식입니다.');
   return new Response(file.blob,{headers:{'Content-Type':file.type,'Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'}});
  }
  const post=postURL(u.searchParams.get('url'));
  let result;
  const cached=fetcher===fetch?postCache.get(post):null;
  if(cached && cached.until>Date.now())result=cached.result;
  else {result=await readPost(post,fetcher);
   if(fetcher===fetch){if(postCache.size>=32)postCache.delete(postCache.keys().next().value);postCache.set(post,{result,until:Date.now()+600000});}}
  if(u.searchParams.has('index')){
   const i=Number(u.searchParams.get('index'));if(!Number.isInteger(i)||i<0||i>=result.photos.length)throw Error('사진 선택이 유효하지 않습니다.');
   const file=await limitedFetch(result.photos[i].url,20*1024*1024,fetcher);
   if(!/^image\/(jpeg|png|webp)(;|$)/i.test(file.type))throw Error('지원하지 않는 이미지 형식입니다.');
   return new Response(file.blob,{headers:{'Content-Type':file.type,'Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'}});
  }
  return Response.json({post,...result,photos:result.photos.map(p=>({index:p.index,src:`/api/studio/kream?url=${encodeURIComponent(post)}&index=${p.index}`}))},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return Response.json({error:e.name==='TimeoutError'?'응답 시간이 초과됐어요. 다시 시도해 주세요.':e.message},{status:400,headers:{'Cache-Control':'no-store'}});}
}
