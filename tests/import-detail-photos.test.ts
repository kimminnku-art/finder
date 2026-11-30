import {afterEach,describe,expect,it,vi} from 'vitest';
import {collectImportDetailPhotos,IMPORT_DETAIL_PHOTO_LIMIT,type ImportDetailPhotoRecord} from '../src/core/import-detail-photos';
import {emptyProduct} from '../src/core/types';
const kream='https://kream.co.kr/products/628473',origin='https://product.test';
const product=(id='12345678')=>({...emptyProduct(),platform:'buyma',name:'상품 '+id,url:'https://www.buyma.com/item/'+id+'/?tracking=1'});
const key=(id='12345678')=>'url:buyma.com/item/'+id;
const image=(name:string)=>'https://kream-phinf.pstatic.net/'+name+'.png';
const photo=(name:string,group='gallery')=>({group,src:'/api/studio/kream?image='+encodeURIComponent(image(name))});
const png=(name='a')=>new Blob(['original bytes '+name],{type:'image/png'});
function fixture(photos:unknown[]=[photo('a')],initial:ImportDetailPhotoRecord[]=[]){
 const records=initial.slice();
 const readPublicPost=vi.fn(async(_url:string,_options?:unknown)=>({kind:'detail',post:kream,downloadId:'detail-628473',photos}));
 const fetcher=vi.fn<typeof fetch>(async input=>new Response(png(new URL(String(input),origin).searchParams.get('image')||'')));
 const listProductPhotos=vi.fn(async(productKey:string)=>records.filter(p=>p.productKey===productKey));
 const makePhoto=vi.fn(async(blob:Blob,name:string,productKey:string,extra:{id:string;kind:'original';sourceUrl:string})=>({blob,name,productKey,selected:true,hidden:false,...extra}));
 const addProductPhotos=vi.fn(async(incoming:ImportDetailPhotoRecord[])=>{for(const record of incoming){if(records.some(p=>p.id===record.id))continue;const order=records.filter(p=>p.productKey===record.productKey).reduce((n,p)=>Math.max(n,Number(p.order)+1||0),0);records.push({...record,order});}});
 return {records,dependencies:{readPublicPost,fetcher,listProductPhotos,makePhoto,addProductPhotos,origin}};
}
afterEach(()=>vi.useRealTimers());
describe('imported KREAM detail photos',()=>{
 it('stores only gallery images under the BUYMA key and never downloads description or style images',async()=>{
  const first=photo('a');first.src+='%3Ftype%3Dm%23preview';
  const {records,dependencies:d}=fixture([first,photo('b','description'),photo('style','style'),{src:photo('style2').src}]);
  const result=await collectImportDetailPhotos(product(),kream,d);
  expect(result).toMatchObject({saved:1,existing:0,failed:0,total:1,gallerySourceUrls:[image('a')]});expect(result.warnings[0]).toContain('3개');
  expect(d.readPublicPost).toHaveBeenCalledWith(kream,expect.objectContaining({mode:'detail',signal:expect.any(AbortSignal),fetcher:d.fetcher}));
  expect(records.map(p=>p.sourceUrl)).toEqual([image('a')]);expect(records.every(p=>p.productKey===key()&&p.kind==='original'&&p.sourceGroup==='gallery')).toBe(true);
  expect(d.fetcher).toHaveBeenCalledTimes(1);
  expect(d.fetcher.mock.calls[0]).toEqual(['/api/studio/kream?image='+encodeURIComponent(image('a')),expect.objectContaining({redirect:'error',credentials:'same-origin',signal:expect.any(AbortSignal)})]);
  expect(records[0].blob).toBe(d.makePhoto.mock.calls[0][0]);expect(await records[0].blob.text()).toContain('original bytes');expect(records.map(p=>p.order)).toEqual([0]);
 });
 it.each(['http://kream.co.kr/products/628473','https://kream.co.kr/social/products/628473','https://kream.co.kr/social/posts/9','https://kream.co.kr.evil.test/products/628473','https://me:secret@kream.co.kr/products/628473','https://kream.co.kr:444/products/628473','https://kream.co.kr/products/628473/extra'])('rejects a non-detail address before reading or writing: %s',async url=>{
  const {dependencies:d}=fixture();await expect(collectImportDetailPhotos(product(),url,d)).rejects.toThrow();expect(d.readPublicPost).not.toHaveBeenCalled();expect(d.addProductPhotos).not.toHaveBeenCalled();
 });
 it('supports the same KREAM color destination but rejects a different KREAM product',async()=>{
  const {dependencies:d,records}=fixture();await collectImportDetailPhotos({...product(),url:kream},kream,d);
  expect(records[0].productKey).toBe('url:kream.co.kr/products/628473');
  await expect(collectImportDetailPhotos({...product(),url:'https://kream.co.kr/products/999'},kream,d)).rejects.toThrow();
  await collectImportDetailPhotos(product(),'https://www.kream.co.kr/products/628473/?from=sheet#detail',d);expect(d.readPublicPost.mock.calls[0][0]).toBe(kream);
 });
 it.each([{kind:'product'},{post:'https://kream.co.kr/products/999999'},{downloadId:'detail-999999'}])('rejects a mismatched response without downloading images: %j',async change=>{
  const {dependencies:d}=fixture();d.readPublicPost.mockResolvedValue({kind:'detail',post:kream,downloadId:'detail-628473',photos:[photo('a')],...change});
  await expect(collectImportDetailPhotos(product(),kream,d)).rejects.toThrow();expect(d.fetcher).not.toHaveBeenCalled();expect(d.addProductPhotos).not.toHaveBeenCalled();
 });
 it('deduplicates normalized sources and preserves hidden originals, edited photos, selection and order',async()=>{
  const old:ImportDetailPhotoRecord={id:'old',productKey:key(),sourceUrl:image('a')+'?type=l',kind:'original',blob:png(),selected:false,hidden:true,order:7};
  const edited:ImportDetailPhotoRecord={id:'edited',productKey:key(),sourceUrl:image('a'),kind:'edited',blob:png('edited'),parentId:'old',selected:true,hidden:false,order:8};
  const duplicate=photo('a');duplicate.src+='%3Ftype%3Dm';const {records,dependencies:d}=fixture([photo('a'),duplicate,photo('b')],[old,edited]);
  expect(await collectImportDetailPhotos(product(),kream,d)).toMatchObject({saved:1,existing:1,failed:0,total:2});expect(records[0]).toBe(old);expect(records[1]).toBe(edited);expect(records[2].order).toBe(9);expect(d.fetcher).toHaveBeenCalledTimes(1);
 });
 it('retries only unsuccessful downloads after partial success',async()=>{
  const {records,dependencies:d}=fixture([photo('a'),photo('b'),photo('c')]);
  d.fetcher.mockImplementationOnce(async()=>new Response(png('a'))).mockImplementationOnce(async()=>new Response('blocked',{status:403}));
  expect(await collectImportDetailPhotos(product(),kream,d)).toMatchObject({saved:2,existing:0,failed:1,total:3});
  expect(await collectImportDetailPhotos(product(),kream,d)).toMatchObject({saved:1,existing:2,failed:0,total:3});expect(d.fetcher).toHaveBeenCalledTimes(4);expect(new Set(records.map(p=>p.sourceUrl)).size).toBe(3);
 });
 it('reports a failed transaction accurately and retries with the same id without overwriting successful originals',async()=>{
  const {records,dependencies:d}=fixture([photo('a'),photo('b')]);const write=d.addProductPhotos.getMockImplementation()!;
  d.addProductPhotos.mockImplementationOnce(write).mockRejectedValueOnce(new DOMException('full','QuotaExceededError'));
  const first=await collectImportDetailPhotos(product(),kream,d);expect(first).toMatchObject({saved:1,existing:0,failed:1,total:2});expect(first.warnings[0]).toContain('저장 공간');const original=records[0],failedId=d.addProductPhotos.mock.calls[1][0][0].id;
  expect(await collectImportDetailPhotos(product(),kream,d)).toMatchObject({saved:1,existing:1,failed:0,total:2});expect(records[0]).toBe(original);expect(d.addProductPhotos.mock.calls[2][0][0].id).toBe(failedId);
 });
 it('isolates identical image URLs for two products and does not treat another product’s source as existing',async()=>{
  const {records,dependencies:d}=fixture();await collectImportDetailPhotos(product(),kream,d);const first=records[0];await collectImportDetailPhotos(product('87654321'),kream,d);
  expect(records).toHaveLength(2);expect(records[0]).toBe(first);expect(records[1].productKey).toBe(key('87654321'));expect(records[1].id).not.toBe(first.id);expect(d.fetcher).toHaveBeenCalledTimes(2);
 });
 it('rejects injected download paths and unapproved originals without fetching them',async()=>{
  const invalid=['https://evil.test/api/studio/kream?image='+encodeURIComponent(image('a')),'/api/other?image='+encodeURIComponent(image('a')),'/api/studio/kream?image=https://127.0.0.1/a.png','/api/studio/kream?image='+encodeURIComponent('https://me:secret@kream-phinf.pstatic.net/a.png'),'/api/studio/kream?image='+encodeURIComponent(image('a'))+'&url=https://kream.co.kr/social/posts/1'];
  const {dependencies:d}=fixture(invalid.map(src=>({group:'gallery',src})));expect(await collectImportDetailPhotos(product(),kream,d)).toMatchObject({saved:0,existing:0,failed:5,total:5});expect(d.fetcher).not.toHaveBeenCalled();expect(d.addProductPhotos).not.toHaveBeenCalled();
 });
 it('does not claim success for empty, style-only or blocked lists',async()=>{
  for(const photos of [[],[photo('a','style')],[photo('a','description')]]){const {dependencies:d}=fixture(photos);await expect(collectImportDetailPhotos(product(),kream,d)).rejects.toThrow('찾지 못했습니다');expect(d.fetcher).not.toHaveBeenCalled();}
  const {dependencies:d}=fixture();d.readPublicPost.mockRejectedValue(Error('공개 페이지 접근이 차단됐습니다.'));await expect(collectImportDetailPhotos(product(),kream,d)).rejects.toThrow('차단');expect(d.fetcher).not.toHaveBeenCalled();
 });
 it('rejects empty, non-image and oversized image responses while retaining valid images',async()=>{
  const {dependencies:d}=fixture([photo('a'),photo('b'),photo('c'),photo('d')]);
  d.fetcher.mockResolvedValueOnce(new Response('',{headers:{'content-type':'image/png'}})).mockResolvedValueOnce(new Response('<html>',{headers:{'content-type':'text/html'}})).mockResolvedValueOnce(new Response('large',{headers:{'content-type':'image/png','content-length':String(21*1024*1024)}}));
  expect(await collectImportDetailPhotos(product(),kream,d)).toMatchObject({saved:1,failed:3,total:4});expect(d.addProductPhotos).toHaveBeenCalledTimes(1);
 });
 it('does not write an image that could not be decoded or whose product binding changed',async()=>{
  const {dependencies:d}=fixture([photo('a'),photo('b')]);d.makePhoto.mockRejectedValueOnce(Error('사진을 읽지 못했습니다.')).mockImplementationOnce(async(blob,name,_key,extra)=>({blob,name,productKey:key('87654321'),selected:true,hidden:false,...extra}));
  expect(await collectImportDetailPhotos(product(),kream,d)).toMatchObject({saved:0,failed:2,total:2});expect(d.addProductPhotos).not.toHaveBeenCalled();
 });
 it('does not save a downloaded photo when its queued product link became stale',async()=>{
  const {dependencies:d}=fixture([photo('a'),photo('b')]);let current=true;
  d.fetcher.mockImplementation(async()=>{current=false;return new Response(png());});
  expect(await collectImportDetailPhotos(product(),kream,{...d,isCurrent:()=>current})).toMatchObject({saved:0,failed:2});
  expect(d.addProductPhotos).not.toHaveBeenCalled();expect(d.fetcher).toHaveBeenCalledTimes(1);
 });
 it('bounds each run at 40 images and downloads sequentially',async()=>{
  const {dependencies:d}=fixture(Array.from({length:45},(_,i)=>photo(String(i))));let active=0,peak=0;
  d.fetcher.mockImplementation(async()=>{peak=Math.max(peak,++active);await Promise.resolve();active--;return new Response(png());});
  const result=await collectImportDetailPhotos(product(),kream,d);expect(result).toMatchObject({saved:IMPORT_DETAIL_PHOTO_LIMIT,total:40});expect(result.warnings[0]).toContain('45장');expect(d.fetcher).toHaveBeenCalledTimes(40);expect(peak).toBe(1);
 });
 it('serializes overlapping calls for one product so a repeated import is idempotent',async()=>{
  const {records,dependencies:d}=fixture([photo('a'),photo('b')]);const [first,second]=await Promise.all([collectImportDetailPhotos(product(),kream,d),collectImportDetailPhotos(product(),kream,d)]);
  expect(first).toMatchObject({saved:2,existing:0});expect(second).toMatchObject({saved:0,existing:2});expect(records).toHaveLength(2);expect(d.fetcher).toHaveBeenCalledTimes(2);
 });
 it('waits for storage completion before reporting a save',async()=>{
  const {dependencies:d}=fixture();let finish!:()=>void,settled=false;d.addProductPhotos.mockImplementation(()=>new Promise<void>(resolve=>{finish=resolve;}));const pending=collectImportDetailPhotos(product(),kream,d).then(result=>{settled=true;return result;});
  await vi.waitFor(()=>expect(d.addProductPhotos).toHaveBeenCalled());expect(settled).toBe(false);finish();expect(await pending).toMatchObject({saved:1,failed:0});
 });
 it('times out an ignored image signal without a late write after the request eventually resolves',async()=>{
  vi.useFakeTimers();const {dependencies:d}=fixture();let finish!:(response:Response)=>void;d.fetcher.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));const pending=collectImportDetailPhotos(product(),kream,d);
  await vi.advanceTimersByTimeAsync(0);expect(d.fetcher).toHaveBeenCalledOnce();await vi.advanceTimersByTimeAsync(25_001);expect(await pending).toMatchObject({saved:0,failed:1,total:1});expect(d.fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  finish(new Response(png()));await vi.advanceTimersByTimeAsync(0);expect(d.addProductPhotos).not.toHaveBeenCalled();
 });
 it('counts already stored photos correctly when cancellation leaves some new photos unattempted',async()=>{
  const old:ImportDetailPhotoRecord={id:'old',productKey:key(),sourceUrl:image('c'),kind:'original',blob:png('c'),order:0};const {dependencies:d}=fixture([photo('a'),photo('b'),photo('c')],[old]),controller=new AbortController(),write=d.addProductPhotos.getMockImplementation()!;
  d.addProductPhotos.mockImplementation(async rows=>{await write(rows);controller.abort();});
  expect(await collectImportDetailPhotos(product(),kream,{...d,signal:controller.signal})).toMatchObject({saved:1,existing:1,failed:1,total:3});expect(d.fetcher).toHaveBeenCalledTimes(1);
 });
 it('does not read the network if the photo store cannot be read',async()=>{
  const {dependencies:d}=fixture();d.listProductPhotos.mockRejectedValue(Error('storage blocked'));await expect(collectImportDetailPhotos(product(),kream,d)).rejects.toThrow('보관함');expect(d.readPublicPost).not.toHaveBeenCalled();
 });
});
