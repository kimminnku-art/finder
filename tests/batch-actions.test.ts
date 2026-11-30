import {describe,it,expect} from 'vitest';
import {replaceBatchQueue,removeBatchEntries,restoreRemovedBatch,readyForBatchSelection,adjacentQueueId,issueTarget} from '../src/core/batch-actions';
import type {BatchEntry} from '../src/core/batch-listing';
const entries=(n:number)=>Array.from({length:n},(_,i)=>({id:String(i),included:i%2===0,draft:{title:'상품 '+i},workspace:{product:{name:'상품 '+i}}}) as BatchEntry);
describe('탭별 출품 목록 저장',()=>{
 const [a,b,c]=entries(3).map((entry,i)=>({...entry,queue:i===1?'listing' as const:'unpriced' as const,draft:{...entry.draft,sizes:[],basePriceJpy:i===1?50000:null}}));
 it('미계산 탭의 수정·제외·복원은 다른 탭의 선택과 상품을 보존한다',()=>{
  const edited={...a,included:false,draft:{...a.draft,basePriceJpy:45000}};
  const updated=replaceBatchQueue([a,b,c],'unpriced',[edited,c]);
  expect(updated).toEqual([edited,b,c]);expect(updated[1]).toBe(b);
  const removed=replaceBatchQueue(updated,'unpriced',[c]);expect(removed).toEqual([b,c]);
  const restored=replaceBatchQueue(removed,'unpriced',[edited,c]);
  expect(restored.filter(e=>e.queue==='unpriced')).toEqual([edited,c]);expect(restored.filter(e=>e.queue==='listing')).toEqual([b]);
 });
 it('다른 탭의 같은 상품을 덮어쓸 수 없다',()=>{
  expect(()=>replaceBatchQueue([a,b,c],'unpriced',[a,b,c])).toThrow('다른 탭');
 });
});
describe('선택 상품 목록 빼기',()=>{
 it('선택한 50개만 제외하고 원본·미선택 행을 바꾸지 않으며 원순서 복원',()=>{const original=entries(100),snapshot=structuredClone(original),result=removeBatchEntries(original,original.filter(e=>e.included).map(e=>e.id));expect(original).toEqual(snapshot);expect(result.entries.map(e=>e.id)).toEqual(original.filter(e=>!e.included).map(e=>e.id));expect(restoreRemovedBatch(result.entries,result.removed)).toEqual(original);});
 it('전체 빼기와 되돌리기, 빈 선택',()=>{const original=entries(3),result=removeBatchEntries(original,original.map(e=>e.id));expect(result.entries).toEqual([]);expect(restoreRemovedBatch([],result.removed)).toEqual(original);expect(removeBatchEntries(original,[])).toEqual({entries:original,removed:[]});});
 it('되돌리기 중 이미 다시 담은 상품이나 한도 초과는 손실없이 거부',()=>{const original=entries(100),result=removeBatchEntries(original,['0','5']);expect(()=>restoreRemovedBatch([...result.entries,original[0]],result.removed)).toThrow('다시 담겨');expect(()=>restoreRemovedBatch([...result.entries,{...original[0],id:'new'}],result.removed)).toThrow('100');expect(result.entries).toHaveLength(98);});
 it('제외 이후 추가한 상품도 보존',()=>{const original=entries(5),result=removeBatchEntries(original,['1','3']);expect(restoreRemovedBatch([...result.entries,{...original[0],id:'new'}],result.removed).map(e=>e.id)).toEqual(['0','1','2','3','4','new']);});
});
describe('선택·이동 판단',()=>{
 it('필수 입력과 정상 사진이 모두 있어야 자동 선택',()=>{expect(readyForBatchSelection([],false,1)).toBe(true);expect(readyForBatchSelection([],false,19)).toBe(true);for(const n of [undefined,-1,0,20])expect(readyForBatchSelection([],false,n)).toBe(false);expect(readyForBatchSelection(['판매가'],false,1)).toBe(false);expect(readyForBatchSelection([],true,1)).toBe(false);});
 it('끝·처음·없는 상품은 순환하거나 잘못 이동하지 않음',()=>{const ids=['a','b','c'];expect(adjacentQueueId(ids,'a','next')).toBe('b');expect(adjacentQueueId(ids,'b','previous')).toBe('a');expect(adjacentQueueId(ids,'c','next')).toBeUndefined();expect(adjacentQueueId(ids,'a','previous')).toBeUndefined();expect(adjacentQueueId(ids,'missing','next')).toBeUndefined();});
 it('오류를 실제 편집 항목으로 분류',()=>{expect(issueTarget('상품관리번호가 중복됩니다.')).toBe('management');expect(issueTarget('일본 기준 사이즈를 선택하세요.')).toBe('reference-sizes');expect(issueTarget('재고 없는 사이즈가 포함됐습니다.')).toBe('sizes');expect(issueTarget('일본어 상품명을 입력하세요.')).toBe('title');expect(issueTarget('대표 브랜드를 선택하세요.')).toBe('brand');expect(issueTarget('상품 기본가를 입력하세요.')).toBe('price');expect(issueTarget('상품 설명을 입력하세요.')).toBe('body');});
});
