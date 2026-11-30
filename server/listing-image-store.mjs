export const MAX_BYTES=10*1024*1024;
export async function readImage(request){
 const type=request.headers.get('content-type')?.split(';')[0];
 if(!['image/png','image/jpeg'].includes(type))throw Error('JPG·PNG 사진만 지원합니다.');
 if(Number(request.headers.get('content-length'))>MAX_BYTES)throw Error('사진은 10MB 이하여야 합니다.');
 const reader=request.body?.getReader();if(!reader)throw Error('사진이 비어 있습니다.');
 const parts=[];let size=0;try{while(true){const n=await reader.read();if(n.done)break;size+=n.value.length;if(size>MAX_BYTES)throw Error('사진은 10MB 이하여야 합니다.');parts.push(n.value);}}finally{await reader.cancel();}
 const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}
 const png=bytes.length>=24&&[137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b);
 const jpg=bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(type==='image/png'?!png:!jpg)throw Error('사진 파일 형식을 확인하세요.');
 return {bytes,type,extension:png?'png':'jpg'};
}
export async function digest(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');}
const baseHeaders={'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer'};
function json(value,status=200){return Response.json(value,{status,headers:{...baseHeaders,'Cache-Control':'no-store'}});}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(request.method==='POST'&&url.pathname==='/api/images'){
  if(!env.UPLOAD_SECRET||request.headers.get('authorization')!=='Bearer '+env.UPLOAD_SECRET)return json({error:'Unauthorized'},401);
  if(!env.BUCKET)return json({error:'이미지 저장소가 준비되지 않았습니다.'},503);
  try{const {bytes,type,extension}=await readImage(request),sha256=await digest(bytes),key='images/'+sha256+'.'+extension;
   if(!await env.BUCKET.head(key))await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:type}});
   return json({url:url.origin+'/'+key,sha256});
  }catch(error){return json({error:'사진 형식·용량 또는 저장소 상태를 확인하세요.'},400);}
 }
 if(['GET','HEAD'].includes(request.method)&&/^\/images\/[a-f0-9]{64}\.(png|jpg)$/.test(url.pathname)&&!url.search){
  if(!env.BUCKET)return new Response('Unavailable',{status:503,headers:baseHeaders});
  const object=await env.BUCKET.get(url.pathname.slice(1));if(!object)return new Response('Not found',{status:404,headers:baseHeaders});
  return new Response(request.method==='HEAD'?null:object.body,{headers:{...baseHeaders,'Content-Type':url.pathname.endsWith('.png')?'image/png':'image/jpeg','Content-Length':String(object.size),'Cache-Control':'public, max-age=31536000, immutable','Content-Security-Policy':"default-src 'none'; sandbox",ETag:object.httpEtag}});
 }
 if(request.method==='GET'&&url.pathname==='/')return new Response('Product Finder 출품 이미지 저장소. 사진 목록은 제공하지 않습니다.',{headers:{...baseHeaders,'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
 return new Response('Not found',{status:404,headers:baseHeaders});
}};
