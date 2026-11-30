import {describe,it,expect} from 'vitest';
import {allowedPhotoUrl,handlePhoto} from '../server/studio/image';
// @ts-ignore shared browser code
import {productPhotoKey,validatePhoto,assertPhotoStorageCapacity,photoError} from '../public/studio/product-store.mjs';
describe('product photo integration',()=>{
 it('continues a large photo library without removing originals and still enforces a bounded capacity',()=>{
  const gb=1024**3;
  expect(()=>assertPhotoStorageCapacity(gb-1024,2*1024*1024)).not.toThrow();
  expect(()=>assertPhotoStorageCapacity(3*gb,gb)).not.toThrow();
  expect(()=>assertPhotoStorageCapacity(3*gb,gb+1)).toThrow('4GB');
  expect(photoError({name:'QuotaExceededError'})).toContain('기존 사진은 유지됩니다');
 });
 it('isolates product identities and ignores URL fragments',()=>{expect(productPhotoKey({url:'https://www.buyma.com/item/1/#x'})).toBe(productPhotoKey({url:'https://www.buyma.com/item/1/'}));expect(productPhotoKey({url:'https://www.buyma.com/item/2/'})).not.toBe(productPhotoKey({url:'https://www.buyma.com/item/1/'}));expect(productPhotoKey({url:'https://www.buyma.com/item/1/?cp=35'})).toBe(productPhotoKey({url:'https://buyma.com/item/1/'}));expect(productPhotoKey({})).toBe('');expect(productPhotoKey({name:'a',color:'red'})).not.toBe(productPhotoKey({name:'a',color:'blue'}));});
 it('validates original resolution and raster type',()=>{const p={id:'a',productKey:'a',blob:new Blob(['png'],{type:'image/png'}),width:4283,height:4285};expect(()=>validatePhoto(p)).not.toThrow();expect(()=>validatePhoto({...p,width:100000})).toThrow();expect(()=>validatePhoto({...p,blob:new Blob(['svg'],{type:'image/svg+xml'})})).toThrow();});
 it('rejects arbitrary hosts, private URLs and embedded credentials',()=>{for(const url of ['http://cdn-images.buyma.com/a','https://127.0.0.1/a','https://cdn-images.buyma.com.evil.test/a','https://me:secret@cdn-images.buyma.com/a','https://cdn-images.buyma.com:444/a'])expect(allowedPhotoUrl(url)).toBeNull();expect(allowedPhotoUrl('https://cdn-images.buyma.com/img/a.jpg')).not.toBeNull();});
 it('never follows redirects to an unapproved destination',async()=>{let requests=0;const res=await handlePhoto(new Request('https://pf.test/api/studio/image?url='+encodeURIComponent('https://cdn-images.buyma.com/a')),async()=>{requests++;return new Response(null,{status:302,headers:{location:'http://127.0.0.1/admin'}})});expect(res.status).toBe(400);expect(requests).toBe(1);});
 it('retains actual image bytes and rejects non-images',async()=>{const req=new Request('https://pf.test/api/studio/image?url='+encodeURIComponent('https://cdn-images.buyma.com/a'));const res=await handlePhoto(req,async()=>new Response(new Uint8Array([137,80,78,71]),{headers:{'content-type':'image/png'}}));expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([137,80,78,71]);expect((await handlePhoto(req,async()=>new Response('<html>',{headers:{'content-type':'text/html'}}))).status).toBe(400);});
 it('denies cross-origin calls before making any network request',async()=>{const res=await handlePhoto(new Request('https://pf.test/api/studio/image?url=https://cdn-images.buyma.com/a',{headers:{origin:'https://evil.test'}}),async()=>{throw Error('must not fetch')});expect(res.status).toBe(403);});
});
