import {useEffect,useRef,useState} from 'react';
import {browserStorage} from '../core/storage';
import {ANALYSIS_LOCK,ANALYSIS_PREFIX,emptyProgress,readAnalysis,runImportAnalysis,type AnalysisRecord,type AnalysisResult} from '../core/import-analysis';
import {readImports,type ImportedProduct} from '../core/buyma-import';
import {createImportPhotoQueue,emptyPhotoProgress} from '../core/import-photo-queue';
import {collectImportDetailPhotos} from '../core/import-detail-photos';
// @ts-ignore Shared with the editor's independent experiment controls.
import {isExperimentEnabled} from '../../public/studio/experimental.mjs';

export function useImportAnalysis(items:ImportedProduct[],analyze:(item:ImportedProduct,options:{deferPhotos:boolean})=>Promise<AnalysisResult>){
 const [records,setRecords]=useState<Record<string,AnalysisRecord>>({}),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [progress,setProgress]=useState(emptyProgress),[photoProgress,setPhotoProgress]=useState(emptyPhotoProgress);
 const photoQueue=useRef<ReturnType<typeof createImportPhotoQueue>|null>(null);
 const running=useRef(false),stop=useRef(false),mounted=useRef(true);
 const ids=items.map(p=>p.id).join(',');
 function refresh(){const next:Record<string,AnalysisRecord>={};let message='';for(const p of items){try{const r=readAnalysis(browserStorage,p.id);if(r)next[p.id]=r;}catch(e){message=(e as Error).message;}}setRecords(next);if(message)setError(message);}
 useEffect(()=>{refresh();const sync=(e:StorageEvent)=>{if(e.key?.startsWith(ANALYSIS_PREFIX))refresh();};window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);},[ids]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stop.current=true;photoQueue.current?.cancel();};},[]);
 useEffect(()=>{if(!progress.running&&!photoProgress.running)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[progress.running,photoProgress.running]);
 async function start(selected:ImportedProduct[]){
  if(running.current||!selected.length)return;running.current=true;stop.current=false;setError('');setNotice('');
  const split=isExperimentEnabled('splitImportQueue');setPhotoProgress(emptyPhotoProgress);
  const record=(r:AnalysisRecord)=>{if(mounted.current)setRecords(old=>({...old,[r.id]:r}));};
  const queue=split?createImportPhotoQueue({storage:browserStorage,collect:(p,url,signal,isCurrent)=>collectImportDetailPhotos(p,url,{signal,isCurrent}),onRecord:record,onProgress:p=>{if(mounted.current)setPhotoProgress(p);},shouldStop:()=>stop.current,isCurrent:item=>readImports(browserStorage).items.some(p=>p.id===item.id&&p.url===item.url&&p.sheet?.kreamUrl===item.sheet?.kreamUrl)}):null;
  photoQueue.current=queue;
  const run=async()=>{
   let cardOnly=0;
   const result=await runImportAnalysis({storage:browserStorage,items:selected,analyze:item=>analyze(item,{deferPhotos:split}),shouldStop:()=>stop.current,
    onRecord:r=>{record(r);if(r.status==='ready'&&r.result?.cardOnly&&!r.error)cardOnly++;const item=selected.find(p=>p.id===r.id);if(item&&r.status==='ready'&&r.result)queue?.enqueue(item,r.result);},onProgress:p=>{if(mounted.current)setProgress(p);}});
   const photos=await queue?.drain();
   if(mounted.current)setNotice(result.total?`상세 분석 완료 ${result.done-cardOnly}개${cardOnly?' · 목록 정보로 준비 '+cardOnly+'개':''} · 실패 ${result.failed}개${stop.current?' · 나머지는 중단했습니다.':''}. 준비된 상품의 ‘등록 준비’를 누르세요.${photos?.total?` 상세 사진 완료 ${photos.done}개 · 확인 필요 ${photos.failed}개 · 중단 ${photos.stopped}개.`:''}`:'선택한 상품은 모두 분석되어 있습니다. 저장된 결과를 사용하세요.');
  };
  try{if(navigator.locks)await navigator.locks.request(ANALYSIS_LOCK,{ifAvailable:true},async lock=>{if(!lock)throw new Error('다른 탭에서 일괄 분석 중입니다. 해당 탭에서 진행 상황을 확인하세요.');await run();});else await run();}
  catch(e){queue?.cancel();await queue?.drain().catch(()=>{});if(mounted.current)setError((e as Error).message);}
  finally{running.current=false;photoQueue.current=null;if(mounted.current){setProgress(p=>({...p,running:false,active:''}));setPhotoProgress(p=>({...p,running:false,active:''}));}}
 }
 function cancel(){stop.current=true;photoQueue.current?.cancel();setProgress(p=>({...p,stopping:true}));}
 return {records,progress,photoProgress,error,notice,start,cancel,refresh,setError};
}
