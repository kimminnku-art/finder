import {BATCH_LIMIT,batchQueue,type BatchEntry,type BatchQueue} from './batch-listing';

export type RegistrationTarget='title'|'body'|'price'|'photos'|'brand'|'category'|'theme'|'color'|'sizes'|'reference-sizes'|'management'|'csv';
export function issueTarget(message:string):RegistrationTarget{
 if(/관리번호/.test(message))return 'management';
 if(/상품명/.test(message))return 'title';
 if(/설명|コメント/.test(message))return 'body';
 if(/브랜드/.test(message))return 'brand';
 if(/테마/.test(message))return 'theme';
 if(/색 명칭|색 계통|색상명|색상 코드/.test(message))return 'color';
 if(/카테고리/.test(message))return 'category';
 if(/가격|판매가|기본가|단가/.test(message))return 'price';
 if(/사진|이미지/.test(message))return 'photos';
 if(/기준 사이즈|사이즈 코드/.test(message))return 'reference-sizes';
 if(/사이즈|재고/.test(message))return 'sizes';
 return 'csv';
}
// The table edits one queue while both queues share the same storage record.
export function replaceBatchQueue(entries:BatchEntry[],queue:BatchQueue,next:BatchEntry[]):BatchEntry[]{
 const retained=new Set(next.map(entry=>entry.id));
 const result:BatchEntry[]=[];
 let cursor=0;
 for(const entry of entries){
  if(batchQueue(entry)!==queue){
   if(retained.has(entry.id))throw Error('다른 탭에 같은 상품이 있습니다. 목록을 다시 확인하세요.');
   result.push(entry);
  }else if(retained.has(entry.id)){
   result.push(next[cursor++]);
  }
 }
 result.push(...next.slice(cursor));
 if(result.length>BATCH_LIMIT)throw Error('두 탭에는 합계 '+BATCH_LIMIT+'개까지 담을 수 있습니다.');
 return result;
}
export type RemovedBatchEntry={entry:BatchEntry;index:number};
export function removeBatchEntries(entries:BatchEntry[],ids:readonly string[]){
 const selected=new Set(ids);
 return {entries:entries.filter(e=>!selected.has(e.id)),removed:entries.flatMap((entry,index)=>selected.has(entry.id)?[{entry:structuredClone(entry),index}]:[])};
}
export function restoreRemovedBatch(entries:BatchEntry[],removed:RemovedBatchEntry[]){
 if(removed.some(r=>entries.some(e=>e.id===r.entry.id)))throw Error('같은 상품이 다시 담겨 있어 되돌리지 않았습니다. 현재 목록을 확인하세요.');
 if(entries.length+removed.length>BATCH_LIMIT)throw Error(`최대 ${BATCH_LIMIT}개까지 보관할 수 있습니다. 목록에 빈 공간을 만든 뒤 되돌리세요.`);
 const next=[...entries];for(const {entry,index} of [...removed].sort((a,b)=>a.index-b.index))next.splice(Math.min(index,next.length),0,entry);
 return next;
}
export function readyForBatchSelection(errors:readonly string[],duplicate:boolean,photoCount:number|undefined){return !errors.length&&!duplicate&&photoCount!==undefined&&photoCount>0&&photoCount<=19;}

export function adjacentQueueId(ids:readonly string[],current:string,direction:'next'|'previous'){
 const index=ids.indexOf(current);return index<0?undefined:ids[index+(direction==='next'?1:-1)];
}
