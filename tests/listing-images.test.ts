import {afterEach,describe,expect,it,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {publishListingImage,LISTING_IMAGE_ORIGIN} from '../server/listing-images';
import {handleApi} from '../server/api';
// @ts-ignore Canonical native Worker source is synchronized to the public image host.
import imageWorker from '../server/listing-image-store.mjs';

const PRIVATE='https://product-finder.example.chatgpt.site';
const SECRET='review-only-upload-token-not-a-real-credential';
const MAX=10*1024*1024;
const png=()=>new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1Z0AAAAASUVORK5CYII=','base64'));
const hash=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const imageUrl=(bytes=png())=>LISTING_IMAGE_ORIGIN+'/images/'+hash(bytes)+'.png';
const env={LISTING_IMAGE_ORIGIN,LISTING_IMAGE_SECRET:SECRET};
function privateRequest(bytes:BodyInit|null=png(),headers:Record<string,string>={},method='POST'){
 return new Request(PRIVATE+'/api/listing-images',{method,headers:{Origin:PRIVATE,'Content-Type':'image/png',...headers},...(method==='POST'?{body:bytes}:{})});
}
function uploadRequest(bytes:BodyInit=png(),headers:Record<string,string>={}){
 return new Request(LISTING_IMAGE_ORIGIN+'/api/images',{method:'POST',headers:{Authorization:'Bearer '+SECRET,'Content-Type':'image/png',...headers},body:bytes});
}
function bucket(){
 const entries=new Map<string,{bytes:Uint8Array;type:string}>();
 const api={
  head:vi.fn(async(key:string)=>entries.has(key)?{key}:null),
  put:vi.fn(async(key:string,bytes:Uint8Array,options:{httpMetadata:{contentType:string}})=>{entries.set(key,{bytes:new Uint8Array(bytes),type:options.httpMetadata.contentType});return {key};}),
  get:vi.fn(async(key:string)=>{const entry=entries.get(key);return entry?{body:new Uint8Array(entry.bytes),size:entry.bytes.length,httpEtag:'"'+hash(entry.bytes)+'"'}:null;}),
 };
 return {api,entries};
}
function publicHost(){
 const b=bucket(),workerEnv={UPLOAD_SECRET:SECRET,BUCKET:b.api};
 const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>imageWorker.fetch(new Request(input,init),workerEnv));
 return {...b,workerEnv,fetcher};
}
function mockedFetcher(...responses:Response[]){return vi.fn<typeof fetch>(async()=>{const response=responses.shift();if(!response)throw Error('unexpected request');return response;});}
const uploaded=(bytes=png())=>Response.json({url:imageUrl(bytes),sha256:hash(bytes)});
afterEach(()=>vi.unstubAllGlobals());

