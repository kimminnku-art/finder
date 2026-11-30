import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// @ts-ignore shared browser module
import {mountLogoCutout} from '../public/studio/logo-cutout.mjs';
// @ts-ignore shared browser module
import {automaticLogoCutout} from '../public/studio/logo-auto.mjs';
// @ts-ignore shared browser module
import {saveFiles} from '../public/studio/file-save.mjs';
// @ts-ignore shared browser module
import {decode} from '../public/studio/engine.mjs';
vi.mock('../public/studio/logo-auto.mjs',()=>({automaticLogoCutout:vi.fn()}));
vi.mock('../public/studio/file-save.mjs',()=>({saveFiles:vi.fn()}));
vi.mock('../public/studio/background.mjs',()=>({removeBackground:vi.fn()}));
vi.mock('../public/studio/engine.mjs',()=>({
 LIMITS:{bytes:64*1024*1024,pixels:32000000,edge:16384},
 importFile:vi.fn().mockResolvedValue({}),decode:vi.fn(),makeCanvas:(width:number,height:number)=>({width,height}),
 context:()=>({drawImage:vi.fn(),putImageData:vi.fn(),getImageData:()=>({data:new Uint8ClampedArray(16),width:2,height:2})}),canvasBlob:vi.fn().mockResolvedValue(new Blob(['png'],{type:'image/png'})),
}));
type Control={value:string;checked:boolean;hidden:boolean;width:number;height:number;dataset:Record<string,string>;onclick?:(event?:unknown)=>Promise<void>|void;onchange?:(event:unknown)=>Promise<void>;setAttribute:()=>void;focus:()=>void};
describe('manual logo editor dirty and processing state',()=>{
 let controls:Map<string,Control>,save:ReturnType<typeof vi.fn>,add:ReturnType<typeof vi.fn>,changes:{dirty:boolean;busy:boolean}[],manual:{getState:()=>{dirty:boolean;busy:boolean};reset:()=>void};
 const q=(id:string)=>{let node=controls.get(id);if(!node){node={value:'',checked:false,hidden:false,width:2,height:2,dataset:{},setAttribute:()=>{},focus:()=>{}};controls.set(id,node);}return node;};
 const upload=()=>q('brandLogoFile').onchange!({target:{files:[new File(['source'],'logo.png',{type:'image/png'})],value:''}});
 beforeEach(()=>{
  vi.clearAllMocks();controls=new Map();save=vi.fn().mockResolvedValue(undefined);add=vi.fn().mockResolvedValue(true);changes=[];
  vi.mocked(decode).mockResolvedValue({naturalWidth:2,naturalHeight:2});vi.mocked(automaticLogoCutout).mockResolvedValue({status:'transparent',pixels:new Uint8ClampedArray(16)});
  vi.mocked(saveFiles).mockResolvedValue(undefined);
  vi.stubGlobal('ImageData',class{data:unknown;constructor(data:unknown){this.data=data;}});
  manual=mountLogoCutout({root:{querySelector:(selector:string)=>q(selector.slice(1)),scrollIntoView:()=>{}},add,save,lock:vi.fn(),announce:vi.fn(),isBusy:()=>false,onChange:()=>{if(manual)changes.push({...manual.getState()});}});
 });
 afterEach(()=>{vi.unstubAllGlobals();});
 it('reports file processing immediately and marks the loaded logo unsaved',async()=>{
  let finish!:(image:object)=>void;vi.mocked(decode).mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const pending=upload();expect(manual.getState()).toEqual({dirty:false,busy:true});await vi.waitFor(()=>expect(decode).toHaveBeenCalled());
  finish({naturalWidth:2,naturalHeight:2});await pending;
  expect(manual.getState()).toEqual({dirty:true,busy:false});expect(changes).toContainEqual({dirty:false,busy:true});expect(changes.at(-1)).toEqual({dirty:true,busy:false});
 });
 it('retains the unsaved logo and clears busy after background processing fails',async()=>{
  await upload();vi.mocked(automaticLogoCutout).mockRejectedValue(new Error('cutout failed'));
  const pending=q('logoRemoveAuto').onclick!();expect(manual.getState().busy).toBe(true);await pending;
  expect(manual.getState()).toEqual({dirty:true,busy:false});
 });
 it('clears dirty only after a successful library write and marks later edits again',async()=>{
  await upload();let finish!:()=>void;save.mockImplementation(()=>new Promise<void>(resolve=>{finish=resolve;}));const pending=q('logoSave').onclick!();
  await vi.waitFor(()=>expect(save).toHaveBeenCalled());expect(manual.getState()).toEqual({dirty:true,busy:true});finish();await pending;
  expect(manual.getState()).toEqual({dirty:false,busy:false});await q('logoReset').onclick!();expect(manual.getState().dirty).toBe(true);
 });
 it('keeps dirty state after a library storage failure',async()=>{
  await upload();save.mockRejectedValue(new DOMException('full','QuotaExceededError'));await q('logoSave').onclick!();
  expect(manual.getState()).toEqual({dirty:true,busy:false});
 });
 it('keeps dirty on canceled PNG download and clears it through the successful save callback',async()=>{
  await upload();await q('logoFileSave').onclick!();expect(manual.getState().dirty).toBe(true);
  vi.mocked(saveFiles).mockImplementation(async(_files:unknown,options:{onSaved:()=>void})=>{options.onSaved();});await q('logoFileSave').onclick!();expect(manual.getState()).toEqual({dirty:false,busy:false});
 });
 it('keeps an insertion failure editable and clears dirty only when insertion succeeds',async()=>{
  await upload();add.mockResolvedValueOnce(false);await q('logoInsert').onclick!();expect(manual.getState()).toEqual({dirty:true,busy:false});
  await q('logoInsert').onclick!();expect(manual.getState()).toEqual({dirty:false,busy:false});
 });
 it('reports reset when a discarded logo is removed from the editor',async()=>{
  await upload();manual.reset();expect(manual.getState()).toEqual({dirty:false,busy:false});expect(changes.at(-1)).toEqual({dirty:false,busy:false});
 });
});
