import {afterEach,expect,it,vi} from 'vitest';
// @ts-ignore shared browser module
import {validateSize,importFile,LIMITS} from '../public/studio/engine.mjs';
// @ts-ignore shared browser module
import {editKreamSelection} from '../public/studio/kream-edit.mjs';
afterEach(()=>vi.unstubAllGlobals());
it.each([[8000,6000],[17000,100],[100,17000]])('reports actual %s × %s and a safe proportional replacement', (w,h)=>{
 let error:any;try{validateSize(w,h);}catch(e){error=e;}
 expect(error.code).toBe('IMAGE_DIMENSIONS');expect(error.message).toContain(w.toLocaleString('ko-KR'));
 expect(error.width).toBe(w);expect(error.height).toBe(h);
 expect(error.suggestedWidth).toBeLessThanOrEqual(LIMITS.edge);expect(error.suggestedHeight).toBeLessThanOrEqual(LIMITS.edge);
 expect(error.suggestedWidth*error.suggestedHeight).toBeLessThanOrEqual(LIMITS.pixels);
 expect(()=>validateSize(error.suggestedWidth,error.suggestedHeight)).not.toThrow();
});
it('retains exact-limit inputs and distinguishes unreadable dimensions',()=>{
 expect(()=>validateSize(8000,4000)).not.toThrow();expect(()=>validateSize(16384,1)).not.toThrow();
 expect(()=>validateSize(0,100)).toThrow('읽지 못했어요');
});
it('preserves filename and measured dimensions through import and single handoff',async()=>{
 vi.stubGlobal('Image',class{naturalWidth=8000;naturalHeight=6000;decode(){return Promise.resolve();}});
 const file=new File(['image'],'long-photo.png',{type:'image/png'});
 await expect(importFile(file)).rejects.toMatchObject({width:8000,height:6000,message:expect.stringContaining('long-photo.png')});
 const openSingle=async(f:File)=>{await importFile(f);return true;};
 await expect(editKreamSelection([{index:0,displayNumber:17,src:'/original',postId:'123',imageNumber:2}],{downloadId:'123',fetchImage:async()=>file,openSingle})).rejects.toMatchObject({photo:expect.objectContaining({displayNumber:17}),message:expect.stringContaining('목록 17번 사진 · 게시물 123의 2번')});
});
it('names an oversized file without decoding it',async()=>{
 const file=new File(['image'],'large.png',{type:'image/png'});Object.defineProperty(file,'size',{value:65*1024*1024});
 await expect(importFile(file)).rejects.toThrow('large.png: 파일 크기 65.0MB');
});