describe('private listing-image gateway',()=>{
 it('returns a URL only after the exact uploaded bytes pass an anonymous public GET',async()=>{
  const host=publicHost(),bytes=png(),response=await publishListingImage(privateRequest(bytes),env,host.fetcher);
  expect(response.status).toBe(200);expect(await response.json()).toEqual({url:imageUrl(bytes),sha256:hash(bytes)});
  expect(host.fetcher).toHaveBeenCalledTimes(2);
  const [upload,check]=host.fetcher.mock.calls;
  expect(upload[0]).toBe(LISTING_IMAGE_ORIGIN+'/api/images');expect(upload[1]).toMatchObject({method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+SECRET}});
  expect(new Uint8Array(await new Response(upload[1]!.body).arrayBuffer())).toEqual(bytes);
  expect(check[0]).toBe(imageUrl(bytes));expect(check[1]?.redirect).toBe('manual');
  const checkHeaders=new Headers(check[1]?.headers);expect(checkHeaders.has('authorization')).toBe(false);expect(checkHeaders.has('cookie')).toBe(false);
  expect([...host.entries.values()][0].bytes).toEqual(bytes);expect(response.headers.get('cache-control')).toBe('no-store');
 });
 it('routes the binary request without the ordinary JSON parser',async()=>{
  const host=publicHost();vi.stubGlobal('fetch',host.fetcher);
  const response=await handleApi(privateRequest(),env);expect(response.status).toBe(200);expect((await response.json()).url).toBe(imageUrl());
 });
 it.each([
  ['wrong origin',()=>privateRequest(png(),{Origin:'https://unapproved.test'}),env,403],
  ['missing origin',()=>new Request(PRIVATE+'/api/listing-images',{method:'POST',body:png(),headers:{'Content-Type':'image/png'}}),env,403],
  ['cross-site metadata',()=>privateRequest(png(),{'Sec-Fetch-Site':'cross-site'}),env,403],
  ['GET',()=>privateRequest(null,{},'GET'),env,405],
  ['missing secret',()=>privateRequest(),{LISTING_IMAGE_ORIGIN},503],
  ['unapproved image host',()=>privateRequest(),{...env,LISTING_IMAGE_ORIGIN:'https://unapproved.test'},503],
 ] as const)('rejects %s before any upload',async(_name,request,config,status)=>{
  const fetcher=vi.fn<typeof fetch>();const response=await publishListingImage(request(),config,fetcher);
  expect(response.status).toBe(status);expect(fetcher).not.toHaveBeenCalled();expect(await response.text()).not.toContain(SECRET);
 });
 it.each([
  ['HTML',new Blob(['<html>login</html>'],{type:'text/html'}),'text/html'],
  ['HTML disguised as PNG',new Blob(['<html>login</html>']),'image/png'],
  ['PNG disguised as JPEG',png(),'image/jpeg'],
  ['unsupported WebP',png(),'image/webp'],
  ['empty PNG',new Uint8Array(),'image/png'],
 ] as const)('rejects %s before publication',async(_name,bytes,type)=>{
  const fetcher=vi.fn<typeof fetch>();const response=await publishListingImage(privateRequest(bytes,{'Content-Type':type}),env,fetcher);
  expect(response.status).toBe(400);expect(fetcher).not.toHaveBeenCalled();
 });
 it('limits advertised and streamed request size without calling the public host',async()=>{
  const fetcher=vi.fn<typeof fetch>();
  const advertised=await publishListingImage(privateRequest(png(),{'Content-Length':String(MAX+1)}),env,fetcher);expect(advertised.status).toBe(413);
  const bytes=new Uint8Array(MAX+1);bytes.set(png());const streamed=await publishListingImage(privateRequest(bytes),env,fetcher);
  expect(streamed.status).toBeGreaterThanOrEqual(400);expect(await streamed.text()).toContain('10MB');expect(fetcher).not.toHaveBeenCalled();
 });
 it.each([401,302,500])('does not verify an upload rejected with HTTP %i or expose its response body',async status=>{
  const fetcher=mockedFetcher(new Response('upstream detail '+SECRET,{status,headers:{Location:'https://unapproved.test/'}}));
  const response=await publishListingImage(privateRequest(),env,fetcher);expect(response.status).toBe(502);expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][1]?.redirect).toBe('manual');expect(await response.text()).not.toContain(SECRET);
 });
 it.each([
  {url:'https://unapproved.test/images/a.png',sha256:hash(png())},
  {url:imageUrl(),sha256:'0'.repeat(64)},
  {url:imageUrl()+'?token='+SECRET,sha256:hash(png())},
 ])('rejects a URL or digest that does not match this upload',async payload=>{
  const fetcher=mockedFetcher(Response.json(payload)),response=await publishListingImage(privateRequest(),env,fetcher);
  expect(response.status).toBe(502);expect(fetcher).toHaveBeenCalledTimes(1);expect(await response.text()).not.toContain(SECRET);
 });
 it.each([
  ['login HTML',()=>new Response('<html>Login</html>',{headers:{'Content-Type':'text/html'}})],
  ['redirect',()=>new Response(null,{status:302,headers:{Location:'https://unapproved.test/login'}})],
  ['auth required',()=>new Response('login',{status:401})],
  ['different bytes',()=>new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/png'}})],
  ['oversized response',()=>new Response(new Uint8Array(MAX+1),{headers:{'Content-Type':'image/png'}})],
 ] as const)('never returns a CSV image URL after anonymous GET returns %s',async(_name,result)=>{
  const fetcher=mockedFetcher(uploaded(),result()),response=await publishListingImage(privateRequest(),env,fetcher);
  expect(response.status).toBe(502);const body=await response.json();expect(body.url).toBeUndefined();expect(body.sha256).toBeUndefined();
  const check=fetcher.mock.calls[1][1]!;expect(check.redirect).toBe('manual');expect(new Headers(check.headers).has('authorization')).toBe(false);
 });
 it('does not leak an upload credential embedded in a fetch error',async()=>{
  const fetcher=vi.fn<typeof fetch>(async()=>{throw Error('upstream Authorization: Bearer '+SECRET);});
  const response=await publishListingImage(privateRequest(),env,fetcher);expect(response.status).toBe(502);expect(await response.text()).not.toContain(SECRET);
 });
 it('does not leak upstream HTML through a JSON parsing error',async()=>{
  const fetcher=mockedFetcher(new Response('<html>'+SECRET+'</html>',{headers:{'Content-Type':'text/html'}}));
  const response=await publishListingImage(privateRequest(),env,fetcher);expect(response.status).toBe(502);expect(await response.text()).not.toContain(SECRET);
 });
});

