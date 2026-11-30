import {describe,it,expect,vi} from 'vitest';
import {createImportPhotoQueue} from '../src/core/import-photo-queue';
import {analyzeSheetItem} from '../src/core/analyze-sheet-item';
import {analysisWorkspace,readAnalysis,restoreAnalysis,runImportAnalysis,saveAnalyzedWorkspace,writeAnalysis,type AnalysisResult} from '../src/core/import-analysis';
import {emptyProduct} from '../src/core/types';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
import type {BatchWorkspace} from '../src/core/batch-listing';
import type {ImportedProduct} from '../src/core/buyma-import';
import type {StorageAdapter} from '../src/core/storage';
const item=(id='124228642'):ImportedProduct=>({id,url:`https://www.buyma.com/item/${id}/`,name:'PALACE Puffa',brand:'PALACE',image:'',priceJpy:null,category:'',seller:'',sourceUrl:'https://www.buyma.com/r/-B11979211O1/',capturedAt:'2026-11-22',sheet:{url:'https://docs.google.com/spreadsheets/d/testSheetIdWithMoreThan20Chars/edit?gid=123#gid=123',row:17,kreamUrl:'https://kream.co.kr/products/628473'}});
const product=(p=item())=>({...emptyProduct(),platform:'buyma',url:p.url,name:p.name,brand:p.brand,model:'AB123',color:'Black',sizes:['S','M']});
const base=():BatchWorkspace=>({version:1,product:emptyProduct(),candidate:null,url:'',kurl:'',rows:[],selected:'',settings:defaults,packing:packingDefaults('의류'),extra:0,fast:false,feeMode:'auto',official:null,internationalShipping:shippingDefaults,saleSettings:saleDefaults,salePrices:{},fx:null});
const result=(p=item()):AnalysisResult=>({workspace:{...analysisWorkspace(product(p),base()),kurl:p.sheet!.kreamUrl},candidates:[],warnings:[],sheet:{kreamUrl:p.sheet!.kreamUrl,linked:true,photoCount:0,photoFailed:0,complete:false,photoState:'queued'}});
function memory(){const data=new Map<string,unknown>();const storage:StorageAdapter={read:<T>(k:string,f:T)=>structuredClone((data.get(k)??f) as T),write(k,v){data.set(k,structuredClone(v));return true;},remove(k){data.delete(k);}};return storage;}
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {promise,resolve};}
const success={saved:2,existing:0,failed:0,total:2,warnings:[]};
const stored=(storage:StorageAdapter,p=item(),r=result(p))=>writeAnalysis(storage,{version:1,id:p.id,status:'ready',updatedAt:'information-version',error:'',result:r});

