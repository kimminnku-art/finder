import {describe,it,expect} from 'vitest';
import {DEFAULT_WRITING_PROMPT,LEGACY_WRITING_PROMPT,loadWritingPrompt,saveWritingPrompt,writingTitleLimit} from '../src/core/ai-writing-preferences';
import type {StorageAdapter} from '../src/core/storage';
describe('공통 작성 프롬프트 저장',()=>{
 it('이전 기본문구만 새 예시 형식으로 전환하고 사용자 편집문은 유지한다',()=>{
  const storage=(value:string):StorageAdapter=>({read:<T>()=>value as T,write:()=>true,remove:()=>{}});
  expect(loadWritingPrompt(storage(LEGACY_WRITING_PROMPT))).toBe(DEFAULT_WRITING_PROMPT);
  expect(loadWritingPrompt(storage(LEGACY_WRITING_PROMPT+'\n나만의 요청'))).toBe(LEGACY_WRITING_PROMPT+'\n나만의 요청');
  expect(DEFAULT_WRITING_PROMPT.length).toBeLessThanOrEqual(2000);
 });
 it('재진입 시 편집문을 복원하고 잘못된 저장 데이터는 기본값으로 처리한다',()=>{
  let value:unknown=null;const storage:StorageAdapter={read:<T>(_key:string,fallback:T)=>(value??fallback) as T,write:(_key,next)=>{value=next;return true;},remove:()=>{value=null;}};
  expect(loadWritingPrompt(storage)).toBe(DEFAULT_WRITING_PROMPT);
  expect(saveWritingPrompt(storage,'デザインを具体的に説明してください。')).toBe(true);
  expect(loadWritingPrompt(storage)).toBe('デザインを具体的に説明してください。');
  expect(saveWritingPrompt(storage,'x'.repeat(2001))).toBe(false);
  expect(loadWritingPrompt(storage)).toBe('デザインを具体的に説明してください。');
  value={request:'broken'};expect(loadWritingPrompt(storage)).toBe(DEFAULT_WRITING_PROMPT);
 });
 it('저장 실패를 성공으로 표시하지 않는다',()=>{expect(saveWritingPrompt({read:(_k,f)=>f,write:()=>false,remove:()=>{}},'문단별 작성')).toBe(false);});
 it('이전 40자 기본값만 한 번 전환하고 이후 더 짧은 사용자 설정을 유지한다',()=>{
  expect(writingTitleLimit(40,undefined)).toBe(60);expect(writingTitleLimit(undefined,undefined)).toBe(60);
  expect(writingTitleLimit(35,undefined)).toBe(35);expect(writingTitleLimit(40,2)).toBe(40);
  expect(writingTitleLimit(150,2)).toBe(60);expect(writingTitleLimit(NaN,2)).toBe(60);
 });
});
