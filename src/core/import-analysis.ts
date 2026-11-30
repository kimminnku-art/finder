import {scopedSaleSettings} from './customs-settings';
import {buymaUrl,type ImportedProduct} from './buyma-import';
import {validProduct,validWorkspace,type BatchWorkspace} from './batch-listing';
import {emptyProduct,type Product} from './types';
import {inferCategory} from './category';
import type {StorageAdapter} from './storage';
import {packingDefaults} from './calculations';
import {kreamProductUrl} from './sheet-import';

export const ANALYSIS_PREFIX='pf.import-analysis.v1:';
export const ANALYSIS_LOCK='pf.import-analysis';
export const ANALYSIS_BATCH_LIMIT=50;
export type SheetPhotoState='queued'|'running'|'complete'|'error'|'stopped'|'blocked';
export type SheetAnalysis={kreamUrl:string;linked:boolean;photoCount:number;photoFailed:number;complete:boolean;photoState?:SheetPhotoState;photoJobId?:string};
export type AnalysisResult={workspace:BatchWorkspace;candidates:Product[];warnings:string[];sheet?:SheetAnalysis;cardOnly?:boolean};
export type AnalysisRecord={version:1;id:string;status:'queued'|'running'|'ready'|'error'|'stopped';updatedAt:string;error:string;result:AnalysisResult|null};
export type AnalysisProgress={total:number;done:number;failed:number;active:string;running:boolean;stopping:boolean};
export const emptyProgress:AnalysisProgress={total:0,done:0,failed:0,active:'',running:false,stopping:false};
export const analysisKey=(id:string)=>ANALYSIS_PREFIX+id;
export function productImportId(p:Pick<Product,'url'>){
 try{return buymaUrl(p.url).split('/')[4];}catch{}
 try{return 'kream:'+kreamProductUrl(p.url).split('/').pop();}catch{return '';}
}
export function validResult(r:unknown,id:string):r is AnalysisResult{
 if(!r||typeof r!=='object')return false;
 const v=r as AnalysisResult;
 let sheetValid=v.sheet===undefined;try{if(v.sheet)sheetValid=kreamProductUrl(v.sheet.kreamUrl)===v.sheet.kreamUrl&&typeof v.sheet.linked==='boolean'&&typeof v.sheet.complete==='boolean'&&(v.sheet.photoState===undefined||['queued','running','complete','error','stopped','blocked'].includes(v.sheet.photoState))&&(v.sheet.photoJobId===undefined||typeof v.sheet.photoJobId==='string')&&[v.sheet.photoCount,v.sheet.photoFailed].every(n=>Number.isInteger(n)&&n>=0);}catch{}
 return sheetValid&&(v.cardOnly===undefined||(v.cardOnly===true&&id.startsWith('kream:')))&&validWorkspace(v.workspace)&&productImportId(v.workspace.product)===id&&productImportId({url:v.workspace.url})===id&&Array.isArray(v.candidates)&&v.candidates.every(validProduct)&&Array.isArray(v.warnings)&&v.warnings.every(s=>typeof s==='string');
}
export function needsImportAnalysis(item:ImportedProduct,record:AnalysisRecord|null|undefined){return record?.status!=='ready'||record.result?.cardOnly===true||!!(item.sheet&&(!record.result?.sheet?.complete||record.result.sheet.kreamUrl!==item.sheet.kreamUrl));}
export function readAnalysis(storage:StorageAdapter,id:string):AnalysisRecord|null{
 const r=storage.read<AnalysisRecord|null>(analysisKey(id),null);
 if(r===null)return null;
 if(r.version!==1||r.id!==id||!['queued','running','ready','error','stopped'].includes(r.status)||typeof r.updatedAt!=='string'||typeof r.error!=='string'||(r.result!==null&&!validResult(r.result,id))||(r.status==='ready'&&!r.result))throw new Error(`상품 #${id}의 저장된 분석 결과를 읽지 못했습니다. 기존 데이터는 유지합니다.`);
 return r;
}
export function writeAnalysis(storage:StorageAdapter,r:AnalysisRecord){
 if(!/^(?:\d{5,12}|kream:[1-9]\d{0,11})$/.test(r.id)||(r.result!==null&&!validResult(r.result,r.id)))throw new Error('분석 결과의 상품 주소가 일치하지 않습니다.');
 if(!storage.write(analysisKey(r.id),r))throw new Error('분석 결과를 저장하지 못해 일괄 분석을 중단했습니다. 브라우저 저장 공간을 확인하세요.');
}
export function analysisWorkspace(p:Product,base:BatchWorkspace):BatchWorkspace{
 // Only reusable calculation preferences carry over; another item's prices and packing do not.
 return structuredClone({...base,product:p,saleSettings:scopedSaleSettings(p,scopedSaleSettings(base.product,base.saleSettings)),candidate:null,url:p.url,kurl:'',rows:p.sizes.map(size=>({size,amount:null,kind:'instant-buy' as const,source:'unavailable' as const,sourceUrl:p.url,observedAt:null,note:'구매가 입력 필요'})),selected:p.sizes[0]||'',packing:packingDefaults(p.category),extra:0,fast:false,feeMode:'auto',official:null,salePrices:{}});
}
export async function analyzeKreamImport(item:ImportedProduct,base:BatchWorkspace,loadDetail:(url:string)=>Promise<{product:Product}>,previous?:AnalysisResult|null):Promise<AnalysisResult>{
 const url=kreamProductUrl(item.url);
 if(item.source!=='kream'||productImportId({url})!==item.id)throw new Error('가져온 KREAM 상품 번호와 원본 주소가 다릅니다.');
 if(previous&&!validResult(previous,item.id))throw new Error('저장된 상품 번호와 가져온 KREAM 상품 번호가 다릅니다.');
 let product:Product|undefined,lookupError='';
 try{product=(await loadDetail(url)).product;}catch(e){lookupError=e instanceof Error?e.message:'공개 상세 조회 실패';}
 if(product&&(!validProduct(product)||product.platform!=='kream'||productImportId(product)!==item.id))throw new Error('요청한 KREAM 상품과 상세 조회 결과의 상품 번호가 다릅니다. 원본 링크를 확인하세요.');
 const cardOnly=!product?.name.trim();
 if(cardOnly&&previous)throw new Error('KREAM 상세 조회를 다시 완료하지 못했습니다. '+lookupError);
 const captured='KREAM에서 가져온 상품',category=inferCategory({categoryTexts:[item.category],titles:[item.name]});
 const detail:Product=cardOnly?{...emptyProduct(),platform:'kream',url,name:item.name,brand:item.brand,image:item.image,category:category.category,fetchedAt:item.capturedAt,provenance:{name:captured,brand:captured,image:captured,category:category.source}}:structuredClone(product!);
 detail.url=url;
 if(!detail.brand&&item.brand){detail.brand=item.brand;detail.provenance.brand=captured;}
 if(!detail.image&&item.image){detail.image=item.image;detail.provenance.image=captured;}
 detail.provenance.importStorageModel=previous?.workspace.product.provenance.importStorageModel??detail.model;
 const workspace=analysisWorkspace(detail,base);
 workspace.kurl=url;workspace.candidate=structuredClone(detail);workspace.saleSettings.saleJpy=null;
 const warnings=cardOnly?['KREAM 상세 조회에 실패해 목록에서 가져온 정보로 등록 준비를 열었습니다. '+lookupError]:[];
 if(!detail.sizes.length)warnings.push('사이즈를 확인하지 못했습니다. KREAM 구매 화면에서 확인 후 입력하세요.');
 if(previous){
  const saved=structuredClone(previous.workspace),baseline=saved.candidate;
  if(baseline&&productImportId(baseline)!==item.id)throw new Error('직접 연결한 KREAM 상품이 달라 기존 연결을 유지했습니다.');
  for(const key of ['name','model','brand','color','originalName','image'] as const){
   if(baseline&&saved.product[key]!==baseline[key]){workspace.product[key]=saved.product[key];workspace.product.provenance[key]=saved.product.provenance[key]||'직접 수정';}
  }
  if(baseline&&saved.product.category!==baseline.category){workspace.product.category=saved.product.category;workspace.product.provenance.category=saved.product.provenance.category||'수동 선택';}
  if(saved.rows.length){workspace.rows=saved.rows;workspace.selected=saved.selected;workspace.product.sizes=saved.rows.map(row=>row.size);}
  return {workspace:{...saved,product:workspace.product,candidate:workspace.candidate,kurl:url,rows:workspace.rows,selected:workspace.selected},candidates:[],warnings};
 }
 return {workspace,candidates:[],warnings,...(cardOnly?{cardOnly:true}:{})};
}
export function saveAnalyzedWorkspace(storage:StorageAdapter,w:BatchWorkspace,candidates:Product[],expectedUpdatedAt?:string){
 const id=productImportId(w.product);if(!id)return;
 const r=readAnalysis(storage,id);if(r?.status!=='ready'||!r.result)return;
 if(expectedUpdatedAt!==undefined&&r.updatedAt!==expectedUpdatedAt)return;
 writeAnalysis(storage,{...r,result:{...r.result,workspace:structuredClone(w),candidates:structuredClone(candidates)}});
}
export function restoreAnalysis(storage:StorageAdapter,id:string){
 const r=readAnalysis(storage,id);if(r?.status!=='ready'||!r.result)throw new Error('분석이 완료된 상품을 선택하세요.');
 return structuredClone(r.result);
}
export async function runImportAnalysis(options:{
 storage:StorageAdapter;items:ImportedProduct[];analyze:(item:ImportedProduct)=>Promise<AnalysisResult>;
 onRecord:(record:AnalysisRecord)=>void;onProgress:(progress:AnalysisProgress)=>void;shouldStop:()=>boolean;
 intervalMs?:number;wait?:(ms:number)=>Promise<void>;
}){
 const {storage,onRecord,onProgress,shouldStop}=options;
 const unique=[...new Map(options.items.map(p=>[p.id,p])).values()];
 if(unique.length>ANALYSIS_BATCH_LIMIT)throw new Error(`한 번에 최대 ${ANALYSIS_BATCH_LIMIT}개까지 분석할 수 있습니다.`);
 // Completed results (including user edits) are never replaced by a repeated batch click.
 const previous=new Map(unique.map(p=>[p.id,readAnalysis(storage,p.id)]));
 const items=unique.filter(p=>needsImportAnalysis(p,previous.get(p.id)));
 const progress:AnalysisProgress={...emptyProgress,total:items.length,running:true};
 const emit=(p:ImportedProduct,status:AnalysisRecord['status'],result:AnalysisResult|null=previous.get(p.id)?.result??null,error='')=>{
  const r:AnalysisRecord={version:1,id:p.id,status,result,error,updatedAt:new Date().toISOString()};
  writeAnalysis(storage,r);onRecord(r);
 };
 const report=()=>onProgress({...progress,stopping:shouldStop()});
 const wait=options.wait??(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
 try{
  for(const p of items)emit(p,'queued');report();
  for(let i=0;i<items.length;i++){
   if(shouldStop()){for(const p of items.slice(i)){const old=previous.get(p.id);emit(p,old?.result?'ready':'stopped',old?.result??null,'중단한 상품입니다. 선택 후 다시 분석할 수 있습니다.');}break;}
   const p=items[i],start=Date.now();progress.active=p.id;emit(p,'running');report();
   let result:AnalysisResult|null=null,error='';
   try{result=await options.analyze(p);if(!validResult(result,p.id))throw new Error('요청한 상품과 다른 분석 결과입니다. 원본 주소를 확인하세요.');}
   catch(e){result=null;error=e instanceof Error?e.message:'상품 분석에 실패했습니다.';}
   // Saving is outside the API catch: quota/write errors must not silently lose successful results.
   if(result){emit(p,'ready',result);progress.done++;}else{const old=previous.get(p.id);emit(p,old?.result?'ready':'error',old?.result??null,error);progress.failed++;}
   progress.active='';report();
   if(i<items.length-1&&!shouldStop())await wait(Math.max(0,(options.intervalMs??8000)-(Date.now()-start)));
  }
 }finally{progress.running=false;progress.active='';report();}
 return {...progress};
}