describe('시험 기능: 상품 정보와 상세 사진 대기열 분리',()=>{
 it('꺼진 경로는 사진을 기다리고 켜진 경로는 사진 호출 없이 상품 정보를 반환한다',async()=>{
  const p=item(),collect=vi.fn(async()=>success),api=vi.fn(async(action:string)=>({product:action==='analyze'?product():{...product(),platform:'kream',url:p.sheet!.kreamUrl},warnings:[]}));
  const normal=await analyzeSheetItem(p,null,base(),api,collect);expect(collect).toHaveBeenCalledTimes(1);expect(normal.sheet?.complete).toBe(true);
  collect.mockClear();const split=await analyzeSheetItem(p,null,base(),api,collect,{deferPhotos:true});expect(collect).not.toHaveBeenCalled();expect(split.sheet).toMatchObject({photoState:'queued',complete:false});
 });
 it('사진이 지연돼도 다음 상품 정보를 분석하며 사진 작업은 한 상품씩 실행한다',async()=>{
  const storage=memory(),items=[item(),item('124228643')],pending=deferred<typeof success>(),photoStarted:string[]=[],wait=vi.fn(async(_ms:number)=>{}),onRecord=vi.fn();
  const queue=createImportPhotoQueue({storage,collect:async p=>{photoStarted.push(p.url);if(photoStarted.length===1)await pending.promise;return success;},onRecord,onProgress:()=>{},shouldStop:()=>false});
  const info=await runImportAnalysis({storage,items,analyze:async p=>result(p),shouldStop:()=>false,onProgress:()=>{},onRecord:r=>{if(r.status==='ready')queue.enqueue(items.find(p=>p.id===r.id)!,r.result!);},wait});
  expect(info.done).toBe(2);expect(photoStarted).toHaveLength(1);expect(wait).toHaveBeenCalledTimes(1);expect(wait.mock.calls[0][0]).toBeGreaterThan(7000);
  pending.resolve(success);expect(await queue.drain()).toMatchObject({done:2,failed:0,running:false});expect(photoStarted).toEqual(items.map(p=>p.url));
 });
 it('사진 완료는 편집 중인 구매가와 버전을 바꾸지 않고 사진 정보만 병합한다',async()=>{
  const storage=memory(),p=item(),r=result(),pending=deferred<typeof success>();stored(storage);const queue=createImportPhotoQueue({storage,collect:()=>pending.promise,onRecord:()=>{},onProgress:()=>{},shouldStop:()=>false});queue.enqueue(p,r);
  await Promise.resolve();const workspace=restoreAnalysis(storage,p.id).workspace;workspace.rows[0].amount=345000;workspace.salePrices.S=62000;saveAnalyzedWorkspace(storage,workspace,[],'information-version');
  pending.resolve(success);await queue.drain();const latest=readAnalysis(storage,p.id)!;expect(latest.updatedAt).toBe('information-version');expect(latest.result?.workspace.rows[0].amount).toBe(345000);expect(latest.result?.workspace.salePrices.S).toBe(62000);expect(latest.result?.sheet).toMatchObject({photoState:'complete',photoCount:2,complete:true});
 });
 it('늦게 끝난 사진 결과가 새 상품 연결이나 새 분석 결과를 덮지 않는다',async()=>{
  const storage=memory(),p=item(),r=result(),pending=deferred<typeof success>();stored(storage);const queue=createImportPhotoQueue({storage,collect:()=>pending.promise,onRecord:()=>{},onProgress:()=>{},shouldStop:()=>false});queue.enqueue(p,r);await Promise.resolve();
  const replacement=result();replacement.sheet!.kreamUrl='https://kream.co.kr/products/999';replacement.workspace.product.name='변경한 상품';stored(storage,p,replacement);pending.resolve(success);await queue.drain();expect(restoreAnalysis(storage,p.id)).toEqual(replacement);
 });
 it('부분 실패는 정보 완료를 유지하고 재시도 시 기존 사진을 포함해 완료로 갱신한다',async()=>{
  const storage=memory(),p=item(),r=result();stored(storage);const queue=createImportPhotoQueue({storage,collect:async()=>({...success,saved:1,failed:1,warnings:['2번 실패']}),onRecord:()=>{},onProgress:()=>{},shouldStop:()=>false});queue.enqueue(p,r);expect(await queue.drain()).toMatchObject({failed:1});expect(readAnalysis(storage,p.id)?.status).toBe('ready');expect(restoreAnalysis(storage,p.id).sheet).toMatchObject({complete:false,photoState:'error',photoCount:1});
  const next=restoreAnalysis(storage,p.id);next.sheet!.photoState='queued';stored(storage,p,next);const retry=createImportPhotoQueue({storage,collect:async()=>({...success,saved:1,existing:1}),onRecord:()=>{},onProgress:()=>{},shouldStop:()=>false});retry.enqueue(p,next);await retry.drain();expect(restoreAnalysis(storage,p.id).sheet).toMatchObject({complete:true,photoState:'complete',photoCount:2});expect(restoreAnalysis(storage,p.id).warnings).toEqual([]);
 });
 it('중단 시 실행 중인 사진 요청을 취소하고 대기 상품은 요청하지 않는다',async()=>{
  const storage=memory(),items=[item(),item('124228643')];items.forEach(p=>stored(storage,p));const collect=vi.fn((_p:unknown,_url:string,signal:AbortSignal)=>new Promise<typeof success>((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('중단','AbortError')),{once:true})));
  const queue=createImportPhotoQueue({storage,collect,onRecord:()=>{},onProgress:()=>{},shouldStop:()=>false});items.forEach(p=>queue.enqueue(p,result(p)));await Promise.resolve();queue.cancel();expect(await queue.drain()).toMatchObject({stopped:2,running:false});expect(collect).toHaveBeenCalledTimes(1);expect(items.map(p=>restoreAnalysis(storage,p.id).sheet?.photoState)).toEqual(['stopped','stopped']);
 });
 it('수집 중 사용자가 작업실 KREAM 링크를 수정하면 편집값을 보존하고 중단으로 표시한다',async()=>{
  const storage=memory(),p=item(),pending=deferred<typeof success>();stored(storage);const queue=createImportPhotoQueue({storage,collect:()=>pending.promise,onRecord:()=>{},onProgress:()=>{},shouldStop:()=>false});queue.enqueue(p,result());await Promise.resolve();
  const workspace=restoreAnalysis(storage,p.id).workspace;workspace.kurl='https://kream.co.kr/products/999';saveAnalyzedWorkspace(storage,workspace,[]);pending.resolve(success);await queue.drain();expect(restoreAnalysis(storage,p.id).workspace.kurl).toBe(workspace.kurl);expect(restoreAnalysis(storage,p.id).sheet?.photoState).toBe('stopped');
 });
 it('상품 링크가 수집 직전에 변경되면 사진을 다운로드하지 않는다',async()=>{
  const storage=memory();stored(storage);const collect=vi.fn(async()=>success),queue=createImportPhotoQueue({storage,collect,isCurrent:()=>false,onRecord:()=>{},onProgress:()=>{},shouldStop:()=>false});queue.enqueue(item(),result());await queue.drain();expect(collect).not.toHaveBeenCalled();
 });
});
