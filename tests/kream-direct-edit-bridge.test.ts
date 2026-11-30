import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// @ts-ignore shared browser module
import {editKreamSelection} from '../public/studio/kream-edit.mjs';
// @ts-ignore shared browser module
import {mountProductBridge} from '../public/studio/product-bridge.mjs';
// @ts-ignore shared browser module
import {getPhotoJob,listProductPhotos,makePhoto,addProductPhotos} from '../public/studio/product-store.mjs';
vi.mock('../public/studio/product-store.mjs',async original=>({...await original<Record<string,unknown>>(),getPhotoJob:vi.fn(),listProductPhotos:vi.fn(),makePhoto:vi.fn(),addProductPhotos:vi.fn()}));
type Frame={blob:Blob;width?:number;height?:number}|null;
type Control={textContent:string;disabled:boolean;onclick?:()=>unknown};
const sourceUrl='https://kream-phinf.pstatic.net/untouched.png',source=new Uint8Array([137,80,78,71,0,255,13,10]);
describe('KREAM original files use the current product save transaction',()=>{
 let controls:Map<string,Control>,frame:Frame,original:Frame,postMessage:ReturnType<typeof vi.fn>,counter:number;
 beforeEach(()=>{
  vi.clearAllMocks();frame=original=null;counter=0;postMessage=vi.fn();controls=new Map();
  vi.stubGlobal('location',{origin:'https://product.test',search:'?job=job-current&embedded=1'});vi.stubGlobal('window',{parent:{postMessage},addEventListener:vi.fn()});vi.stubGlobal('confirm',()=>true);
  vi.stubGlobal('document',{body:{prepend:vi.fn()},createElement:()=>({querySelector:(selector:string)=>{if(!controls.has(selector))controls.set(selector,{textContent:'',disabled:false});return controls.get(selector);}})});
  vi.mocked(listProductPhotos).mockResolvedValue([]);vi.mocked(addProductPhotos).mockResolvedValue(undefined);
  vi.mocked(makePhoto).mockImplementation(async(blob:Blob,name:string,productKey:string,extra:object)=>({id:'new-'+(++counter),blob,name,productKey,...extra}));
 });
 afterEach(()=>vi.unstubAllGlobals());
 async function setup(productKey:string,destination?:string){
  vi.mocked(getPhotoJob).mockResolvedValue({id:'job-current',productKey,createdAt:Date.now(),photoIds:[],mode:'single',destination});
  await mountProductBridge({loadFile:vi.fn(),current:()=>frame,original:()=>original,name:()=>'kream.png',isBusy:()=>false,getState:()=>({dirty:true,busy:false}),markSaved:vi.fn(),openLogo:vi.fn(),batch:{onProductSave:vi.fn(),markSaved:vi.fn()}});
  await editKreamSelection([{index:0,src:'/api/studio/kream?image='+encodeURIComponent(sourceUrl)}],{fetchImage:async()=>new Blob([source],{type:'image/png'}),openSingle:async(file:File)=>{original={blob:file};frame={blob:new Blob(['edited'],{type:'image/png'})};return true;}});
 }
 it.each([['buyma:product-a',undefined],['library:general:v1','library']])('saves original bytes and separate edit only to %s',async(productKey,destination)=>{
  await setup(productKey!,destination);const exactOriginal=original!.blob;await controls.get('[data-save]')!.onclick!();
  expect(addProductPhotos).toHaveBeenCalledOnce();const [records,options]=vi.mocked(addProductPhotos).mock.calls[0];
  expect(records).toHaveLength(2);expect(records.every((row:{productKey:string})=>row.productKey===productKey)).toBe(true);
  expect(records[0]).toMatchObject({blob:exactOriginal,selected:false,sourceUrl});expect(new Uint8Array(await records[0].blob.arrayBuffer())).toEqual(source);
  expect(records[1]).toMatchObject({kind:'edited',parentId:records[0].id,sourceUrl});expect(await records[1].blob.text()).toBe('edited');expect(options.deselectIds).toEqual([records[0].id]);
  expect(postMessage.mock.calls.filter(([message])=>message.type==='saved').map(([message])=>message)).toEqual([expect.objectContaining({jobId:'job-current',productKey,...(destination?{destination}:{})})]);
 });
 it('retains the original File and edit after a failed transaction and permits retry',async()=>{
  await setup('buyma:product-a');const file=original!.blob;vi.mocked(addProductPhotos).mockRejectedValueOnce(new DOMException('full','QuotaExceededError'));
  await controls.get('[data-save]')!.onclick!();expect(original!.blob).toBe(file);expect(await frame!.blob.text()).toBe('edited');expect(postMessage.mock.calls.some(([message])=>message.type==='saved')).toBe(false);
  await controls.get('[data-save]')!.onclick!();expect(addProductPhotos).toHaveBeenCalledTimes(2);expect(vi.mocked(addProductPhotos).mock.calls[1][0][0]).toMatchObject({blob:file,sourceUrl});expect(postMessage.mock.calls.filter(([message])=>message.type==='saved')).toHaveLength(1);
 });
});
