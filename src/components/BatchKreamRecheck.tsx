import {useEffect,useRef,useState} from 'react';
import type {BatchEntry} from '../core/batch-listing';
import {kreamPriceRow} from '../core/supplier-cost';
import type {Price} from '../core/types';
import {applyCheckedSheet,checkedRows,kreamLink,requestKreamSheet,type Sheet} from '../kream-price-recheck';

type Result={entry:BatchEntry;sheet?:Sheet;error?:string};
function amount(row:Price){
 const value=kreamPriceRow(row);
 if(value.availability==='out-of-stock')return '재고 없음';
 return value.amount==null?'미확인':value.amount.toLocaleString('ko-KR')+'원';
}
export function BatchKreamRecheck({entries,onChange}:{entries:BatchEntry[];onChange:(entries:BatchEntry[],message:string)=>boolean}){
 const [results,setResults]=useState<Result[]>([]),[progress,setProgress]=useState(''),[running,setRunning]=useState(false);
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const selected=entries.filter(e=>e.included);
 async function start(){
  if(controller.current||!selected.length)return;
  const job=new AbortController();controller.current=job;setResults([]);setRunning(true);
  const cache=new Map<string,Sheet>();
  try{
   for(const [index,entry] of selected.entries()){
    if(job.signal.aborted)break;
    const url=kreamLink(entry);
    setProgress((index+1)+' / '+selected.length+' · '+(entry.draft.title||entry.workspace.product.name));
    try{
     if(!url)throw Error('연결된 KREAM 상품 주소가 없습니다.');
     const sheet=cache.get(url)??await requestKreamSheet(url,job.signal);
     if(job.signal.aborted)break;
     cache.set(url,sheet);setResults(list=>[...list,{entry,sheet}]);
    }catch(e){
     if(job.signal.aborted)break;
     const error=(e as Error).message;setResults(list=>[...list,{entry,error}]);
     if(error.startsWith('통합 확장을 업데이트')){setProgress('확장 연결을 확인한 뒤 다시 시도하세요.');return;}
    }
   }
   if(!job.signal.aborted)setProgress('재확인이 끝났습니다.');
  }finally{if(controller.current===job){controller.current=null;setRunning(false);}}
 }
 const matched=results.filter(r=>r.sheet&&checkedRows(r.entry,r.sheet).some(row=>row.matched));
 function apply(){
  const next=[...entries];
  let count=0;
  for(const {entry,sheet} of matched){
   const index=next.findIndex(e=>e.id===entry.id);
   if(index<0||next[index].updatedAt!==entry.updatedAt||!next[index].included)continue;
   next[index]=applyCheckedSheet(next[index],sheet!);count++;
  }
  if(!count){setProgress('선택 또는 상품 정보가 변경되었습니다. 다시 확인하세요.');return;}
  if(onChange(next,'선택한 '+count+'개 상품의 KREAM 가격·재고를 저장했습니다.')){
   setResults([]);setProgress(count+'개 저장 완료'+(count<matched.length?' · 선택 해제 또는 수정된 상품은 건너뛰었습니다.':''));
  }
 }
 return <details className="batch-export-errors"><summary>KREAM 가격·재고 재확인</summary>
  <p>선택한 상품의 사이즈별 즉시 구매가를 조회합니다. 편집숍을 적용한 사이즈는 KREAM 비교 가격만 갱신합니다.</p>
  <button disabled={running||!selected.length} onClick={()=>void start()}>선택한 {selected.length}개 KREAM 재확인</button>
  {running&&<button onClick={()=>{controller.current?.abort();setProgress('중단했습니다. 완료된 조회 결과를 확인하세요.');}}>중단</button>}
  <p role="status">{progress}</p>
  {results.map(({entry,sheet,error})=>{
   const rows=sheet?checkedRows(entry,sheet):[],changes=rows.filter(r=>r.changed),missing=rows.filter(r=>!r.matched);
   return <details key={entry.id}><summary>{entry.draft.title||entry.workspace.product.name} · {error?'조회 실패':'변동 '+changes.length+' / 미확인 '+missing.length}</summary>
    {error?<p>{error}</p>:<ul>{rows.map((r,i)=><li key={i}><b>{r.before.size}</b>　{r.matched?amount(r.before)+' → '+amount(r.after):'옵션 미확인 · 기존 값 유지'}{r.before.supplierOffer?' · 편집숍 원가 유지':''}</li>)}</ul>}
   </details>;
  })}
  {matched.length>0&&<button disabled={running} onClick={apply}>조회 결과를 선택 상품에 반영</button>}
 </details>;
}
