import {readAnalysis,writeAnalysis,type AnalysisRecord,type AnalysisResult,type SheetPhotoState} from './import-analysis';
import type {ImportedProduct} from './buyma-import';
import type {StorageAdapter} from './storage';
import type {Product} from './types';
import type {PhotoResult} from './analyze-sheet-item';
import {kreamProductUrl} from './sheet-import';

export type PhotoQueueProgress={total:number;done:number;failed:number;stopped:number;active:string;running:boolean};
export const emptyPhotoProgress:PhotoQueueProgress={total:0,done:0,failed:0,stopped:0,active:'',running:false};
type Options={storage:StorageAdapter;collect:(product:Product,url:string,signal:AbortSignal,isCurrent:()=>boolean)=>Promise<PhotoResult>;onRecord:(record:AnalysisRecord)=>void;onProgress:(progress:PhotoQueueProgress)=>void;isCurrent?:(item:ImportedProduct)=>boolean;shouldStop:()=>boolean};

/** One photo request group at a time, independent of the existing paced information queue. */
export function createImportPhotoQueue(options:Options){
 const progress={...emptyPhotoProgress},controller=new AbortController(),seen=new Set<string>();
 let chain=Promise.resolve(),failure:unknown;
 const report=()=>options.onProgress({...progress});
 function enqueue(item:ImportedProduct,result:AnalysisResult){
  if(!item.sheet||result.sheet?.photoState!=='queued'||seen.has(item.id))return;
  seen.add(item.id);const url=result.sheet.kreamUrl,token=crypto.randomUUID();
  const initial=readAnalysis(options.storage,item.id);
  if(initial?.status!=='ready'||!initial.result?.sheet||initial.result.sheet.kreamUrl!==url)return;
  const queued={...initial,result:{...initial.result,sheet:{...initial.result.sheet,photoJobId:token}}};
  writeAnalysis(options.storage,queued);options.onRecord(queued);progress.total++;progress.running=true;report();
  const recordCurrent=()=>{const r=readAnalysis(options.storage,item.id);return r?.status==='ready'&&r.result?.sheet?.photoJobId===token&&r.result.sheet.kreamUrl===url;};
  const current=()=>{if(!recordCurrent()||options.isCurrent?.(item)===false)return false;const r=readAnalysis(options.storage,item.id)!;try{return kreamProductUrl(r.result!.workspace.kurl)===url;}catch{return false;}};
  function patch(state:SheetPhotoState,photos?:PhotoResult,error?:string){
   if(!recordCurrent())return;
   // Read the latest record and change only photo metadata. In particular keep the workspace
   // and its version unchanged: registration can be edited while this queue is downloading.
   const r=readAnalysis(options.storage,item.id)!;const previous=r.result!,sheet=previous.sheet!;
   const warnings=previous.warnings.filter(w=>!w.startsWith('사진 수집:'));
   if(error)warnings.push('사진 수집: '+error);
   if(photos)warnings.push(...photos.warnings.map(w=>'사진 수집: '+w));
   const next:AnalysisRecord={...r,result:{...previous,warnings,sheet:{...sheet,photoState:state,photoCount:photos?photos.saved+photos.existing:sheet.photoCount,photoFailed:photos?photos.failed:state==='error'?Math.max(1,sheet.photoFailed):sheet.photoFailed,complete:state==='complete'&&sheet.linked&&!!photos?.total}}};
   writeAnalysis(options.storage,next);options.onRecord(next);
  }
  chain=chain.then(async()=>{
   if(options.shouldStop()||controller.signal.aborted||failure||!current()){
    patch('stopped',undefined,'중단했습니다. 저장한 사진은 유지됩니다. 연결·사진 다시 가져오기로 이어서 수집하세요.');progress.stopped++;return;
   }
   progress.active=item.id;patch('running');report();
   let photos:PhotoResult|undefined,error='';
   try{photos=await options.collect(result.workspace.product,url,controller.signal,current);}
   catch(e){error=e instanceof Error?e.message:'상세 사진을 가져오지 못했습니다.';}
   if(options.shouldStop()||controller.signal.aborted||!current()){patch('stopped',photos,'중단했습니다. 저장한 사진은 유지되며 나머지만 다시 수집할 수 있습니다.');progress.stopped++;}
   else if(error||!photos?.total||photos.failed){patch('error',photos,error||(!photos?.total?'저장할 상세 사진이 없습니다.':'일부 사진을 가져오지 못했습니다. 다시 수집하면 누락된 사진만 추가합니다.'));progress.failed++;}
   else{patch('complete',photos);progress.done++;}
  }).catch(error=>{failure??=error;controller.abort();}).finally(()=>{progress.active='';progress.running=progress.done+progress.failed+progress.stopped<progress.total;report();});
 }
 return {enqueue,cancel(){controller.abort();},async drain(){await chain;if(failure)throw failure;return {...progress};}};
}
