import {describe,expect,it} from 'vitest';
import {movePhotoIds} from '../src/core/photo-order';
describe('photo drag ordering',()=>{
 it('moves in both directions while preserving the remaining order and input',()=>{
  const ids=['a','b','c','d'];
  expect(movePhotoIds(ids,'a','c')).toEqual(['b','c','a','d']);
  expect(movePhotoIds(ids,'d','a')).toEqual(['d','a','b','c']);
  expect(ids).toEqual(['a','b','c','d']);
 });
 it('ignores cancelled, stale, foreign and ambiguous moves',()=>{
  for(const ids of [['a','b'],['a','a','b']]){
   expect(movePhotoIds(ids,'a','a')).toBe(ids);
   expect(movePhotoIds(ids,'missing','b')).toBe(ids);
   expect(movePhotoIds(ids,'a','missing')).toBe(ids);
  }
  const ids=['a','a','b'];expect(movePhotoIds(ids,'a','b')).toBe(ids);
 });
});
