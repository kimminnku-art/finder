import {describe,it,expect,vi} from 'vitest';
import {sheetBatch,pastedSheetRows,sheetUrl} from '../src/core/sheet-import';
import {receiveImport,readImports} from '../src/core/buyma-import';
import {analysisWorkspace,runImportAnalysis,readAnalysis,writeAnalysis,restoreAnalysis,saveAnalyzedWorkspace} from '../src/core/import-analysis';
import {analyzeSheetItem} from '../src/core/analyze-sheet-item';
import {seedImportListing} from '../src/core/seed-import-listing';
import {listingStorageKey} from '../src/core/registration';
import {emptyProduct} from '../src/core/types';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
import type {BatchWorkspace} from '../src/core/batch-listing';
import type {StorageAdapter} from '../src/core/storage';
const sheet='https://docs.google.com/spreadsheets/d/testSheetIdWithMoreThan20Chars/edit?gid=123#gid=123';
const raw='Puffa Black\tPALACE\thttps://www.buyma.com/item/124228642/\thttps://kream.co.kr/products/628473?base_product_id=628473';
const item=()=>sheetBatch(sheet,pastedSheetRows(raw,17)).items[0];
const product=()=>({...emptyProduct(),platform:'buyma',url:item().url,name:'Puffa Black',brand:'PALACE',model:'AB123',color:'Black',sizes:['S','M']});
const base=():BatchWorkspace=>({version:1,product:emptyProduct(),candidate:null,url:'',kurl:'',rows:[],selected:'',settings:defaults,packing:packingDefaults('의류'),extra:0,fast:false,feeMode:'auto',official:null,internationalShipping:shippingDefaults,saleSettings:saleDefaults,salePrices:{},fx:null});
function memory(){const data=new Map<string,unknown>();const storage:StorageAdapter={read:<T>(k:string,f:T)=>structuredClone((data.get(k)??f) as T),write(k,v){data.set(k,structuredClone(v));return true;},remove(k){data.delete(k);}};return storage;}
const api=()=>vi.fn(async(action:string)=>action==='analyze'?{product:product(),warnings:[]}:{product:{...product(),platform:'kream',url:item().sheet!.kreamUrl}});
const photos=()=>vi.fn(async()=>({saved:3,existing:0,failed:0,total:3,warnings:[]}));
describe('시트 행에서 등록 준비까지',()=>{
 it('재분석 직전 화면 버전으로 새 KREAM 연결을 덮어쓰지 않는다',async()=>{const storage=memory(),old=analysisWorkspace(product(),base());writeAnalysis(storage,{version:1,id:item().id,status:'ready',result:{workspace:old,candidates:[],warnings:[]},error:'',updatedAt:'old'});const latest=await analyzeSheetItem(item(),null,base(),api(),photos());writeAnalysis(storage,{version:1,id:item().id,status:'ready',result:latest,error:'',updatedAt:'new'});saveAnalyzedWorkspace(storage,old,[],'old');expect(restoreAnalysis(storage,item().id).workspace.candidate?.url).toBe(item().sheet!.kreamUrl);});

 it('17행의 두 링크를 같은 상품에 저장하고 가격은 추측하지 않는다',()=>{const storage=memory(),batch=sheetBatch(sheet,pastedSheetRows(raw,17));receiveImport(storage,batch);expect(readImports(storage).items[0]).toMatchObject({priceJpy:null,sheet:{row:17,kreamUrl:'https://kream.co.kr/products/628473',url:sheet}});});
 it('잘못된 링크와 중복 행을 가져오지 않고 행 번호를 유지한다',()=>{const rows=pastedSheetRows(raw+'\n'+raw+'\n제품\t브랜드\thttps://evil.test/item/124228642/\thttps://kream.co.kr/products/1',17);expect(rows.map(r=>r.row)).toEqual([17,18,19]);expect(rows[1].error).toContain('중복');expect(rows[2].error).toBeTruthy();expect(()=>sheetBatch(sheet,rows)).toThrow();});
 it('시트 출처 위조와 외부 주소를 거부한다',()=>{expect(()=>sheetUrl('https://evil.test/spreadsheets/d/testSheetIdWithMoreThan20Chars/edit?gid=1')).toThrow();const batch=sheetBatch(sheet,pastedSheetRows(raw,17));batch.items[0].sourceUrl='https://evil.test';expect(()=>receiveImport(memory(),batch)).toThrow('출처');});
 it('BUYMA 분석 후 지정 KREAM만 읽으며 상세 사진을 해당 BUYMA 상품에 저장한다',async()=>{const request=api(),collect=photos(),result=await analyzeSheetItem(item(),null,base(),request,collect);expect(request.mock.calls.map(c=>c[0])).toEqual(['analyze','product']);expect(collect).toHaveBeenCalledWith(product(),'https://kream.co.kr/products/628473');expect(result.sheet).toMatchObject({linked:true,photoCount:3,complete:true});expect(result.workspace.rows.every(r=>r.amount===null)).toBe(true);});
 it('다른 KREAM 상품 응답 또는 명확한 모델 불일치면 사진을 수집하지 않는다',async()=>{const collect=photos();const request=async(action:string)=>action==='analyze'?{product:product(),warnings:[]}:{product:{...product(),platform:'kream',url:'https://kream.co.kr/products/999'}};const result=await analyzeSheetItem(item(),null,base(),request,collect);expect(collect).not.toHaveBeenCalled();expect(result.sheet?.complete).toBe(false);});
 it('사진 재시도는 기존 분석과 사용자가 고친 사이즈·가격을 보존한다',async()=>{const first=await analyzeSheetItem(item(),null,base(),api(),photos());first.workspace.rows[0].amount=190000;first.workspace.salePrices.S=45000;first.sheet!.complete=false;const request=api(),collect=vi.fn(async()=>({saved:1,existing:3,failed:0,total:4,warnings:[]}));const again=await analyzeSheetItem(item(),first,base(),request,collect);expect(request).not.toHaveBeenCalled();expect(again.workspace.rows[0].amount).toBe(190000);expect(again.workspace.salePrices.S).toBe(45000);expect(again.sheet?.photoCount).toBe(4);});
 it('부분 사진 실패를 완료로 숨기지 않고 재시도 대상으로 남긴다',async()=>{const result=await analyzeSheetItem(item(),null,base(),api(),async()=>({saved:2,existing:0,failed:1,total:3,warnings:['1장 실패']}));expect(result.sheet).toMatchObject({photoCount:2,photoFailed:1,complete:false});});
 it('완료 상품에 시트 연결을 보완하다 실패해도 원래 분석을 잃지 않는다',async()=>{const storage=memory(),old={workspace:analysisWorkspace(product(),base()),candidates:[],warnings:[]};old.workspace.rows[0].amount=123000;writeAnalysis(storage,{version:1,id:item().id,status:'ready',result:old,error:'',updatedAt:'before'});await runImportAnalysis({storage,items:[item()],analyze:async()=>{throw Error('network')},onRecord:()=>{},onProgress:()=>{},shouldStop:()=>false});expect(readAnalysis(storage,item().id)?.status).toBe('ready');expect(restoreAnalysis(storage,item().id).workspace.rows[0].amount).toBe(123000);});
 it('등록 준비 초안을 채우되 편집한 제목·본문과 가격은 유지한다',()=>{const storage=memory(),p=product(),key=listingStorageKey(p);seedImportListing(storage,p);expect(storage.read<any>(key,{}).body).toContain('AB123');storage.write(key,{title:'내 제목',body:'직접 편집한 설명',extra:'keep'});seedImportListing(storage,p);expect(storage.read(key,{})).toEqual({title:'내 제목',body:'직접 편집한 설명',extra:'keep'});});
});
