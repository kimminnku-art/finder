import {describe,it,expect} from 'vitest';
import {listingStorageKey,registrationStorageKey,listingText,readListingRecord,patchListingText,registrationPrices,registrationPriceText,registrationCopyText,editRegistrationPrices,registrationOffers,registrationOfferText} from '../src/core/registration';
import {buildDraftCsv} from '../src/core/buyma-csv';
import {emptyProduct,type Price} from '../src/core/types';
import {defaults} from '../src/core/calculations';
import {saleDefaults} from '../src/core/sales';
import type {StorageAdapter} from '../src/core/storage';
const p={...emptyProduct(),url:'https://www.buyma.com/item/118517170/',model:'1203A794-300-'};
function memory(){const map=new Map<string,unknown>();return {read<T>(key:string,fallback:T){return (map.get(key)??fallback) as T},write(key:string,value:unknown){map.set(key,value);return true},remove(key:string){map.delete(key)}} satisfies StorageAdapter;}
const row=(size:string,amount:number|null):Price=>({size,amount,source:'manual',kind:'instant-buy',sourceUrl:p.url,observedAt:null,note:''});
const settings={costs:defaults,premium:false,fast:false,extra:0,shippingKrw:16950,rate:860.6,settings:{...saleDefaults,mode:'margin' as const,marginPercent:5},prices:{}};
describe('등록 준비와 일본어 작성실 연동',()=>{
 it('기존 저장 키를 유지하고 제품별로 텍스트·사이즈 선택을 분리',()=>{expect(listingStorageKey(p)).toBe('pf.listing.v1:'+encodeURIComponent(p.url+'|'+p.model));expect(listingStorageKey({...p,url:'another'})).not.toBe(listingStorageKey(p));expect(registrationStorageKey({...p,model:'different'})).not.toBe(registrationStorageKey(p));});
 it('준비 탭의 편집이 공식 출처·사양·문체 설정을 보존',()=>{const storage=memory(),key=listingStorageKey(p),prior={title:'old title',body:'old body',bodyBasis:'상품 본문 기준',facts:[{key:'material'}],descriptionLength:'extended',selectedSources:['https://official.test/']};storage.write(key,prior);expect(patchListingText(storage,key,{title:'new title'})).toBe(true);expect(readListingRecord(storage,key)).toEqual({...prior,title:'new title'});patchListingText(storage,key,{body:'new body'});expect(listingText(readListingRecord(storage,key))).toEqual({title:'new title',body:'new body',bodyBasis:'상품 본문 기준 · 등록 준비에서 편집'});patchListingText(storage,key,{body:'second edit'});expect(listingText(readListingRecord(storage,key)).bodyBasis).toBe('상품 본문 기준 · 등록 준비에서 편집');});
 it('저장 실패를 반환하고 손상된 기존 텍스트는 빈 값으로 처리',()=>{const storage=memory(),key=listingStorageKey(p);storage.write(key,['wrong']);expect(readListingRecord(storage,key)).toEqual({});expect(listingText({title:1,body:null})).toEqual({title:'',body:'',bodyBasis:''});expect(patchListingText({...storage,write:()=>false},key,{title:'keep in editor'})).toBe(false);});
});
describe('사이즈별 판매가 준비와 복사',()=>{
 it('분석 화면과 같은 계산으로 15,000원 하한·실제 구매 수수료를 반영',()=>{const rows=registrationPrices([{...row('25',520000),feeOverride:4300},row('26',400000)],{...settings,settings:{...settings.settings,marginPercent:1}});expect(rows.every(r=>r.sale!.profitKrw>=15000)).toBe(true);expect(rows[0].sale!.totalCost).toBeCloseTo((520000+4300+3000+16950)/8.606);});
 it('제외 사이즈와 계산 불가 가격을 복사하지 않음',()=>{const rows=registrationPrices([row('25',520000),row('25.5',597000),row('26',400000),row('27',null)],settings);expect(registrationPriceText(rows,['25.5'])).toBe('25：74,342円\n26：57,843円');expect(registrationPriceText(registrationPrices([row('25',520000)],{...settings,rate:null}),[])).toBe('');});
 it('원가·마진·출처·옵션 추가금은 최종 판매가 복사에서 제외',()=>{const rows=registrationPrices([row('24 +7000YEN',595000),row('M',null)],settings),text=registrationPriceText(rows,[]);expect(text).toBe('24：84,654円');expect(text).not.toMatch(/7000|595000|원|이익|buyma/);const all=registrationCopyText('all','日本語タイトル','日本語説明',text);expect(all).toContain('【商品名】\n日本語タイトル');expect(all).toContain('【商品コメント】\n日本語説明');expect(all).toContain('【サイズ・販売価格】\n24：84,654円');});
 it('각 버튼은 현재 편집된 해당 필드만 복사',()=>{expect(registrationCopyText('title',' title ','body','25：1円')).toBe('title');expect(registrationCopyText('body','title',' 日本語\n説明 ','25：1円')).toBe('日本語\n説明');expect(registrationCopyText('prices','title','body','25：1円')).toBe('25：1円');});
 it('직접 입력 판매가는 자동 변경하지 않고 이익 부족을 전달',()=>{const result=registrationPrices([row('25',520000)],{...settings,settings:{...saleDefaults,mode:'price'},prices:{'25':70000}})[0];expect(result.sale?.sale).toBe(70000);expect(result.sale?.minimumMet).toBe(false);});
 it('자동 계산에서 한 사이즈만 수정해도 다른 사이즈의 현재 표시 가격을 보존',()=>{
  const source=[row('S',100000),row('M',120000),row('L',140000)],prior={...settings,prices:{M:999}};
  const calculated=registrationPrices(source,prior),next=editRegistrationPrices(source,prior,{S:30000});
  expect(next.settings.mode).toBe('price');expect(next.prices).toEqual({S:30000,M:calculated[1].saleJpy,L:calculated[2].saleJpy});expect(prior.prices).toEqual({M:999});
  const edited=registrationPrices(source,{...prior,...next})[0];expect(edited.saleJpy).toBe(30000);expect(edited.sale?.marginPercent).toBeCloseTo((30000-edited.sale!.totalCost-30000*.077-165)/30000*100);
 });
 it('공통 가격을 선택한 사이즈에 적용하고 제외 사이즈는 보존하며 비어 있는 입력은 자동값으로 되돌리지 않음',()=>{
  const source=[row('S',100000),row('M',120000),row('L',140000)],prior={...settings,settings:{...saleDefaults,mode:'price' as const},prices:{S:20000,M:22000,L:24000}};
  const next=editRegistrationPrices(source,prior,{S:30000,M:30000});expect(next.prices).toEqual({S:30000,M:30000,L:24000});
  const cleared=editRegistrationPrices(source,{...prior,...next},{S:null});expect(registrationPrices(source,{...prior,...cleared})[0].saleJpy).toBeNull();expect(cleared.prices.M).toBe(30000);
 });
 it('원가와 환율이 없어도 유효한 수동 판매가를 복사·CSV에 반영하고 이익은 미확인으로 둠',()=>{
  const prepared=registrationPrices([row('S',null)],{...settings,rate:null,shippingKrw:null,settings:{...saleDefaults,mode:'price'},prices:{S:30000}});
  expect(prepared[0].saleJpy).toBe(30000);expect(prepared[0].sale).toBeNull();expect(registrationPriceText(prepared,[])).toBe('S：30,000円');
  const result=buildDraftCsv({title:'商品',description:'説明',sizes:prepared.map(r=>({size:r.label,sale:r.saleJpy??0})),settings:{managementNumber:'PF-PRICE',brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}},[['105','adidas',false]]);
  expect(result.errors).toEqual([]);expect(result.items.rows[0][7]).toBe('30000');
 });
 it('빈값·0·음수·소수·비정상 수동 가격을 유효한 출품가로 처리하지 않음',()=>{
  for(const value of [null,0,-100,10.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
   const prepared=registrationPrices([row('S',100000)],{...settings,settings:{...saleDefaults,mode:'price'},prices:{S:value}});
   expect(prepared[0].saleJpy).toBeNull();expect(prepared[0].sale).toBeNull();expect(registrationPriceText(prepared,[])).toBe('');
  }
 });
});


describe('구매입찰 재고 없음',()=>{
 it('이전 수동 판매가와 추가요금이 있어도 품절을 판매가로 되살리지 않음',()=>{
  const source=[{...row('XS',100000),availability:'out-of-stock' as const},row('S',360000)];
  const costs={...settings,settings:{...settings.settings,mode:'price' as const},prices:{XS:50000,S:55000}};
  const offers=registrationOffers(source,costs,55000,{roundTo:100,waiveSmallExtra:true,autoInquiry:true,overrides:{XS:'manual'},manualExtras:{XS:2000}});
  expect(offers[0]).toMatchObject({unavailable:true,saleJpy:null,totalJpy:null,profit:null,label:'XS'});
  expect(offers[1]).toMatchObject({unavailable:false,totalJpy:55000});
  expect(registrationOfferText(offers,[],55000)).not.toContain('XS');
  expect(registrationPriceText(registrationPrices(source,costs),[])).not.toContain('XS');
 });
 it('품절은 추가요금 절반 계산에서 제외하고 가격 미확인은 그대로 구분',()=>{
  const source=[{...row('XS',null),availability:'out-of-stock' as const},row('S',null),row('M',null)];
  const costs={...settings,settings:{...settings.settings,mode:'price' as const},prices:{S:50000,M:60000}};
  const offers=registrationOffers(source,costs,50000,{roundTo:100,waiveSmallExtra:true,autoInquiry:true,overrides:{}});
  expect(offers[2].inquiry).toBe(true);
  expect(offers[1].unavailable).toBe(false);
  expect(registrationPrices([{...source[0],amount:360000,availability:'available'}],settings)[0].saleJpy).not.toBeNull();
 });
});
