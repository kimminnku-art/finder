import {afterEach,describe,expect,it,vi} from 'vitest';
import {prepareResearchImages,storeResearchImages,type ResearchImageFile} from '../src/core/research-photo-actions';
import type {ProductImage} from '../src/core/research';
import {emptyProduct} from '../src/core/types';
const image=(order:number,extra:Partial<ProductImage>={}):ProductImage=>({id:'img-'+order,productId:'model',platform:'buyma',type:'buyma',originalUrl:`https://static.buyma.com/img/${order}.jpg`,thumbnailUrl:'',sourcePageUrl:'https://www.buyma.com/item/1/',width:100,height:100,order,accessStatus:'loaded',usagePermissionStatus:'unknown',checkedAt:'',...extra});
const blob=(text='original')=>new Blob([text],{type:'image/jpeg'});
const product=(id=1)=>({...emptyProduct(),name:'Photo product',url:`https://www.buyma.com/item/${id}/`});
const file=(order:number,extra:Partial<ProductImage>={}):ResearchImageFile=>({name:`${order}.jpg`,blob:blob(),originalBlob:blob(),image:image(order,extra)});
function store(initial:any[]=[]){const records=[...initial],list=vi.fn(async(key:string)=>records.filter(p=>p.productKey===key)),make=vi.fn(async(blob:Blob,name:string,productKey:string,extra:Record<string,unknown>)=>({blob,name,productKey,hidden:false,selected:true,...extra} as any)),add=vi.fn(async(rows:any[])=>{for(const row of rows)if(!records.some(p=>p.id===row.id))records.push(row);});return {records,dependencies:{list,make,add}};}
afterEach(()=>vi.useRealTimers());
describe('research checked image actions',()=>{
 it('fetches only supplied checked rows in cross-page order and preserves original bytes',async()=>{
  const fetcher=vi.fn<typeof fetch>(async input=>new Response(blob(String(input))));
  const result=await prepareResearchImages([image(2),image(14)],{fetcher});
  expect(result.failures).toEqual([]);expect(result.files.map(f=>f.image.order)).toEqual([2,14]);expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[0]).toEqual(['/api/studio/image?url='+encodeURIComponent(image(2).originalUrl),expect.objectContaining({credentials:'same-origin',redirect:'error'})]);
  expect(result.files[0].blob).toBe(result.files[0].originalBlob);expect(await result.files[1].blob.text()).toContain('%2F14.jpg');
 });
 it('reports individual blocked images while keeping successful rows and progress',async()=>{
  const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('blocked',{status:403})).mockResolvedValueOnce(new Response(blob()));const onProgress=vi.fn();
  const result=await prepareResearchImages([image(1),image(2)],{fetcher,onProgress});expect(result.files.map(f=>f.image.order)).toEqual([2]);expect(result.failures[0]).toContain('이미지 1:');expect(onProgress.mock.calls).toEqual([[1,2],[2,2]]);
 });
 it('rejects local addresses without fetching and deduplicates duplicate row ids',async()=>{
  const fetcher=vi.fn<typeof fetch>(async()=>new Response(blob()));
  const result=await prepareResearchImages([image(1,{originalUrl:'https://127.0.0.1/a'}),image(2),image(2)],{fetcher});expect(fetcher).toHaveBeenCalledTimes(1);expect(result.files).toHaveLength(1);expect(result.failures).toHaveLength(1);
 });
 it.each([new Response('<html>error</html>',{headers:{'content-type':'text/html'}}),new Response(null,{headers:{'content-type':'image/png'}}),new Response(blob(),{headers:{'content-length':String(21*1024*1024)}})])('rejects invalid/empty/oversized remote response %#',async response=>{
  const result=await prepareResearchImages([image(1)],{fetcher:vi.fn(async()=>response)});expect(result.files).toEqual([]);expect(result.failures).toHaveLength(1);
 });
 it('exports crop bytes while keeping the original, with clamped geometry',async()=>{
  const cropImage=vi.fn(async(_blob:Blob,_crop:import('../src/core/research').Crop)=>new Blob(['crop'],{type:'image/png'}));const result=await prepareResearchImages([image(1,{crop:{x:90,y:0,width:30,height:20}})],{fetcher:vi.fn(async()=>new Response(blob())),cropImage});
  expect(cropImage.mock.calls[0][1]).toEqual({x:90,y:0,width:10,height:20});expect(await result.files[0].blob.text()).toBe('crop');expect(await result.files[0].originalBlob.text()).toBe('original');expect(result.files[0].name).toMatch(/-crop\.png$/);
 });
 it('aborts without continuing to another selected row',async()=>{
  const controller=new AbortController(),fetcher=vi.fn<typeof fetch>(async()=>{controller.abort();return new Response(blob());});
  await expect(prepareResearchImages([image(1),image(2)],{fetcher,signal:controller.signal})).rejects.toMatchObject({name:'AbortError'});expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('bounds a stalled request and reports a retryable failure',async()=>{
  vi.useFakeTimers();const fetcher=vi.fn<typeof fetch>(async(_input,options)=>new Promise((_resolve,reject)=>options?.signal?.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')))));
  const pending=prepareResearchImages([image(1)],{fetcher});await vi.advanceTimersByTimeAsync(30_001);const result=await pending;expect(result.failures[0]).toContain('시간이 초과');expect(result.files).toEqual([]);
 });
 it('reuses an original without changing user flags and never reuses an edited photo as original',async()=>{
  const original={id:'old',productKey:'url:buyma.com/item/1',sourceUrl:image(1).originalUrl,kind:'original',blob:blob(),selected:false,hidden:true,order:8};
  const edited={...original,id:'edited',kind:'edited',sourceUrl:image(2).originalUrl};const fixture=store([original,edited]);
  const ids=await storeResearchImages(product(),[file(1),file(2)],undefined,fixture.dependencies);expect(ids[0]).toBe('old');expect(ids[1]).not.toBe('edited');expect(fixture.records[0]).toBe(original);expect(fixture.records[1]).toBe(edited);expect(fixture.dependencies.add.mock.calls[0][0]).toHaveLength(1);
 });
 it('separates product keys and repeats safely without creating duplicates',async()=>{
  const fixture=store();const first=await storeResearchImages(product(),[file(1)],undefined,fixture.dependencies);expect(await storeResearchImages(product(),[file(1)],undefined,fixture.dependencies)).toEqual(first);
  const other=await storeResearchImages(product(2),[file(1)],undefined,fixture.dependencies);expect(first).not.toEqual(other);expect(fixture.records).toHaveLength(2);
 });
 it('preserves a full original plus distinct crop variants and returns only requested crop IDs',async()=>{
  const fixture=store(),crop={x:0,y:0,width:50,height:50};const cropped={...file(1,{crop}),name:'01-crop.png',blob:new Blob(['crop'],{type:'image/png'})};
  const ids=await storeResearchImages(product(),[cropped],undefined,fixture.dependencies);expect(ids).toHaveLength(1);expect(fixture.records).toHaveLength(2);expect(fixture.records[0]).toMatchObject({kind:'original',selected:false,name:'01-original.jpg'});expect(fixture.records[0].blob).toBe(cropped.originalBlob);expect(fixture.records[1]).toMatchObject({kind:'edited',parentId:fixture.records[0].id,id:ids[0]});
  expect(await storeResearchImages(product(),[cropped],undefined,fixture.dependencies)).toEqual(ids);await storeResearchImages(product(),[{...cropped,image:{...cropped.image,crop:{...crop,x:20}}}],undefined,fixture.dependencies);expect(fixture.records).toHaveLength(3);
 });
 it('does not start storage after cancellation or report transaction failure as success',async()=>{
  const fixture=store(),controller=new AbortController();controller.abort();await expect(storeResearchImages(product(),[file(1)],controller.signal,fixture.dependencies)).rejects.toMatchObject({name:'AbortError'});expect(fixture.dependencies.add).not.toHaveBeenCalled();
  fixture.dependencies.add.mockRejectedValueOnce(Error('storage full'));await expect(storeResearchImages(product(),[file(1)],undefined,fixture.dependencies)).rejects.toThrow('storage full');expect(fixture.records).toEqual([]);
 });
});
