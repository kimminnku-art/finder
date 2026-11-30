import {describe,it,expect,vi} from 'vitest';
import {analysisKey,analysisWorkspace,analyzeKreamImport,readAnalysis,restoreAnalysis,runImportAnalysis,saveAnalyzedWorkspace,writeAnalysis,type AnalysisResult,type AnalysisProgress} from '../src/core/import-analysis';
import type {BatchWorkspace} from '../src/core/batch-listing';
import type {ImportedProduct} from '../src/core/buyma-import';
import type {StorageAdapter} from '../src/core/storage';
import {defaults,packingDefaults} from '../src/core/calculations';
import {shippingDefaults,saleDefaults} from '../src/core/sales';
import {emptyProduct} from '../src/core/types';
import {listingStorageKey,patchListingText,readListingRecord,registrationBasePriceKey} from '../src/core/registration';

function item(id='128305965'):ImportedProduct{return {id,url:'https://www.buyma.com/item/'+id+'/',name:'商品 '+id,brand:'Levis',image:'',priceJpy:42800,category:'',seller:'BUYSEOUL',sourceUrl:'https://www.buyma.com/r/-B11979211O1/',capturedAt:'2026-11-12T16:00:00Z'};}
const items=['128305965','109832982','119306138','116137008','120159295'].map(item);
function base():BatchWorkspace{return {version:1,product:emptyProduct(),candidate:null,url:'',kurl:'',rows:[],selected:'',settings:defaults,packing:packingDefaults('의류'),extra:2000,fast:true,feeMode:'premium',official:null,internationalShipping:shippingDefaults,saleSettings:saleDefaults,salePrices:{S:90000},fx:null};}
function result(p=items[0]):AnalysisResult{const product={...emptyProduct(),platform:'buyma',url:p.url,name:p.name,model:'MODEL-'+p.id,sizes:['S','M'],category:'의류' as const};return {workspace:analysisWorkspace(product,base()),candidates:[],warnings:[]};}
function memory(){const data=new Map<string,unknown>();const storage:StorageAdapter={read:<T>(k:string,fallback:T)=>structuredClone((data.get(k)??fallback) as T),write(k,v){data.set(k,structuredClone(v));return true;},remove(k){data.delete(k);}};return {storage,data};}
function options(storage:StorageAdapter){return {storage,items,analyze:async(p:ImportedProduct)=>result(p),onRecord:vi.fn(),onProgress:vi.fn(),shouldStop:()=>false,intervalMs:0};}

