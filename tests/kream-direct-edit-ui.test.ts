import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// @ts-ignore shared browser module
import {mountKream} from '../public/studio/kream.mjs';
// @ts-ignore shared browser module
import {mountBatch} from '../public/studio/batch.mjs';
// @ts-ignore shared browser module
import {BatchJob} from '../public/studio/batch-core.mjs';
// @ts-ignore shared browser module
import {editKreamSelection} from '../public/studio/kream-edit.mjs';
// @ts-ignore shared browser module
import {readPublicPost} from '../public/studio/kream-reader.mjs';
// @ts-ignore shared browser module
import {fetchKreamImage} from '../public/studio/kream-transfer.mjs';
// @ts-ignore shared browser module
import {saveFiles} from '../public/studio/file-save.mjs';
vi.mock('../public/studio/kream-reader.mjs',()=>({readPublicPost:vi.fn()}));
vi.mock('../public/studio/kream-transfer.mjs',()=>({fetchKreamImage:vi.fn()}));
vi.mock('../public/studio/file-save.mjs',()=>({saveFiles:vi.fn()}));
vi.mock('../public/studio/kream-bridge.mjs',async original=>({...await original<Record<string,unknown>>(),bridgeRequest:vi.fn(async()=>({}))}));
vi.mock('../public/studio/engine.mjs',async original=>({...await original<Record<string,unknown>>(),importFile:vi.fn(async(file:File)=>({blob:file,width:10,height:10}))}));

