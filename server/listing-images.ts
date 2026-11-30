export type ListingImageEnv={LISTING_IMAGE_ORIGIN?:string;LISTING_IMAGE_SECRET?:string};
export const LISTING_IMAGE_ORIGIN='https://listing-images.example.chatgpt.site';
class ListingImageError extends Error {}
const MAX=10*1024*1024;
const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function bytesOf(response:Request|Response){const reader=response.body?.getReader();if(!reader)throw new ListingImageError('사진 응답이 비어 있습니다.');const parts:Uint8Array<ArrayBuffer>[]=[];let length=0;try{while(true){const n=await reader.read();if(n.done)break;length+=n.value.length;if(length>MAX)throw new ListingImageError('사진은 10MB 이하여야 합니다. 이미지 편집에서 용량을 줄여주세요.');parts.push(new Uint8Array(n.value));}}finally{await reader.cancel();}const result=new Uint8Array(length);let offset=0;for(const part of parts){result.set(part,offset);offset+=part.length;}return result;}
async function sha(bytes:Uint8Array<ArrayBuffer>){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');}
export async function publishListingImage(request:Request,env:ListingImageEnv,fetcher:typeof fetch=fetch){
 const origin=new URL(request.url).origin;
 if(request.method!=='POST')return reply({error:'POST 요청만 지원합니다.'},405);
 if(request.headers.get('origin')!==origin||request.headers.get('sec-fetch-site')==='cross-site')return reply({error:'현재 사이트에서만 사진을 내보낼 수 있습니다.'},403);
 if(env.LISTING_IMAGE_ORIGIN!==LISTING_IMAGE_ORIGIN||!env.LISTING_IMAGE_SECRET)return reply({error:'출품 사진 저장소 연결이 준비되지 않았습니다.'},503);
 try{
  const type=request.headers.get('content-type')?.split(';')[0];
  if(type==='application/json'){
   const raw=await bytesOf(request);if(raw.length>512)return reply({error:'확인 요청이 너무 큽니다.'},400);
   let value:{sha256?:string;type?:string};try{value=JSON.parse(new TextDecoder().decode(raw));}catch{return reply({error:'확인 요청 형식이 올바르지 않습니다.'},400);}
   if(!value||typeof value.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256)||!['image/png','image/jpeg'].includes(value.type||''))return reply({error:'사진 정보가 올바르지 않습니다.'},400);
   const expected=LISTING_IMAGE_ORIGIN+'/images/'+value.sha256+(value.type==='image/png'?'.png':'.jpg');
   const check=await fetcher(expected,{redirect:'manual',signal:AbortSignal.timeout(30000)});
   if(!check.ok||check.headers.get('content-type')?.split(';')[0]!==value.type){await check.body?.cancel();return reply({exists:false});}
   if(await sha(await bytesOf(check))!==value.sha256)return reply({exists:false});
   return reply({exists:true,url:expected,sha256:value.sha256});
  }
  if(type!=='image/png'&&type!=='image/jpeg')return reply({error:'PNG·JPG 사진만 내보낼 수 있습니다.'},400);
  if(Number(request.headers.get('content-length'))>MAX)return reply({error:'사진은 10MB 이하여야 합니다. 이미지 편집에서 용량을 줄여주세요.'},413);
  const bytes=await bytesOf(request),png=bytes.length>=24&&[137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b),jpg=bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(type==='image/png'?!png:!jpg)return reply({error:'사진 형식과 실제 파일 내용이 다릅니다.'},400);
  const sha256=await sha(bytes),expected=LISTING_IMAGE_ORIGIN+'/images/'+sha256+(png?'.png':'.jpg');
  const uploaded=await fetcher(LISTING_IMAGE_ORIGIN+'/api/images',{method:'POST',body:bytes,redirect:'manual',signal:AbortSignal.timeout(45000),headers:{'Content-Type':type,Authorization:'Bearer '+env.LISTING_IMAGE_SECRET}});
  if(!uploaded.ok){await uploaded.body?.cancel();throw new ListingImageError('출품 사진 저장에 실패했습니다. 다시 시도해주세요.');}
  const payload=await uploaded.json() as {url?:string;sha256?:string};if(payload.url!==expected||payload.sha256!==sha256)throw new ListingImageError('저장한 사진의 주소를 확인하지 못했습니다.');
  // Verify the same bytes using anonymous access; never send the upload secret to BUYMA.
  const check=await fetcher(expected,{redirect:'manual',signal:AbortSignal.timeout(30000)});
  if(!check.ok||check.headers.get('content-type')?.split(';')[0]!==type){await check.body?.cancel();throw new ListingImageError('BUYMA에서 사진을 읽을 수 있는지 확인하지 못했습니다.');}
  if(await sha(await bytesOf(check))!==sha256)throw new ListingImageError('공개된 사진과 편집본이 일치하지 않습니다.');
  return reply({url:expected,sha256});
 }catch(error){if(!(error instanceof ListingImageError))console.error('[listing-images]',error instanceof Error?error.name:'Error',String(error instanceof Error?error.message:'Unknown').split(env.LISTING_IMAGE_SECRET||'__absent__').join('[redacted]'));return reply({error:error instanceof ListingImageError?error.message:'사진 내보내기에 실패했습니다.'},502);}
}
