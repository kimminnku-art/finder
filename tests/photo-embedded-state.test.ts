import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// @ts-ignore shared browser module
import {mountProductBridge} from '../public/studio/product-bridge.mjs';
// @ts-ignore shared browser module
import {getPhotoJob,listProductPhotos,addProductPhotos,makePhoto} from '../public/studio/product-store.mjs';
vi.mock('../public/studio/product-store.mjs',async importOriginal=>({...await importOriginal<Record<string,unknown>>(),getPhotoJob:vi.fn(),listProductPhotos:vi.fn(),addProductPhotos:vi.fn(),makePhoto:vi.fn()}));
type Control={textContent:string;disabled:boolean;onclick?:()=>unknown};
type Frame={blob:Blob}|null;
type Result={blob:Blob;name:string;original:{blob:Blob}};
const origin='https://product.test',png=(text='source')=>new Blob([text],{type:'image/png'});
describe('embedded editor state and library destination',()=>{
 let controls:Map<string,Control>,postMessage:ReturnType<typeof vi.fn>,listeners:Set<()=>void>,editor:{dirty:boolean;busy:boolean;toolBusy?:boolean;batchDirty?:boolean;singleDirty?:boolean},frame:Frame,original:Frame,save:(results:Result[])=>Promise<void>,setLabel:ReturnType<typeof vi.fn>;
 const control=(selector:string)=>controls.get(selector)!;
 const emit=()=>{for(const fn of listeners)fn();};
 const messages=()=>postMessage.mock.calls.map(([data])=>data);
 const states=()=>messages().filter(data=>data.type==='state');
 const mount=()=>mountProductBridge({
  loadFile:async(file:File)=>{frame=original={blob:file};return true;},current:()=>frame,original:()=>original,name:()=>'image.png',isBusy:()=>false,
  getState:()=>editor,subscribeState:(fn:()=>void)=>{listeners.add(fn);return()=>listeners.delete(fn);},markSaved:()=>{editor.dirty=false;emit();},openLogo:vi.fn(),
  batch:{open:()=>true,onProductSave:(fn:typeof save)=>{save=fn;},markSaved:vi.fn(),setProductSaveLabel:setLabel},
 });
 beforeEach(()=>{
  vi.clearAllMocks();listeners=new Set();editor={dirty:false,busy:false};frame=original=null;postMessage=vi.fn();setLabel=vi.fn();
  controls=new Map(['data-status','data-title','data-save','data-back','data-logos'].map(name=>['['+name+']',{textContent:'',disabled:false}]));
  vi.stubGlobal('location',{origin,search:'?job=job-a&embedded=1'});vi.stubGlobal('window',{parent:{postMessage},addEventListener:vi.fn()});vi.stubGlobal('confirm',vi.fn(()=>true));
  vi.stubGlobal('document',{body:{prepend:vi.fn()},createElement:()=>({querySelector:control})});
  vi.mocked(getPhotoJob).mockResolvedValue({id:'job-a',productKey:'product-a',createdAt:Date.now(),photoIds:['source-a'],mode:'single'});
  vi.mocked(listProductPhotos).mockResolvedValue([{id:'source-a',productKey:'product-a',name:'source.png',blob:png()}]);
  vi.mocked(addProductPhotos).mockResolvedValue(undefined);let sequence=0;
  vi.mocked(makePhoto).mockImplementation(async(blob:Blob,name:string,productKey:string,extra:object)=>({id:'new-'+(++sequence),blob,name,productKey,...extra}));
 });
 afterEach(()=>{vi.unstubAllGlobals();});
 it('reports loading before ready, with the job and product in the same-origin envelope',async()=>{
  let finish!: (rows:unknown[])=>void;vi.mocked(listProductPhotos).mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const pending=mount();await vi.waitFor(()=>expect(states()).toHaveLength(1));
  expect(states()[0]).toMatchObject({channel:'pf-studio-v1',jobId:'job-a',productKey:'product-a',dirty:false,busy:false,saving:false,ready:false});
  finish([{id:'source-a',name:'source.png',blob:png()}]);await pending;expect(states().at(-1)).toMatchObject({ready:true,dirty:false});
  expect(postMessage.mock.calls.every(([,target])=>target===origin)).toBe(true);
 });
 it('immediately reports unapplied tool edits and processing changes, without duplicate snapshots',async()=>{
  await mount();editor.dirty=true;emit();expect(states().at(-1)).toMatchObject({dirty:true,busy:false});
  editor.busy=true;emit();expect(states().at(-1)).toMatchObject({dirty:true,busy:true});
  const count=states().length;emit();expect(states()).toHaveLength(count);
  editor={dirty:false,busy:false};emit();expect(states().at(-1)).toMatchObject({dirty:false,busy:false});
 });
 it('treats a newly uploaded photo as unsaved even before the first edit',async()=>{
  await mount();frame=original={blob:png('new upload')};emit();expect(states().at(-1)).toMatchObject({dirty:true,ready:true});
 });
 it('keeps dirty state until the transaction completes and publishes saving immediately',async()=>{
  let finish!:()=>void;vi.mocked(addProductPhotos).mockImplementation(()=>new Promise<void>(resolve=>{finish=resolve;}));await mount();
  frame={blob:png('edited')};editor.dirty=true;emit();const pending=save([{blob:frame.blob,name:'source.png',original:original!}]);
  expect(states().at(-1)).toMatchObject({dirty:true,saving:true});await vi.waitFor(()=>expect(addProductPhotos).toHaveBeenCalled());
  expect(messages().some(data=>data.type==='saved')).toBe(false);expect(states().at(-1).dirty).toBe(true);
  finish();await pending;expect(messages().filter(data=>data.type==='saved')).toHaveLength(1);expect(states().at(-1)).toMatchObject({dirty:false,saving:false,ready:true});
 });
 it('clears saving after failure while retaining the edit and permitting retry',async()=>{
  await mount();frame={blob:png('edited')};editor.dirty=true;emit();vi.mocked(addProductPhotos).mockRejectedValueOnce(new DOMException('full','QuotaExceededError'));
  const results=[{blob:frame.blob,name:'source.png',original:original!}];await expect(save(results)).rejects.toThrow();
  expect(states().at(-1)).toMatchObject({dirty:true,saving:false,ready:true});expect(messages().some(data=>data.type==='saved')).toBe(false);
  await save(results);expect(states().at(-1)).toMatchObject({dirty:false,saving:false});
 });
 it('stores general photos in their library and sends a library destination',async()=>{
  vi.mocked(getPhotoJob).mockResolvedValue({id:'job-a',productKey:'library:general',createdAt:Date.now(),photoIds:[],destination:'library'});
  await mount();expect(control('[data-save]').textContent).toBe('사진 보관함에 저장');expect(setLabel).toHaveBeenCalledWith('완료한 사진을 사진 보관함에 저장');
  original={blob:png('new original')};frame={blob:png('edited')};emit();await save([{blob:frame.blob,name:'general.png',original}]);
  expect(vi.mocked(addProductPhotos).mock.calls[0][0].every((p:{productKey:string})=>p.productKey==='library:general')).toBe(true);
  expect(messages().find(data=>data.type==='saved')).toMatchObject({jobId:'job-a',productKey:'library:general',destination:'library'});
 });
 it('keeps a failed connection unready and does not send a save notification',async()=>{
  vi.mocked(listProductPhotos).mockRejectedValue(new Error('read failed'));await mount();expect(states().at(-1)).toMatchObject({ready:false,saving:false});
  await expect(save([{blob:png(),name:'new.png',original:{blob:png()}}])).rejects.toThrow();expect(messages().some(data=>data.type==='saved')).toBe(false);
 });
 it('does not leave the editor while a tool is processing',async()=>{
  await mount();editor.busy=true;emit();control('[data-back]').onclick!();expect(messages().some(data=>data.type==='back')).toBe(false);
 });
 it('blocks the primary save while a logo, layer or creative tool is processing',async()=>{
  await mount();editor={dirty:true,busy:true,toolBusy:true};emit();await control('[data-save]').onclick!();
  expect(addProductPhotos).not.toHaveBeenCalled();expect(messages().some(data=>data.type==='saved')).toBe(false);expect(control('[data-status]').textContent).toContain('현재 작업이 끝난 뒤');expect(states().at(-1)).toMatchObject({dirty:true,busy:true,saving:false});
 });
 it('blocks batch saving when another tool is processing or the busy source is unknown',async()=>{
  await mount();const results=[{blob:png('edited'),name:'source.png',original:original!}];
  for(const toolBusy of [true,undefined]){editor={dirty:true,busy:true,toolBusy};emit();await expect(save(results)).rejects.toThrow('현재 작업이 끝난 뒤');}
  expect(addProductPhotos).not.toHaveBeenCalled();expect(messages().some(data=>data.type==='saved')).toBe(false);
 });
 it('allows the batch button’s own packing flag when all other tools are idle',async()=>{
  await mount();editor={dirty:true,busy:true,toolBusy:false,batchDirty:true};emit();await save([{blob:png('edited'),name:'source.png',original:original!}]);
  expect(addProductPhotos).toHaveBeenCalledOnce();expect(messages().filter(data=>data.type==='saved')).toHaveLength(1);
 });
 it('rechecks processing state after preparing photos and before writing the transaction',async()=>{
  await mount();vi.mocked(makePhoto).mockImplementation(async(blob:Blob,name:string,productKey:string,extra:object)=>{editor={dirty:true,busy:true,toolBusy:true};emit();return {id:'prepared',blob,name,productKey,...extra};});
  await expect(save([{blob:png('edited'),name:'source.png',original:original!}])).rejects.toThrow('현재 작업이 끝난 뒤');expect(addProductPhotos).not.toHaveBeenCalled();expect(states().at(-1)).toMatchObject({dirty:true,busy:true,saving:false});
 });
 it('uses the unified route for a direct-page fallback',async()=>{
  const directWindow:{parent?:unknown;addEventListener:ReturnType<typeof vi.fn>}={addEventListener:vi.fn()};directWindow.parent=directWindow;vi.stubGlobal('window',directWindow);
  await mount();control('[data-back]').onclick!();expect(location.href).toBe('/#image-studio');
 });
 it('keeps both workflows when the user declines to discard another unsaved result',async()=>{
  await mount();frame={blob:png('single edited')};editor={dirty:true,busy:false,singleDirty:true};emit();vi.mocked(confirm).mockReturnValue(false);
  await save([{blob:png('batch edited'),name:'batch.png',original:{blob:png('batch original')}}]);
  expect(confirm).toHaveBeenCalledOnce();expect(addProductPhotos).not.toHaveBeenCalled();expect(messages().some(data=>data.type==='saved')).toBe(false);expect(states().at(-1)).toMatchObject({dirty:true,saving:false});
 });
});
