import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// @ts-ignore shared browser module
import {mountProductBridge} from '../public/studio/product-bridge.mjs';
// @ts-ignore shared browser module
import {getPhotoJob,listProductPhotos,addProductPhotos,makePhoto,validatePhotoJob,isPhotoJobMessage,PHOTO_JOB_TTL} from '../public/studio/product-store.mjs';

vi.mock('../public/studio/product-store.mjs',async importOriginal=>({
 ...await importOriginal<Record<string,unknown>>(),
 getPhotoJob:vi.fn(),listProductPhotos:vi.fn(),addProductPhotos:vi.fn(),makePhoto:vi.fn(),
}));

type Job={id:string;productKey:string;photoIds:string[];createdAt:number;mode?:string};
type Result={blob:Blob;name:string;original:{blob:Blob}};
type Control={textContent:string;disabled:boolean;onclick?:()=>Promise<void>|void};
const origin='https://product.test',now=1_800_000_000_000;
const newJob=(change:Partial<Job>={}):Job=>({id:'job-a',productKey:'product-a',photoIds:['source-a'],createdAt:now,mode:'single',...change});
const png=(contents='source')=>new Blob([contents],{type:'image/png'});

describe('photo job validity and iframe messages',()=>{
 it('rejects expired, missing and future timestamps at the exact 24-hour limit',()=>{
  expect(validatePhotoJob(newJob(),now).productKey).toBe('product-a');
  for(const createdAt of [now-PHOTO_JOB_TTL,now-PHOTO_JOB_TTL-1,now+1,NaN])expect(()=>validatePhotoJob(newJob({createdAt}),now)).toThrow();
  expect(()=>validatePhotoJob({...newJob(),createdAt:undefined},now)).toThrow();
 });
 it('requires the active origin, iframe, job and product for a save notification',()=>{
  const source={},job=newJob(),event={origin,source,data:{channel:'pf-studio-v1',type:'saved',jobId:job.id,productKey:job.productKey}},context={origin,source,job};
  expect(isPhotoJobMessage(event,context)).toBe(true);
  expect(isPhotoJobMessage({...event,origin:'https://other.test'},context)).toBe(false);
  expect(isPhotoJobMessage({...event,source:{}},context)).toBe(false);
  expect(isPhotoJobMessage({...event,data:{...event.data,jobId:'old-job'}},context)).toBe(false);
  expect(isPhotoJobMessage({...event,data:{...event.data,productKey:'product-b'}},context)).toBe(false);
  expect(isPhotoJobMessage(event,{...context,job:null})).toBe(false);
 });
});

