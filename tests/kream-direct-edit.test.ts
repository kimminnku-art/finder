import {afterEach,describe,expect,it,vi} from 'vitest';
// @ts-ignore shared browser module
import {editKreamSelection,getKreamFileSource,isKreamEditFile,openKreamSingleFile,validateKreamBatchAddition} from '../public/studio/kream-edit.mjs';

const photo=(index=0)=>({index,group:'gallery',src:'/api/studio/kream?image='+encodeURIComponent(`https://kream-phinf.pstatic.net/original-${index}.png`),previewSrc:'/preview-'+index});
const png=(value='original')=>new Blob([value],{type:'image/png'});
const options=()=>({fetchImage:vi.fn(async()=>png()),validateFile:vi.fn(async(file:File)=>({blob:file,width:10,height:10})),openSingle:vi.fn(async()=>true),openBatch:vi.fn(async()=>true)});
afterEach(()=>vi.unstubAllGlobals());

describe('KREAM selection to original editor files',()=>{
 it('routes one image to the single editor with identical original bytes and validated provenance',async()=>{
  const bytes=new Uint8Array([0,255,13,10,137,80,78,71]);const o=options();o.fetchImage.mockResolvedValue(new Blob([bytes],{type:'image/png; charset=binary'}));
  expect(await editKreamSelection([photo()],o)).toBe(true);
  const file=(o.openSingle.mock.calls[0] as unknown as [File])[0];
  expect(file).toBeInstanceOf(File);expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes);expect(file.type).toBe('image/png');
  expect(o.fetchImage).toHaveBeenCalledWith(photo().src,expect.any(Object));expect(o.openBatch).not.toHaveBeenCalled();expect(o.validateFile).not.toHaveBeenCalled();
  expect(getKreamFileSource(file)).toBe('https://kream-phinf.pstatic.net/original-0.png');expect(isKreamEditFile(file)).toBe(true);
  expect(getKreamFileSource(new File([file],file.name,{type:file.type}))).toBe('');
 });
 it('validates all selected originals before passing ordered Files to batch',async()=>{
  const selected=[photo(2),photo(0)],snapshot=structuredClone(selected),o=options();o.fetchImage.mockResolvedValueOnce(png('second')).mockResolvedValueOnce(png('first'));
  expect(await editKreamSelection(selected,o)).toBe(true);
  const files=(o.openBatch.mock.calls[0] as unknown as [File[]])[0];expect(await Promise.all(files.map(file=>file.text()))).toEqual(['second','first']);
  expect(o.validateFile).toHaveBeenCalledTimes(2);expect(o.openSingle).not.toHaveBeenCalled();expect(selected).toEqual(snapshot);
 });
 it('leaves selection and editors untouched when a later original fails, then permits retry',async()=>{
  const selected=[photo(0),photo(1)],snapshot=structuredClone(selected),o=options();o.fetchImage.mockResolvedValueOnce(png()).mockRejectedValueOnce(Error('network failure'));
  await expect(editKreamSelection(selected,o)).rejects.toThrow('network failure');expect(o.openBatch).not.toHaveBeenCalled();expect(selected).toEqual(snapshot);
  expect(await editKreamSelection(selected,o)).toBe(true);expect(o.openBatch).toHaveBeenCalledOnce();
 });
 it('rejects undecodable batch input before appending any files',async()=>{
  const o=options();o.validateFile.mockRejectedValueOnce(Error('bad image'));
  await expect(editKreamSelection([photo(),photo(1)],o)).rejects.toThrow('bad image');expect(o.openBatch).not.toHaveBeenCalled();
 });
 it('accepts exactly 20 and rejects 21 before fetching any originals',async()=>{
  const o=options();expect(await editKreamSelection(Array.from({length:20},(_,i)=>photo(i)),o)).toBe(true);o.fetchImage.mockClear();o.openBatch.mockClear();
  await expect(editKreamSelection(Array.from({length:21},(_,i)=>photo(i)),o)).rejects.toThrow('20장');expect(o.fetchImage).not.toHaveBeenCalled();expect(o.openBatch).not.toHaveBeenCalled();
 });
 it('rejects input over 256MB without handing partial files to an editor',async()=>{
  const o=options(),large=png();Object.defineProperty(large,'size',{value:129*1024*1024});o.fetchImage.mockResolvedValue(large);
  await expect(editKreamSelection([photo(),photo(1)],o)).rejects.toThrow('256MB');expect(o.openBatch).not.toHaveBeenCalled();
 });
 it('only treats an explicit true callback result as successful handoff',async()=>{
  for(const result of [false,undefined]){const o={...options(),openSingle:vi.fn(async()=>result)};expect(await editKreamSelection([photo()],o)).toBe(false);}
 });
 it('ignores a late cancelled fetch while a newer request succeeds',async()=>{
  let resolve!:(blob:Blob)=>void;const old=options(),controller=new AbortController();let generation=1;
  old.fetchImage.mockImplementation(()=>new Promise<Blob>(r=>{resolve=r;}));
  const pending=editKreamSelection([photo()],{...old,signal:controller.signal,isCurrent:()=>generation===1});const failed=expect(pending).rejects.toMatchObject({name:'AbortError'});
  controller.abort();generation=2;const fresh=options();expect(await editKreamSelection([photo(1)],fresh)).toBe(true);
  resolve(png('stale'));await failed;expect(old.openSingle).not.toHaveBeenCalled();expect(fresh.openSingle).toHaveBeenCalledOnce();
 });
 it('rejects stale generations even if a fetch ignores abort',async()=>{
  let current=true;const o=options();o.fetchImage.mockImplementation(async()=>{current=false;return png();});
  await expect(editKreamSelection([photo()],{...o,isCurrent:()=>current})).rejects.toMatchObject({name:'AbortError'});expect(o.openSingle).not.toHaveBeenCalled();
 });
 it('does not attach an arbitrary host or cross-origin proxy as a source URL',async()=>{
  for(const src of ['/api/studio/kream?image=https%3A%2F%2Fevil.test%2Fx.png','https://evil.test/api/studio/kream?image=https%3A%2F%2Fkream-phinf.pstatic.net%2Fx.png']){
   const o=options();await editKreamSelection([{...photo(),src}],o);const file=(o.openSingle.mock.calls[0] as unknown as [File])[0];expect(getKreamFileSource(file)).toBe('');expect(isKreamEditFile(file)).toBe(true);
  }
 });
});