class Element {
 [key:string]:any;
 children:Element[]=[];queries=new Map<string,Element>();events=new Map<string,Function[]>();
 open=false;checked=false;disabled=false;hidden=false;textContent='';value='';dataset:Record<string,unknown>={};classList={toggle:vi.fn()};
 constructor(public tagName:string){}
 querySelector(selector:string):Element{if(!this.queries.has(selector))this.queries.set(selector,new Element(selector));return this.queries.get(selector)!;}
 querySelectorAll(){return [];}
 append(...children:Element[]){this.children.push(...children);}
 prepend(...children:Element[]){this.children.unshift(...children);}
 replaceChildren(...children:Element[]){this.children=children;}
 setAttribute(){}removeAttribute(){}focus(){}decode(){return Promise.resolve();}
 addEventListener(event:string,fn:Function){this.events.set(event,[...(this.events.get(event)||[]),fn]);}
 showModal(){this.open=true;}
 close(){this.open=false;for(const fn of this.events.get('close')||[])fn();}
 after(node:Element){this.afterNode=node;}
 before(node:Element){this.beforeNode=node;}
}
const png=(text='original')=>new Blob([text],{type:'image/png'});
const photo=(index=0)=>({index,src:'/api/studio/kream?image='+encodeURIComponent(`https://kream-phinf.pstatic.net/${index}.png`),previewSrc:'/preview/'+index});
let body:Element,ids:Map<string,Element>,events:Map<string,Function[]>;
const id=(name:string)=>{if(!ids.has(name))ids.set(name,new Element(name));return ids.get(name)!;};
beforeEach(()=>{
 vi.clearAllMocks();body=new Element('body');ids=new Map();events=new Map();
 vi.stubGlobal('document',{body,createElement:(tag:string)=>new Element(tag),createTextNode:(text:string)=>Object.assign(new Element('text'),{textContent:text}),getElementById:id});
 vi.stubGlobal('window',{addEventListener:(event:string,fn:Function)=>events.set(event,[...(events.get(event)||[]),fn])});vi.stubGlobal('confirm',vi.fn(()=>true));
 vi.mocked(fetchKreamImage).mockImplementation(async(src:string)=>png(src.startsWith('/preview')?'preview':'original'));
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

async function kream(count=1,callbacks:Record<string,unknown>={}){
 const openSingle=vi.fn(async()=>true),openBatch=vi.fn(async()=>true),states:boolean[]=[];
 const api=mountKream({openSingle,openBatch,isBusy:()=>false,onChange:()=>states.push(api.getState().busy),...callbacks});
 const dialog=body.children.filter(node=>node.className==='kream-dialog').at(-1)!,q=(selector:string)=>dialog.querySelector(selector);
 vi.mocked(readPublicPost).mockResolvedValue({kind:'post',downloadId:'123',photos:Array.from({length:count},(_,i)=>photo(i))});
 api.open();q('#kreamUrl').value='https://kream.co.kr/social/posts/123';await q('form').onsubmit({preventDefault:vi.fn()});
 return {api,dialog,q,openSingle,openBatch,states,checks:()=>q('.kream-grid').children.map(card=>card.children[0])};
}
describe('KREAM direct-edit dialog contract',()=>{
 it('closes only after the explicit handoff succeeds and never requests a PC download',async()=>{
  const view=await kream();view.openSingle.mockResolvedValueOnce(false);
  await view.q('[data-edit]').onclick();expect(view.dialog.open).toBe(true);expect(view.checks().map(check=>check.checked)).toEqual([true]);
  await view.q('[data-edit]').onclick();expect(view.dialog.open).toBe(false);expect(view.q('.kream-grid').children).toHaveLength(0);expect(saveFiles).not.toHaveBeenCalled();
  expect(view.states).toContain(true);expect(view.api.getState().busy).toBe(false);
 });
 it('retains every selection and the dialog when one original fails, then retries successfully',async()=>{
  const view=await kream(2);vi.mocked(fetchKreamImage).mockImplementation(async(src:string)=>{if(src===photo(1).src)throw Error('second failed');return png();});
  await view.q('[data-edit]').onclick();expect(view.openBatch).not.toHaveBeenCalled();expect(view.dialog.open).toBe(true);expect(view.checks().map(check=>check.checked)).toEqual([true,true]);expect(view.q('.kream-error-detail').hidden).toBe(false);expect(view.q('.kream-error-detail').children[1].children[0].textContent).toContain('목록 2번 사진: second failed');
  vi.mocked(fetchKreamImage).mockResolvedValue(png('retry'));await view.q('[data-edit]').onclick();expect(view.openBatch).toHaveBeenCalledOnce();expect(view.dialog.open).toBe(false);
 });
 it('cannot hand off or clear the busy state of a newer request after cancellation',async()=>{
  const view=await kream();let finishOld!:(blob:Blob)=>void,finishNew!:(blob:Blob)=>void;
  vi.mocked(fetchKreamImage).mockImplementationOnce(()=>new Promise<Blob>(resolve=>{finishOld=resolve;})).mockImplementationOnce(()=>new Promise<Blob>(resolve=>{finishNew=resolve;}));
  const old=view.q('[data-edit]').onclick();expect(view.checks()[0].disabled).toBe(true);view.q('[data-cancel]').onclick();expect(view.checks()[0].checked).toBe(true);
  const fresh=view.q('[data-edit]').onclick();finishOld(png('old'));await old;expect(view.api.getState().busy).toBe(true);expect(view.openSingle).not.toHaveBeenCalled();
  finishNew(png('new'));await fresh;expect(view.openSingle).toHaveBeenCalledOnce();expect(await (view.openSingle.mock.calls[0] as unknown as [File])[0].text()).toBe('new');expect(view.dialog.open).toBe(false);
 });
 it('keeps selected photos available after manually closing and reopening during a transfer',async()=>{
  const view=await kream();let finish!:(blob:Blob)=>void;vi.mocked(fetchKreamImage).mockImplementationOnce(()=>new Promise<Blob>(resolve=>{finish=resolve;}));
  const pending=view.q('[data-edit]').onclick();view.dialog.close();view.api.open();finish(png());await pending;
  expect(view.dialog.open).toBe(true);expect(view.checks()[0].checked).toBe(true);expect(view.openSingle).not.toHaveBeenCalled();
 });
 it('enforces 20 selected photos and blocks a concurrently running editor',async()=>{
  const many=await kream(21);vi.mocked(fetchKreamImage).mockClear();expect(many.q('[data-edit]').disabled).toBe(true);await many.q('[data-edit]').onclick();expect(fetchKreamImage).not.toHaveBeenCalled();many.dialog.close();
  let busy=false;const view=await kream(1,{isBusy:()=>busy});busy=true;vi.mocked(fetchKreamImage).mockClear();await view.q('[data-edit]').onclick();expect(fetchKreamImage).not.toHaveBeenCalled();expect(view.dialog.open).toBe(true);expect(view.checks()[0].checked).toBe(true);
 });
});

const importedFiles=async(count:number)=>{let result:File[]=[];await editKreamSelection(Array.from({length:count},(_,i)=>photo(i)),{openSingle:async(file:File)=>{result=[file];return true;},openBatch:async(files:File[])=>{result=files;return true;}});return result;};
describe('batch integration preserves existing work and pending imported originals',()=>{
 it('marks directly imported originals dirty before editing and guards page unload',async()=>{
  const batch=mountBatch({isBusy:()=>false});expect(batch.getState().dirty).toBe(false);batch.openImportedFiles(await importedFiles(2));expect(batch.getState().dirty).toBe(true);
  const event={preventDefault:vi.fn(),returnValue:undefined};for(const fn of events.get('beforeunload')||[])fn(event);expect(event.preventDefault).toHaveBeenCalled();
  batch.markSaved();expect(batch.getState().dirty).toBe(false);
 });
 it('does not change the existing list on decline or limits, and appends in selection order after confirmation',async()=>{
  const batch=mountBatch({isBusy:()=>false}),original=new File([png('local')],'local.png',{type:'image/png'});batch.open([original]);const files=await importedFiles(2);
  vi.mocked(confirm).mockReturnValueOnce(false);expect(batch.openImportedFiles(files)).toBe(false);expect(id('batchCount').textContent).toBe('1 / 20');expect(batch.getState().dirty).toBe(false);
  expect(()=>batch.openImportedFiles(Array.from({length:20},()=>files[0]))).toThrow('21장');expect(id('batchCount').textContent).toBe('1 / 20');
  expect(batch.openImportedFiles(files)).toBe(true);expect(id('batchCount').textContent).toBe('3 / 20');
  const names=id('batchList').children.map(card=>card.children[2].children[0].textContent);expect(names).toEqual(['local.png',...files.map(file=>file.name)]);
 });
 it('does not append files when cancelled, stale, or another tool is processing',async()=>{
  let busy=false;const batch=mountBatch({isBusy:()=>busy}),files=await importedFiles(2),controller=new AbortController();controller.abort();
  expect(batch.openImportedFiles(files,{signal:controller.signal})).toBe(false);expect(batch.openImportedFiles(files,{isCurrent:()=>false})).toBe(false);
  busy=true;expect(()=>batch.openImportedFiles(files)).toThrow('현재 편집');expect(id('batchCount').textContent).toBe('0 / 20');
 });
 it('confirms leaving pending inputs before saving completed batch results',async()=>{
  const batch=mountBatch({isBusy:()=>false}),save=vi.fn();batch.onProductSave(save);batch.openImportedFiles(await importedFiles(2));
  for(const [key,value] of Object.entries({batchNoticeSizeMode:'auto',batchBorderWidth:'12',batchColor:'#000000',batchFormat:'jpeg',batchQuality:'92',batchResizeMode:'box',batchWidth:'1200',batchHeight:'1200',batchFit:'contain',batchMaxKB:'500'}))id(key).value=value;
  vi.spyOn(BatchJob.prototype,'run').mockImplementation(async function(this:any,_options:unknown,{onChange}:any){this.items[0].status='done';this.items[0].result={blob:png('edited'),thumbnail:png(),width:10,height:10,format:'png'};onChange();});
  await id('batchRun').onclick();vi.mocked(confirm).mockReturnValueOnce(false);await id('batchZip').afterNode.onclick();expect(save).not.toHaveBeenCalled();expect(batch.getState().dirty).toBe(true);
  vi.mocked(confirm).mockReturnValueOnce(true);await id('batchZip').afterNode.onclick();expect(save).toHaveBeenCalledOnce();expect(save.mock.calls[0][0]).toHaveLength(1);expect(save.mock.calls[0][0][0].original.blob).toBeInstanceOf(File);
 });
});


describe('네이버 블로그 사진 선택',()=>{
 it('본문 사진만 사용자가 선택해 바로 편집하고 기존 KREAM 추가 목록은 숨김',async()=>{
  const view=await kream();
  const url='https://postfiles.pstatic.net/MjAyNjExMjA/test/photo.jpg';
  view.q('#kreamUrl').value='https://blog.naver.com/cityboy_kr/224215475881';view.q('#kreamUrl').oninput();
  vi.mocked(readPublicPost).mockResolvedValue({kind:'web',downloadId:'web-naver-cityboy_kr-224215475881',title:'블로그 사진',post:view.q('#kreamUrl').value,photos:[{index:0,src:'/api/studio/web-photos?image='+encodeURIComponent(url),previewSrc:'/preview/web'}]});
  await view.q('form').onsubmit({preventDefault:vi.fn()});
  expect(view.q('.kream-paging').hidden).toBe(true);expect(view.q('[data-kream-options]').hidden).toBe(true);expect(view.checks()[0].checked).toBe(false);expect(view.q('.kream-status').textContent).toContain('블로그 사진');
  view.checks()[0].checked=true;view.checks()[0].onchange();await view.q('[data-edit]').onclick();
  expect(view.openSingle).toHaveBeenCalledOnce();expect(view.dialog.open).toBe(false);expect(saveFiles).not.toHaveBeenCalled();
 });
});


it('문제 사진의 썸네일을 표시하고 그 사진만 선택 해제한다',async()=>{
 const view=await kream(3);
 vi.mocked(fetchKreamImage).mockResolvedValueOnce(png()).mockRejectedValueOnce(Error('원본 8,000 × 6,000px 크기 초과'));
 await view.q('[data-edit]').onclick();
 const panel=view.q('.kream-error-detail');
 expect(panel.hidden).toBe(false);expect(panel.children[0].src).toBe(view.q('.kream-grid').children[1].children[1].src);
 expect(panel.children[1].children[0].textContent).toContain('목록 2번 사진');
 expect(panel.children[1].children[0].textContent).toContain('8,000 × 6,000px');
 expect(view.checks().map(c=>c.checked)).toEqual([true,true,true]);
 panel.children[1].children[2].onclick();
 expect(view.checks().map(c=>c.checked)).toEqual([true,false,true]);expect(panel.hidden).toBe(true);
 expect(view.openBatch).not.toHaveBeenCalled();expect(view.q('[data-edit]').disabled).toBe(false);
});