describe('product bridge save lifecycle',()=>{
 let controls:Map<string,Control>,postMessage:ReturnType<typeof vi.fn>,markSaved:ReturnType<typeof vi.fn>,markBatchSaved:ReturnType<typeof vi.fn>,currentBlob:Blob,originalBlob:Blob,currentName:string,productSave:(results:Result[])=>Promise<void>,batchFiles:File[],loadFails:boolean;
 const source={id:'source-a',productKey:'product-a',name:'original.png',blob:png(),sourceUrl:'https://images.test/original.png'};
 const control=(selector:string)=>controls.get(selector)!;
 async function mount(){
  await mountProductBridge({
   loadFile:vi.fn(async(file:File)=>{if(loadFails)return false;currentBlob=file;originalBlob=file;currentName=file.name;return true;}),
   current:()=>({blob:currentBlob}),original:()=>({blob:originalBlob}),name:()=>currentName,isBusy:()=>false,
   batch:{open:(files:File[])=>{batchFiles=files;return !loadFails;},onProductSave:(fn:typeof productSave)=>{productSave=fn;},markSaved:markBatchSaved},
   markSaved,openLogo:vi.fn(),
  });
 }
 beforeEach(()=>{
  vi.clearAllMocks();vi.spyOn(Date,'now').mockReturnValue(now);
  controls=new Map(['data-status','data-title','data-save','data-back','data-logos'].map(name=>['['+name+']',{textContent:'',disabled:false}]));
  postMessage=vi.fn();markSaved=vi.fn();markBatchSaved=vi.fn();loadFails=false;batchFiles=[];
  currentBlob=png('edited');originalBlob=png('new original');currentName='new.png';
  vi.stubGlobal('location',{search:'?job=job-a',origin});
  vi.stubGlobal('window',{parent:{postMessage}});
  vi.stubGlobal('document',{body:{prepend:vi.fn()},createElement:()=>({className:'',innerHTML:'',querySelector:control})});
  vi.mocked(getPhotoJob).mockResolvedValue(newJob());vi.mocked(listProductPhotos).mockResolvedValue([source]);vi.mocked(addProductPhotos).mockResolvedValue(undefined);
  let sequence=0;vi.mocked(makePhoto).mockImplementation(async(blob:Blob,name:string,productKey:string,extra:object)=>({id:'new-'+(++sequence),blob,name,productKey,kind:'original',...extra}));
 });
 afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
 it('does not allow an expired initial job to save a subsequently opened image',async()=>{
  vi.mocked(getPhotoJob).mockResolvedValue(newJob({createdAt:now-PHOTO_JOB_TTL}));await mount();
  expect(control('[data-save]').disabled).toBe(true);
  await expect(productSave([{blob:currentBlob,name:currentName,original:{blob:originalBlob}}])).rejects.toThrow();
  expect(addProductPhotos).not.toHaveBeenCalled();expect(postMessage).not.toHaveBeenCalled();
 });
 it('invalidates the product connection when the original cannot be loaded',async()=>{
  loadFails=true;await mount();
  expect(control('[data-save]').disabled).toBe(true);
  await expect(productSave([{blob:currentBlob,name:currentName,original:{blob:originalBlob}}])).rejects.toThrow();
  expect(addProductPhotos).not.toHaveBeenCalled();
 });
 it('keeps a rejected batch import from creating an active product connection',async()=>{
  vi.mocked(getPhotoJob).mockResolvedValue(newJob({mode:'batch'}));loadFails=true;await mount();
  expect(control('[data-save]').disabled).toBe(true);
  await expect(productSave([{blob:currentBlob,name:currentName,original:{blob:originalBlob}}])).rejects.toThrow();
  expect(addProductPhotos).not.toHaveBeenCalled();
 });
 it('lets an expired job return to its photo list without saving',async()=>{
  vi.mocked(getPhotoJob).mockResolvedValue(newJob({createdAt:now-PHOTO_JOB_TTL}));vi.stubGlobal('confirm',()=>true);await mount();
  await control('[data-back]').onclick!();
  expect(postMessage).toHaveBeenCalledWith({channel:'pf-studio-v1',type:'back',jobId:'job-a',productKey:'product-a'},origin);expect(addProductPhotos).not.toHaveBeenCalled();
 });
 it('rejects missing source records instead of silently dropping photos from the job',async()=>{
  vi.mocked(listProductPhotos).mockResolvedValue([]);await mount();
  expect(control('[data-save]').disabled).toBe(true);expect(control('[data-status]').textContent).toContain('원본');
 });
 it('rechecks expiry when saving a job that was valid when opened',async()=>{
  await mount();vi.mocked(Date.now).mockReturnValue(now+PHOTO_JOB_TTL);
  await expect(productSave([{blob:currentBlob,name:currentName,original:{blob:originalBlob}}])).rejects.toThrow();
  expect(addProductPhotos).not.toHaveBeenCalled();expect(postMessage).not.toHaveBeenCalled();
 });
 it('rechecks the stored product binding and prevents a changed job from writing',async()=>{
  await mount();vi.mocked(getPhotoJob).mockResolvedValue(newJob({productKey:'product-b'}));
  await expect(productSave([{blob:currentBlob,name:currentName,original:{blob:originalBlob}}])).rejects.toThrow('상품 연결');
  expect(addProductPhotos).not.toHaveBeenCalled();
 });
 it('preserves the source link when the same loaded file is renamed',async()=>{
  await mount();currentName='renamed.png';currentBlob=png('edited');await control('[data-save]').onclick!();
  const [records,options]=vi.mocked(addProductPhotos).mock.calls[0];
  expect(records).toHaveLength(1);expect(records[0].parentId).toBe(source.id);expect(records[0].sourceUrl).toBe(source.sourceUrl);expect(options.deselectIds).toEqual([source.id]);
 });
 it('stores a same-named replacement as a separate original and preserves its exact blob',async()=>{
  await mount();const replacement=new File(['different contents'],currentName,{type:'image/png'});originalBlob=replacement;currentBlob=png('edited replacement');
  await control('[data-save]').onclick!();const [records,options]=vi.mocked(addProductPhotos).mock.calls[0];
  expect(records).toHaveLength(2);expect(records[0].blob).toBe(replacement);expect(records[0].kind).toBe('original');expect(records[0].selected).toBe(false);
  expect(records[1].parentId).toBe(records[0].id);expect(records[1].sourceUrl).toBe('');expect(options.deselectIds).not.toContain(source.id);
 });
 it('keeps the bytes and new name when an identical image is imported as another file',async()=>{
  await mount();const duplicate=new File([source.blob],'another-name.png',{type:'image/png'});originalBlob=duplicate;currentName=duplicate.name;currentBlob=png('edited duplicate');
  await control('[data-save]').onclick!();const [records,options]=vi.mocked(addProductPhotos).mock.calls[0];
  expect(records[0].blob).toBe(duplicate);expect(await records[0].blob.text()).toBe(await source.blob.text());expect(records[0].name).toBe('another-name.png');expect(records[1].parentId).toBe(records[0].id);expect(options.deselectIds).not.toContain(source.id);
 });
 it('keeps same-named batch originals distinct using file identity',async()=>{
  vi.mocked(getPhotoJob).mockResolvedValue(newJob({mode:'batch'}));await mount();
  const additional=new File(['other original'],batchFiles[0].name,{type:'image/png'});
  await productSave([batchFiles[0],additional].map(file=>({name:file.name,blob:png('edited'),original:{blob:file}})));
  const [records,options]=vi.mocked(addProductPhotos).mock.calls[0];expect(records).toHaveLength(3);
  expect(records[0].parentId).toBe(source.id);expect(records[1].blob).toBe(additional);expect(records[2].parentId).toBe(records[1].id);expect(options.deselectIds).toEqual([source.id,records[1].id]);
 });
 it('waits for the save transaction before clearing dirty state or navigating',async()=>{
  let complete!:()=>void;vi.mocked(addProductPhotos).mockImplementation(()=>new Promise<void>(resolve=>{complete=resolve;}));
  await mount();const pending=productSave([{blob:png('edited'),name:currentName,original:{blob:originalBlob}}]);
  await vi.waitFor(()=>expect(addProductPhotos).toHaveBeenCalled());expect(markSaved).not.toHaveBeenCalled();expect(markBatchSaved).not.toHaveBeenCalled();expect(postMessage).not.toHaveBeenCalled();
  complete();await pending;expect(markSaved).toHaveBeenCalledOnce();expect(markBatchSaved).toHaveBeenCalledOnce();expect(postMessage).toHaveBeenCalledWith({channel:'pf-studio-v1',type:'saved',jobId:'job-a',productKey:'product-a'},origin);
 });
 it('retains editing state and permits retry after a quota failure',async()=>{
  await mount();vi.mocked(addProductPhotos).mockRejectedValueOnce(new DOMException('full','QuotaExceededError'));
  const results=[{blob:png('edited'),name:currentName,original:{blob:originalBlob}}];await expect(productSave(results)).rejects.toThrow();
  expect(markSaved).not.toHaveBeenCalled();expect(postMessage).not.toHaveBeenCalled();expect(control('[data-status]').textContent).toContain('기존 사진은 유지');expect(control('[data-save]').disabled).toBe(false);
  await productSave(results);expect(postMessage).toHaveBeenCalledOnce();
 });
});
