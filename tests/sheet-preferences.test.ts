import {describe,it,expect} from 'vitest';
import {readSheetPreferences,saveSheetPreferences,nextSheetRange,sheetRowStatus,sheetRowsLabel,SHEET_PREFERENCES_KEY} from '../src/core/sheet-preferences';
import type {StorageAdapter} from '../src/core/storage';
import type {ImportedProduct} from '../src/core/buyma-import';
import type {SheetRow} from '../src/core/sheet-import';

const url='https://docs.google.com/spreadsheets/d/exampleResearchSheetId_0123456789ABCDEFGH/edit?gid=582214194#gid=582214194';
function memory(initial:unknown=null){let value=initial;return {read:(_key:string,fallback:unknown)=>value??fallback,write:(_key:string,next:unknown)=>{value=next;return true;},remove:()=>{value=null;}} as StorageAdapter;}
const row:SheetRow={row:47,name:'상품',brand:'브랜드',buymaUrl:'https://www.buyma.com/item/122837656/',kreamUrl:'https://kream.co.kr/products/613815',error:''};
const item:ImportedProduct={id:'122837656',url:row.buymaUrl,name:row.name,brand:row.brand,image:'',priceJpy:null,category:'',seller:'Google 시트 · 47행',sourceUrl:url,capturedAt:'2026-11-22T00:00:00.000Z',sheet:{url,row:47,kreamUrl:row.kreamUrl}};

describe('시트 가져오기 입력 기억',()=>{
 it('유효한 탭 주소와 범위, 실제 선택한 행을 저장하고 복원',()=>{
  const storage=memory(),preferences={version:1 as const,url:url.replace('?gid=582214194','?utm_source=test'),start:47,count:15,lastImport:{url,rows:[47,48,51],at:'2026-11-22T00:00:00.000Z'}};
  expect(saveSheetPreferences(storage,preferences)).toBe(true);
  expect(readSheetPreferences(storage)).toEqual({...preferences,url});
  expect(sheetRowsLabel(readSheetPreferences(storage).lastImport!.rows)).toBe('47~48, 51행');
 });
 it('손상된 저장값과 잘못된 URL은 안전한 기본값으로 복원',()=>{
  for(const value of [null,[],{version:2},'wrong'])expect(readSheetPreferences(memory(value))).toEqual({version:1,url:'',start:17,count:5,lastImport:null});
  const result=readSheetPreferences(memory({version:1,url:'javascript:alert(1)',start:9999,count:50,lastImport:{url,rows:[-1],at:'bad'}}));
  expect(result).toEqual({version:1,url:'',start:17,count:5,lastImport:null});
 });
 it('범위를 넘는 값이나 URL은 기존 기록을 덮어쓰지 않음',()=>{
  const storage=memory(),saved={version:1 as const,url,start:47,count:15,lastImport:null};saveSheetPreferences(storage,saved);
  for(const change of [{start:0},{start:1.5},{count:51},{start:9999,count:3},{url:'https://evil.example/'}])expect(saveSheetPreferences(storage,{...saved,...change})).toBe(false);
  expect(readSheetPreferences(storage)).toEqual(saved);
 });
 it('저장 공간 실패는 호출자에게 전달',()=>{
  const storage=memory();storage.write=()=>false;
  expect(saveSheetPreferences(storage,{version:1,url,start:47,count:15,lastImport:null})).toBe(false);
 });
 it('다음 범위는 명시적인 요청으로 계산하고 10000행까지만 허용',()=>{
  expect(nextSheetRange(47,15)).toEqual({start:62,count:15});
  expect(nextSheetRange(9990,5)).toEqual({start:9995,count:5});
  expect(nextSheetRange(9995,5)).toEqual({start:10000,count:1});
  expect(nextSheetRange(10000,1)).toBeNull();
  expect(nextSheetRange(9999,5)).toBeNull();
  expect(nextSheetRange(0,5)).toBeNull();
  expect(nextSheetRange(1,51)).toBeNull();
 });
 it('최근 기록의 중복 행은 한 번만 복원하며 누락 행을 완료로 표시하지 않음',()=>{
  const storage=memory({version:1,url,start:47,count:15,lastImport:{url,rows:[50,47,47,49],at:'2026-11-22T00:00:00Z'}});
  expect(readSheetPreferences(storage).lastImport!.rows).toEqual([47,49,50]);
  expect(sheetRowsLabel([50,47,47,49])).toBe('47, 49~50행');
  expect(SHEET_PREFERENCES_KEY).not.toContain('batch-listing');
 });
});
describe('시트 상품 중복과 링크 변경 표시',()=>{
 it('처음 보는 상품과 기존 상품을 구별하고 주소의 추적 파라미터는 무시',()=>{
  expect(sheetRowStatus(row,url,[])).toBe('new');
  expect(sheetRowStatus({...row,buymaUrl:'https://buyma.com/item/122837656?cp=35'},url,[item])).toBe('existing');
  expect(sheetRowStatus({...row,kreamUrl:row.kreamUrl+'?sort=foo'},url,[item])).toBe('existing');
 });
 it('동일 BUYMA의 KREAM 링크 변경과 기존 확장 상품의 새 연결을 표시',()=>{
  expect(sheetRowStatus({...row,kreamUrl:'https://kream.co.kr/products/999999'},url,[item])).toBe('changed');
  expect(sheetRowStatus(row,url,[{...item,sheet:undefined}])).toBe('changed');
 });
 it('같은 시트와 행의 BUYMA 교체를 감지하되 다른 탭은 분리',()=>{
  const replacement={...row,buymaUrl:'https://www.buyma.com/item/123456789/'};
  expect(sheetRowStatus(replacement,url,[item])).toBe('changed');
  expect(sheetRowStatus(replacement,url.replaceAll('582214194','12345'),[item])).toBe('new');
  expect(sheetRowStatus({...replacement,row:48},url,[item])).toBe('new');
 });
 it('같은 상품이 다른 행에 있어도 기존 상품으로 표시',()=>{
  expect(sheetRowStatus({...row,row:80},url,[item])).toBe('existing');
 });
});