describe('public image worker authentication and immutable storage',()=>{
 it.each([undefined,'','wrong-token'])('rejects upload token %s before reading R2',async token=>{
  const b=bucket(),request=uploadRequest(png(),{Authorization:token===undefined?'':'Bearer '+token});
  const response=await imageWorker.fetch(request,{UPLOAD_SECRET:SECRET,BUCKET:b.api});expect(response.status).toBe(401);
  expect(b.api.head).not.toHaveBeenCalled();expect(b.api.put).not.toHaveBeenCalled();expect(await response.text()).not.toContain(SECRET);
 });
 it('fails closed when the secret or bucket is not configured',async()=>{
  const b=bucket();expect((await imageWorker.fetch(uploadRequest(),{BUCKET:b.api})).status).toBe(401);
  expect((await imageWorker.fetch(uploadRequest(),{UPLOAD_SECRET:SECRET})).status).toBe(503);expect(b.api.put).not.toHaveBeenCalled();
 });
 it('rejects HTML, a false image MIME type, and oversized bodies without an R2 write',async()=>{
  const b=bucket(),config={UPLOAD_SECRET:SECRET,BUCKET:b.api};
  const oversized=new Uint8Array(MAX+1);oversized.set(png());
  for(const request of [uploadRequest(new Blob(['<html>bad</html>']),{'Content-Type':'text/html'}),uploadRequest(new Blob(['<html>bad</html>'])),uploadRequest(png(),{'Content-Length':String(MAX+1)}),uploadRequest(oversized)]){
   expect((await imageWorker.fetch(request,config)).status).toBe(400);
  }
  expect(b.api.put).not.toHaveBeenCalled();
 });
 it('stores one hash-addressed object and serves its bytes anonymously without a listing',async()=>{
  const host=publicHost(),bytes=png(),result=await imageWorker.fetch(uploadRequest(bytes),host.workerEnv);
  expect(await result.json()).toEqual({url:imageUrl(bytes),sha256:hash(bytes)});
  expect(host.api.put.mock.calls[0][0]).toBe('images/'+hash(bytes)+'.png');
  const response=await imageWorker.fetch(new Request(imageUrl(bytes)),host.workerEnv);
  expect(response.status).toBe(200);expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  expect(response.headers.get('content-type')).toBe('image/png');expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");expect(response.headers.get('cache-control')).toContain('immutable');
  const head=await imageWorker.fetch(new Request(imageUrl(bytes),{method:'HEAD'}),host.workerEnv);expect(head.status).toBe(200);expect(await head.text()).toBe('');expect(head.headers.get('content-length')).toBe(String(bytes.length));
  const home=await imageWorker.fetch(new Request(LISTING_IMAGE_ORIGIN+'/'),host.workerEnv);expect(await home.text()).not.toContain(hash(bytes));
 });
 it('does not write an identical image a second time and preserves distinct content',async()=>{
  const host=publicHost();await imageWorker.fetch(uploadRequest(),host.workerEnv);await imageWorker.fetch(uploadRequest(),host.workerEnv);expect(host.api.put).toHaveBeenCalledTimes(1);
  const other=new Uint8Array([...png(),1]);await imageWorker.fetch(uploadRequest(other),host.workerEnv);expect(host.api.put).toHaveBeenCalledTimes(2);expect(host.entries.size).toBe(2);
 });
 it('keeps concurrent identical uploads on the same immutable object and bytes',async()=>{
  const host=publicHost();
  const responses:Response[]=await Promise.all([imageWorker.fetch(uploadRequest(),host.workerEnv),imageWorker.fetch(uploadRequest(),host.workerEnv)]);
  expect(await Promise.all(responses.map(response=>response.json()))).toEqual([{url:imageUrl(),sha256:hash(png())},{url:imageUrl(),sha256:hash(png())}]);
  expect(host.entries.size).toBe(1);expect([...host.entries.values()][0].bytes).toEqual(png());
  expect(new Set(host.api.put.mock.calls.map(([key])=>key)).size).toBe(1);
 });
 it('does not return storage exception internals or the upload credential',async()=>{
  const host=publicHost();host.api.put.mockRejectedValueOnce(Error('storage failure '+SECRET));
  const response=await imageWorker.fetch(uploadRequest(),host.workerEnv);expect(response.status).toBeGreaterThanOrEqual(400);
  const text=await response.text();expect(text).not.toContain(SECRET);expect(text).not.toContain('storage failure');
 });
 it.each(['/images/','/images/'+('a'.repeat(63))+'.png','/images/'+('A'.repeat(64))+'.png','/images/'+('a'.repeat(64))+'.svg','/images/'+('a'.repeat(64))+'.png?list=1','/images/%2e%2e/private.png','/images/'+('a'.repeat(64))+'%2f.png','/api/images'])('blocks non-image path %s without a bucket read',async path=>{
  const host=publicHost(),response=await imageWorker.fetch(new Request(LISTING_IMAGE_ORIGIN+path),host.workerEnv);expect(response.status).toBe(404);expect(host.api.get).not.toHaveBeenCalled();
 });
 it('does not expose writes or deletion through an image URL',async()=>{
  const host=publicHost();for(const method of ['POST','PUT','DELETE'])expect((await imageWorker.fetch(new Request(imageUrl(),{method}),host.workerEnv)).status).toBe(404);
  expect(host.api.put).not.toHaveBeenCalled();expect(host.api.get).not.toHaveBeenCalled();
 });
});
