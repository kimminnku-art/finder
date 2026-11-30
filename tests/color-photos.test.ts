import {describe,it,expect,vi} from 'vitest';
import {prepareColorPhotos,type ColorPhotoRecord,type ColorPhotoDependencies} from '../src/core/color-photos';
import {emptyProduct} from '../src/core/types';
import type {ImportDetailPhotoResult} from '../src/core/import-detail-photos';
// @ts-ignore Same store ordering and visible-photo rules used by the browser.
import {assignPhotoOrders} from '../public/studio/product-store.mjs';
// @ts-ignore Same visible-photo rules used by CSV export.
import {partitionProductPhotos} from '../public/studio/photo-versions.mjs';
// @ts-ignore Shared defaults.
import {BATCH_DEFAULTS} from '../public/studio/batch-core.mjs';
const product={...emptyProduct(),url:'https://kream.co.kr/products/704806',name:'Green jacket'};
const key='url:kream.co.kr/products/704806';
function original(i:number):ColorPhotoRecord{return {id:'import-detail:'+i,productKey:key,name:'photo-'+i+'.png',blob:new Blob(['original '+i],{type:'image/png'}),kind:'original',sourceUrl:'https://kream-phinf.pstatic.net/'+i+'.png',order:i,selected:true,hidden:false};}
function fixture(count=3){
 const records=Array.from({length:count},(_,i)=>original(i)),controller=new AbortController();let sequence=0;
 const collect=vi.fn(async():Promise<ImportDetailPhotoResult>=>({saved:0,existing:count,failed:0,total:count,warnings:[]}));
 const list=vi.fn(async()=>records.map(p=>({...p})));
 const process=vi.fn<NonNullable<ColorPhotoDependencies['process']>>(async(file,_options,context)=>{context.onProgress('처리 중');return {blob:new Blob(['edited '+await file.text()],{type:'image/jpeg'}),format:'jpeg'};});
 const make=vi.fn<NonNullable<ColorPhotoDependencies['make']>>(async(blob,name,productKey,extra)=>({id:'edit-'+(++sequence),productKey,blob,name,hidden:false,...extra}));
 const add=vi.fn<NonNullable<ColorPhotoDependencies['add']>>(async(incoming,{deselectIds})=>{const ordered=assignPhotoOrders(records,incoming,deselectIds);for(const photo of records)if(deselectIds.includes(photo.id)){photo.selected=false;if(incoming.some(p=>p.parentId===photo.id))photo.keepInCurrent=false;}records.push(...ordered);});
 const update=vi.fn<NonNullable<ColorPhotoDependencies['update']>>(async(productKey,changes)=>{for(const c of changes){const p=records.find(p=>p.id===c.id&&p.productKey===productKey);if(p)Object.assign(p,c);}});
 const readPreset=vi.fn(()=>null as Record<string,unknown>|null),onProgress=vi.fn();
 const deps={collect,list,process,make,add,update,readPreset,onProgress};
 return {records,controller,deps,run:(cover=true)=>prepareColorPhotos(product,cover,controller.signal,deps)};
}
const current=(records:ColorPhotoRecord[])=>partitionProductPhotos(records).current as ColorPhotoRecord[];
describe('다른 색상 전체 사진 대표용 편집',()=>{
 it.each([true,false])('기존 상세설명 원본과 자동 편집본만 등록 선택에서 제외, 원본·수동 편집은 보존 (편집 %s)',async cover=>{
  const f=fixture(1),description={...original(9),name:'kream-704806-description-09.png'};
  const automatic={...original(10),kind:'edited',id:'old-cover',parentId:description.id,colorCoverPreset:'previous'};
  const manual={...original(11),kind:'edited',id:'manual-edit',parentId:description.id};
  const upload={...original(12),id:'upload',name:description.name};
  f.records.push(description,automatic,manual,upload);
  const result=await f.run(cover);
  expect(result).toMatchObject({count:1,complete:true});expect(f.deps.process).toHaveBeenCalledTimes(cover?1:0);
  expect(f.records.find(p=>p.id===description.id)).toMatchObject({selected:false,blob:description.blob,hidden:false});
  expect(f.records.find(p=>p.id===automatic.id)).toMatchObject({selected:false,blob:automatic.blob,hidden:false});
  expect(f.records.find(p=>p.id===manual.id)).toEqual(manual);expect(f.records.find(p=>p.id===upload.id)).toEqual(upload);
  expect(result.warnings.join(' ')).toContain('상세설명 사진 2개');
 });
 it('새 갤러리 목록만 편집하며 같은 이미지가 상세설명에도 쓰인 경우 갤러리 사진을 유지',async()=>{
  const f=fixture(3);f.records[0].name='kream-704806-description-01.png';
  f.deps.collect.mockResolvedValue({saved:0,existing:1,failed:0,total:1,warnings:[],gallerySourceUrls:[original(0).sourceUrl!]});
  expect(await f.run()).toMatchObject({count:1,editedCount:1,complete:true});expect(f.deps.process).toHaveBeenCalledTimes(1);
  expect(f.deps.process.mock.calls[0][0].name).toBe(f.records[0].name);
 });
 it('갤러리 조회가 실패하면 기존 상세설명 사진 선택도 변경하지 않음',async()=>{
  const f=fixture(1);f.records[0].name='kream-704806-description-01.png';f.deps.collect.mockRejectedValue(Error('목록 실패'));
  await expect(f.run()).rejects.toThrow('목록 실패');expect(f.deps.update).not.toHaveBeenCalled();expect(f.records[0].selected).toBe(true);
 });
 it('세 장 모두 원본 순서대로 편집하고 원본은 보존하며 편집본만 등록 선택',async()=>{
  const f=fixture(),originalBlobs=f.records.map(p=>p.blob),result=await f.run();
  expect(result).toMatchObject({count:3,editedCount:3,edited:true,failed:0,complete:true});
  expect(f.deps.process).toHaveBeenCalledTimes(3);expect(f.records.slice(0,3).map(p=>p.blob)).toEqual(originalBlobs);
  expect(current(f.records).map(p=>[p.name,p.order,p.selected])).toEqual([["photo-0-cover.jpg",0,true],["photo-1-cover.jpg",1,true],["photo-2-cover.jpg",2,true]]);
  expect(f.records.slice(0,3).every(p=>!p.selected&&p.keepInCurrent===false)).toBe(true);
  expect(f.deps.onProgress).toHaveBeenCalledWith(expect.objectContaining({index:3,total:3,name:'photo-2.png',message:'편집본 저장 · 등록에 포함'}));
 });
 it('저장 대표 설정을 한 번 읽어 전체에 적용하며 설정이 바뀌면 원본 픽셀로 다시 편집',async()=>{
  const f=fixture(2);f.deps.readPreset.mockReturnValue({...BATCH_DEFAULTS,borderWidth:22});await f.run();
  expect(f.deps.readPreset).toHaveBeenCalledTimes(1);expect(f.deps.process.mock.calls.every(c=>c[1].borderWidth===22)).toBe(true);
  f.deps.readPreset.mockReturnValue({...BATCH_DEFAULTS,borderWidth:24});await f.run();
  expect(f.deps.process).toHaveBeenCalledTimes(4);expect(await f.deps.process.mock.calls[2][0].text()).toBe('original 0');
  expect(current(f.records)).toHaveLength(2);expect(current(f.records).every(p=>p.selected)).toBe(true);
  expect(f.records.filter(p=>p.kind==='edited'&&!p.selected)).toHaveLength(2);
 });
 it('같은 설정 재시도와 동시 호출은 완료본을 재사용하고 중복을 만들지 않음',async()=>{
  const f=fixture();const [a,b]=await Promise.all([f.run(),f.run()]);expect(a.complete&&b.complete).toBe(true);
  expect(f.deps.process).toHaveBeenCalledTimes(3);expect(f.records).toHaveLength(6);
 });
 it('편집 실패는 완료로 표시하지 않고 원본 선택 유지, 재시도는 실패 사진만 처리',async()=>{
  const f=fixture(),process=f.deps.process.getMockImplementation()!;f.deps.process.mockImplementationOnce(process).mockRejectedValueOnce(Error('용량 오류'));
  expect(await f.run()).toMatchObject({editedCount:2,failed:1,complete:false});expect(f.records[1].selected).toBe(true);
  expect(await f.run()).toMatchObject({editedCount:3,failed:0,complete:true});expect(f.deps.process).toHaveBeenCalledTimes(4);
 });
 it('부분 다운로드 실패 및 부분 목록이면 편집 성공해도 전체 완료가 아님',async()=>{
  const f=fixture(2);f.deps.collect.mockResolvedValueOnce({saved:2,existing:0,failed:1,total:3,warnings:['세 번째 다운로드 실패']});
  expect(await f.run()).toMatchObject({edited:true,editedCount:2,failed:1,complete:false});
  f.deps.collect.mockResolvedValueOnce({saved:0,existing:2,failed:0,total:2,warnings:['상세 사진 목록이 일부만 반환됐습니다. 공개 상세페이지를 확인하세요.']});
  expect((await f.run()).complete).toBe(false);
 });
 it('중지 후 처리 결과를 추가 저장하지 않고 이미 완료한 편집본은 유지',async()=>{
  const f=fixture(),process=f.deps.process.getMockImplementation()!;
  f.deps.process.mockImplementationOnce(process).mockImplementationOnce(async(...args)=>{const out=await process(...args);f.controller.abort();return out;});
  await expect(f.run()).rejects.toMatchObject({name:'AbortError'});expect(f.deps.add).toHaveBeenCalledTimes(1);expect(f.deps.update).not.toHaveBeenCalled();expect(f.records[0].selected).toBe(false);expect(f.records[1].selected).toBe(true);
 });
 it('다른 상품·업로드·스타일·숨긴 원본을 처리하지 않고 같은 sourceUrl 중복 원본은 한 번만 처리',async()=>{
  const f=fixture(1);f.records.push({...original(1),sourceUrl:original(0).sourceUrl+'?type=m#preview'}, {...original(2),productKey:'url:kream.co.kr/products/1'}, {...original(3),id:'upload'}, {...original(4),id:'style:4'}, {...original(5),hidden:true});
  const untouched=f.records.slice(2).map(p=>({...p}));expect(await f.run()).toMatchObject({count:1,editedCount:1,complete:true});expect(f.deps.process).toHaveBeenCalledTimes(1);expect(f.records.slice(2,6)).toEqual(untouched);
  expect(f.records[1].selected).toBe(false);expect(current(f.records).filter(p=>p.productKey===key&&p.kind==='edited'&&p.selected)).toHaveLength(1);
 });
 it('20장 모두 편집하되 CSV에는 앞19장만 선택, 재시도에서20번째도 재편집하지 않음',async()=>{
  const f=fixture(20),r=await f.run();expect(r).toMatchObject({count:20,editedCount:20,complete:true});expect(r.warnings.join(' ')).toContain('앞 19장');
  expect(f.records.filter(p=>p.kind==='edited')).toHaveLength(20);expect(current(f.records).filter(p=>p.selected).map(p=>p.order)).toEqual(Array.from({length:19},(_,i)=>i));
  await f.run();expect(f.deps.process).toHaveBeenCalledTimes(20);
 });
 it('기존 비대상 사진 선택을 보존하고 남은 CSV 자리만 배정',async()=>{
  const f=fixture(20);f.records.push({...original(98),id:'user-upload'});const result=await f.run();
  expect(result.complete).toBe(true);expect(f.records.find(p=>p.id==='user-upload')?.selected).toBe(true);expect(current(f.records).filter(p=>p.selected)).toHaveLength(19);expect(current(f.records).filter(p=>p.kind==='edited'&&p.selected)).toHaveLength(18);
 });
 it('미선택된 20번째 편집본도 새 설정 재편집 시 원래 순서를 상속',async()=>{
  const f=fixture(20);await f.run();const previous=current(f.records).find(p=>p.order===19)!;expect(previous.selected).toBe(false);
  f.deps.readPreset.mockReturnValue({...BATCH_DEFAULTS,borderWidth:18});await f.run();
  expect(f.deps.add.mock.calls.at(-1)?.[1].deselectIds).toContain(previous.id);
  expect(current(f.records).map(p=>p.order)).toEqual(Array.from({length:20},(_,i)=>i));
  expect(current(f.records).find(p=>p.order===19)?.selected).toBe(false);
 });
 it('기존 선택으로 CSV자리가 없거나 선택 저장이 실패하면 자동 담기 불가',async()=>{
  const f=fixture(1);for(let i=1;i<=19;i++)f.records.push({...original(i),id:'user-'+i});expect((await f.run()).complete).toBe(false);expect(f.records.filter(p=>p.id.startsWith('user-')).every(p=>p.selected)).toBe(true);
  const g=fixture(1);g.deps.update.mockRejectedValueOnce(Error('저장 불가'));expect((await g.run()).complete).toBe(false);
 });
 it('수집만 요청하면 편집이나 선택 변경 없음',async()=>{const f=fixture(2);expect(await f.run(false)).toMatchObject({count:2,edited:false,editedCount:0,complete:true});expect(f.deps.process).not.toHaveBeenCalled();expect(f.deps.update).not.toHaveBeenCalled();});
});