describe('선택 상품 일괄 분석',()=>{
 it('같은 번호의 BUYMA와 KREAM을 함께 분석하고 등록 준비를 상품별로 복원한다',async()=>{
  const {storage}=memory(),buyma=item('123456');
  const url='https://kream.co.kr/products/123456';
  const kream:ImportedProduct={...buyma,source:'kream',id:'kream:123456',url,sourceUrl:url,priceJpy:null,priceKrw:75000};
  const detail={...emptyProduct(),platform:'kream',url:url+'?base_product_id=98765',name:'KREAM 재킷',sizes:['XL']};
  const previous=base();previous.saleSettings={...saleDefaults,saleJpy:52000};previous.rows=result().workspace.rows;
  const load=vi.fn(async()=>({product:detail}));
  const finished=await runImportAnalysis({...options(storage),items:[buyma,kream],analyze:p=>p.source==='kream'?analyzeKreamImport(p,previous,load):Promise.resolve(result(p))});
  expect(finished).toMatchObject({done:2,failed:0});expect(load).toHaveBeenCalledWith(url);
  const k=restoreAnalysis(storage,kream.id);
  expect(k.workspace).toMatchObject({product:{url,name:'KREAM 재킷'},candidate:{url},kurl:url,rows:[{size:'XL',amount:null}],saleSettings:{saleJpy:null},salePrices:{}});
  expect(restoreAnalysis(storage,buyma.id).workspace.product.url).toBe(buyma.url);
  k.workspace.rows[0].amount=80000;saveAnalyzedWorkspace(storage,k.workspace,k.candidates);
  expect(restoreAnalysis(storage,kream.id).workspace.rows[0].amount).toBe(80000);
  expect(restoreAnalysis(storage,buyma.id).workspace.rows[0].amount).toBeNull();
  const another={...detail,url:'https://kream.co.kr/products/98765'};
  await expect(analyzeKreamImport(kream,previous,async()=>({product:another}))).rejects.toThrow('상품 번호');
  const offline=async()=>{throw Error('공개 조회 제한');};
  const partial=await analyzeKreamImport(kream,previous,offline);
  expect(partial).toMatchObject({cardOnly:true,workspace:{kurl:url,rows:[],salePrices:{},product:{name:kream.name,model:''}}});
  expect(partial.warnings.join(' ')).toContain('공개 조회 제한');
  patchListingText(storage,listingStorageKey(partial.workspace.product),{title:'수동 제목'});
  partial.workspace.product.name='수정한 상품명';
  partial.workspace.rows=[{...k.workspace.rows[0],amount:65000}];
  partial.workspace.salePrices={XL:28000};
  const recovered=await analyzeKreamImport(kream,previous,async()=>({product:{...detail,model:'MODEL-123'}}),partial);
  expect(recovered.cardOnly).toBeUndefined();
  expect(recovered.workspace).toMatchObject({rows:[{size:'XL',amount:65000}],salePrices:{XL:28000},product:{name:'수정한 상품명',model:'MODEL-123'}});
  expect(readListingRecord(storage,listingStorageKey(recovered.workspace.product)).title).toBe('수동 제목');
  await expect(analyzeKreamImport(kream,previous,offline,partial)).rejects.toThrow('공개 조회 제한');
 });
 it('5개를 동시에 요청하지 않고 순서대로 처리하며 각각의 결과를 저장한다',async()=>{
  const {storage}=memory();let active=0,max=0;const calls:string[]=[];
  const opts=options(storage);const final=await runImportAnalysis({...opts,analyze:async p=>{active++;max=Math.max(max,active);calls.push(p.id);await Promise.resolve();active--;return result(p);}});
  expect(max).toBe(1);expect(calls).toEqual(items.map(p=>p.id));expect(final).toMatchObject({done:5,failed:0,running:false});
  for(const p of items)expect(restoreAnalysis(storage,p.id).workspace.product.url).toBe(p.url);
  expect(opts.onProgress.mock.calls.at(-1)?.[0]).toMatchObject({done:5,running:false});
 });
 it('한 상품의 실패·시간 초과 후에도 나머지 상품을 계속 분석하고 실패만 재시도한다',async()=>{
  const {storage}=memory(),analyze=vi.fn(async(p:ImportedProduct)=>{if(p.id===items[1].id)throw Error('TIMEOUT');return result(p);});
  expect(await runImportAnalysis({...options(storage),analyze})).toMatchObject({done:4,failed:1});
  expect(readAnalysis(storage,items[1].id)?.error).toBe('TIMEOUT');
  const retry=vi.fn(async(p:ImportedProduct)=>result(p));await runImportAnalysis({...options(storage),analyze:retry});
  expect(retry).toHaveBeenCalledTimes(1);expect(retry.mock.calls[0][0].id).toBe(items[1].id);
 });
 it('중단은 처리 중인 상품을 저장한 다음 적용되며 남은 상품은 나중에 재개한다',async()=>{
  const {storage}=memory();let stop=false;
  const final=await runImportAnalysis({...options(storage),shouldStop:()=>stop,analyze:async p=>{stop=true;return result(p);}});
  expect(final).toMatchObject({done:1,failed:0,running:false});expect(readAnalysis(storage,items[0].id)?.status).toBe('ready');
  expect(items.slice(1).map(p=>readAnalysis(storage,p.id)?.status)).toEqual(['stopped','stopped','stopped','stopped']);
  expect(await runImportAnalysis(options(storage))).toMatchObject({done:4,failed:0});
 });
 it('새로고침으로 남은 대기·분석 중 상태만 다시 시작하며 완료 결과를 덮어쓰지 않는다',async()=>{
  const {storage}=memory();writeAnalysis(storage,{version:1,id:items[0].id,status:'ready',result:result(),updatedAt:'before',error:''});
  for(const [i,status] of ['running','queued'].entries())writeAnalysis(storage,{version:1,id:items[i+1].id,status:status as 'running'|'queued',result:null,updatedAt:'before',error:''});
  await runImportAnalysis(options(storage));expect(readAnalysis(storage,items[0].id)?.updatedAt).toBe('before');expect(items.every(p=>readAnalysis(storage,p.id)?.status==='ready')).toBe(true);
 });
 it('중복 선택은 한 번만 처리하고 이미 완료된 상품의 원가·편집 내용을 보존한다',async()=>{
  const {storage}=memory();await runImportAnalysis({...options(storage),items:[items[0],items[0]]});
  const w=restoreAnalysis(storage,items[0].id).workspace;w.rows[0].amount=197000;w.rows[0].source='manual';w.salePrices.S=45000;
  saveAnalyzedWorkspace(storage,w,[]);const analyze=vi.fn(async(p:ImportedProduct)=>result(p));
  await runImportAnalysis({...options(storage),items:[items[0]],analyze});expect(analyze).not.toHaveBeenCalled();
  expect(restoreAnalysis(storage,items[0].id).workspace.rows[0].amount).toBe(197000);
 });
 it('상품을 바꿔 열어도 서로의 사이즈·가격·상품 설명이 섞이지 않는다',async()=>{
  const {storage}=memory();await runImportAnalysis({...options(storage),items:items.slice(0,2)});
  const a=restoreAnalysis(storage,items[0].id).workspace,b=restoreAnalysis(storage,items[1].id).workspace;
  a.rows[0].amount=197000;a.salePrices.S=45000;saveAnalyzedWorkspace(storage,a,[]);
  patchListingText(storage,listingStorageKey(a.product),{title:'商品 A',body:'説明 A'});storage.write(registrationBasePriceKey(a.product),45000);
  b.rows[0].amount=300000;b.salePrices.S=63000;saveAnalyzedWorkspace(storage,b,[]);patchListingText(storage,listingStorageKey(b.product),{title:'商品 B',body:'説明 B'});
  expect(restoreAnalysis(storage,items[0].id).workspace.salePrices.S).toBe(45000);expect(restoreAnalysis(storage,items[1].id).workspace.rows[0].amount).toBe(300000);
  expect(readListingRecord(storage,listingStorageKey(a.product)).body).toBe('説明 A');expect(readListingRecord(storage,listingStorageKey(b.product)).body).toBe('説明 B');expect(storage.read(registrationBasePriceKey(b.product),null)).toBeNull();
  a.rows[0].amount=1;expect(restoreAnalysis(storage,items[0].id).workspace.rows[0].amount).toBe(197000);
 });
 it('초기 결과에 다른 상품 원가·판매가·포장·선택 정보나 셀러 판매가를 넣지 않는다',()=>{
  const r=result().workspace;expect(r.rows.every(p=>p.amount===null)).toBe(true);expect(r.salePrices).toEqual({});expect(r).toMatchObject({extra:0,fast:false,feeMode:'auto',candidate:null,official:null});expect(r.packing).toEqual(packingDefaults('의류'));
 });
 it('KREAM 실패 경고가 있어도 BUYMA 분석 결과는 등록 준비로 열 수 있다',async()=>{
  const {storage}=memory();await runImportAnalysis({...options(storage),items:[items[0]],analyze:async p=>({...result(p),warnings:['KREAM 검색: 제한됨']})});
  expect(readAnalysis(storage,items[0].id)?.status).toBe('ready');expect(restoreAnalysis(storage,items[0].id).warnings).toContain('KREAM 검색: 제한됨');
 });
 it('서버가 다른 상품을 반환하면 완료로 저장하거나 등록 준비를 열지 않는다',async()=>{
  const {storage}=memory();await runImportAnalysis({...options(storage),items:[items[0]],analyze:async()=>result(items[1])});
  expect(readAnalysis(storage,items[0].id)?.status).toBe('error');expect(()=>restoreAnalysis(storage,items[0].id)).toThrow('완료');
 });
 it('저장 공간 부족이면 완료로 표시하지 않고 후속 요청을 중단한다',async()=>{
  const {storage}=memory();const failing={...storage,write:(key:string,v:unknown)=>(v as {status:string}).status==='ready'?false:storage.write(key,v)};
  const analyze=vi.fn(async(p:ImportedProduct)=>result(p)),progress:AnalysisProgress[]=[];
  await expect(runImportAnalysis({...options(failing),analyze,onProgress:p=>progress.push(p)})).rejects.toThrow('저장하지 못해');
  expect(analyze).toHaveBeenCalledTimes(1);expect(readAnalysis(storage,items[0].id)?.status).not.toBe('ready');expect(progress.at(-1)?.running).toBe(false);
 });
 it('손상된 저장 데이터가 있으면 원본을 보호하고 분석을 시작하지 않는다',async()=>{
  const {storage}=memory();const damaged={version:1,id:items[0].id,status:'ready',result:{workspace:{}},error:'',updatedAt:''};storage.write(analysisKey(items[0].id),damaged);
  const analyze=vi.fn(async(p:ImportedProduct)=>result(p));await expect(runImportAnalysis({...options(storage),analyze})).rejects.toThrow('기존 데이터');expect(analyze).not.toHaveBeenCalled();expect(storage.read(analysisKey(items[0].id),null)).toEqual(damaged);
 });
 it('기본 요청 간격을 지키고 최대 50개를 넘는 선택은 요청 전에 거부한다',async()=>{
  const {storage}=memory(),wait=vi.fn(async(_ms:number)=>{});await runImportAnalysis({...options(storage),items:items.slice(0,2),intervalMs:8000,wait});expect(wait).toHaveBeenCalledTimes(1);expect(wait.mock.calls[0][0]).toBeGreaterThan(7000);
  const many=Array.from({length:51},(_,i)=>item(String(10000000+i)));await expect(runImportAnalysis({...options(storage),items:many})).rejects.toThrow('최대 50');
 });
});