describe('atomic single-editor handoff and existing batch limits',()=>{
 it('keeps the current edit when replacement is declined',async()=>{
  const prepare=vi.fn(),commit=vi.fn(),lock=vi.fn();
  expect(await openKreamSingleFile(new File([png()],'new.png'),{hasCurrent:()=>true,confirmReplace:()=>false,prepare,commit,lock})).toBe(false);
  expect(prepare).not.toHaveBeenCalled();expect(commit).not.toHaveBeenCalled();expect(lock).not.toHaveBeenCalled();
 });
 it('does not overwrite an existing edit if decoding finishes after cancellation',async()=>{
  let finish!:(value:unknown)=>void;const controller=new AbortController(),commit=vi.fn(),lock=vi.fn(),file=new File([png()],'new.png');
  const pending=openKreamSingleFile(file,{signal:controller.signal,prepare:()=>new Promise(r=>{finish=r;}),commit,lock});const rejected=expect(pending).rejects.toMatchObject({name:'AbortError'});
  controller.abort();finish({blob:file});await rejected;expect(commit).not.toHaveBeenCalled();expect(lock.mock.calls).toEqual([[true],[false]]);
 });
 it('unlocks on decode failure and blocks a concurrent editor operation',async()=>{
  const commit=vi.fn(),lock=vi.fn(),file=new File([png()],'new.png');
  await expect(openKreamSingleFile(file,{prepare:async()=>{throw Error('decode failed');},commit,lock})).rejects.toThrow('decode failed');expect(lock.mock.calls).toEqual([[true],[false]]);expect(commit).not.toHaveBeenCalled();
  const prepare=vi.fn();await expect(openKreamSingleFile(file,{isBusy:()=>true,prepare,commit})).rejects.toThrow('현재 편집');expect(prepare).not.toHaveBeenCalled();
 });
 it('counts the existing batch before accepting new inputs, without modifying either list',()=>{
  const existing=Array.from({length:19},()=>({size:1})),incoming=[{size:1},{size:1}];
  expect(()=>validateKreamBatchAddition(existing,incoming)).toThrow('기존 일괄 사진 19장');expect(existing).toHaveLength(19);expect(incoming).toHaveLength(2);
  expect(validateKreamBatchAddition(existing,[incoming[0]])).toBe(20);
  expect(()=>validateKreamBatchAddition([{size:200*1024*1024}],[{size:57*1024*1024}])).toThrow('256MB');
 });
});


describe('웹사이트 사진 원본 편집',()=>{
 it('네이버 원본 바이트·출처를 유지하고 웹사이트 이름으로 편집기에 전달',async()=>{
  const url='https://postfiles.pstatic.net/MjAyNjExMjA/test/photo.jpg',o=options();
  await editKreamSelection([{index:0,src:'/api/studio/web-photos?image='+encodeURIComponent(url)}],{...o,downloadId:'web-naver-cityboy_kr-224215475881'});
  const file=(o.openSingle.mock.calls[0] as unknown as [File])[0];expect(file.name).toBe('web-naver-cityboy_kr-224215475881-01.png');expect(getKreamFileSource(file)).toBe(url);expect(await file.text()).toBe('original');
 });
});
