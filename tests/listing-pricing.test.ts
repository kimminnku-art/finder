import {describe,it,expect} from 'vitest';
import {unzipSync,strFromU8} from 'fflate';
import {listingSizeOffer,lowestAnalysisPrice} from '../src/core/listing-pricing';
import {registrationOffers,registrationOfferText,registrationCopyText,registrationBasePriceKey,readRegistrationBasePrice,registrationStorageKey,type RegistrationCosts} from '../src/core/registration';
import {buildDraftCsv,csvZip,type DraftCsvInput} from '../src/core/buyma-csv';
import {upsertBatch,saveBatch,readBatch,restoreBatchEditor,buildBatchCsv,type BatchWorkspace} from '../src/core/batch-listing';
import {emptyProduct,type Price} from '../src/core/types';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
import type {StorageAdapter} from '../src/core/storage';

const product={...emptyProduct(),url:'https://www.buyma.com/item/110016710/',model:'DD3223-100',name:'TEST',category:'신발' as const};
const rows:Price[]=['23','23.5 (US 4.5)','23.5 (US 5)'].map(size=>({size,amount:200000,kind:'instant-buy',source:'manual',sourceUrl:'',observedAt:null,note:''}));
const costs:RegistrationCosts={costs:defaults,premium:false,fast:false,extra:0,shippingKrw:16950,rate:900,settings:{...saleDefaults,mode:'price'},prices:{'23':58300,'23.5 (US 4.5)':43000,'23.5 (US 5)':45000}};
const draft=(basePriceJpy:number|null=45000):DraftCsvInput=>({title:'テスト',description:'商品説明',basePriceJpy,sizes:rows.map(row=>({size:row.size,sale:costs.prices[row.size]!})),settings:{managementNumber:'PF-BASE',brandId:'0',brandName:'TEST',categoryId:'3321',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}});
function memory(){const data=new Map<string,string>();return {read<T>(key:string,fallback:T){return data.has(key)?JSON.parse(data.get(key)!):fallback as T;},write(key:string,value:unknown){data.set(key,JSON.stringify(value));return true;},remove(key:string){data.delete(key);}} satisfies StorageAdapter;}
function workspace():BatchWorkspace{return {version:1,product,candidate:null,url:product.url,kurl:'',rows,selected:'23',settings:defaults,packing:packingDefaults('신발'),extra:0,fast:false,feeMode:'auto',official:null,internationalShipping:shippingDefaults,saleSettings:costs.settings,salePrices:costs.prices,fx:null};}

describe('등록용 기본가와 사이즈 차액',()=>{
 it('요청 예시 58,300엔 → 기본가 45,000엔 + 13,300엔을 정확히 표시',()=>{
  expect(listingSizeOffer('23',58300,45000)).toEqual({label:'23 +13300円',extraJpy:13300,totalJpy:58300});
 });
 it('낮거나 같은 분석가는 기본가로 올리고 추가요금은 0',()=>{
  for(const price of [43000,45000])expect(listingSizeOffer('23',price,45000)).toEqual({label:'23',extraJpy:0,totalJpy:45000});
 });
 it('US 옵션을 유지하고 원본 추가금이나 이전 계산값을 중복해 붙이지 않음',()=>{
  expect(listingSizeOffer('23.5 (US 4.5) +3500YEN',58300,45000).label).toBe('23.5 (US 4.5) +13300円');
  expect(listingSizeOffer('23 +13300円',58300,50000).label).toBe('23 +8300円');
  expect(listingSizeOffer('23 +13300円',58300,60000).label).toBe('23');
 });
 it('기본가 편집은 분석 가격·자동 계산 모드를 바꾸지 않고 실제 합계로 이익 계산',()=>{
  const before=structuredClone(costs),prepared=registrationOffers(rows,costs,45000);
  expect(prepared.map(row=>row.totalJpy)).toEqual([58300,45000,45000]);
  expect(prepared[1].profit!.sale).toBe(45000);expect(prepared[1].sale!.sale).toBe(43000);
  expect(costs).toEqual(before);
  const auto={...costs,settings:{...costs.settings,mode:'margin' as const}},autoBefore=structuredClone(auto);
  registrationOffers(rows,auto,60000);expect(auto).toEqual(autoBefore);
 });
 it('복사 내용에 하나의 상품 가격·계산된 사이즈명·합계를 넣고 제외 옵션은 생략',()=>{
  const offers=registrationOffers(rows,costs,45000),text=registrationOfferText(offers,['23.5 (US 4.5)'],45000);
  expect(text).toBe('商品価格：45,000円\n23 +13300円 割引相談可（合計 58,300円）\n23.5 (US 5) 割引相談可（合計 45,000円）');
  expect(registrationCopyText('all','商品','説明',text)).toContain(text);
 });
 it('분석가·기본가 미입력과 잘못된 가격은 추가금 없음으로 오인하지 않음',()=>{
  for(const invalid of [null,undefined,0,-1,12.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
   expect(listingSizeOffer('23',invalid,45000).totalJpy).toBeNull();
   expect(listingSizeOffer('23',58300,invalid).extraJpy).toBeNull();
  }
  const unknown=registrationOffers(rows,{...costs,prices:{}},45000);
  expect(registrationOfferText(unknown,[],45000)).toBe('');
  expect(lowestAnalysisPrice([43000,null])).toBeNull();
 });
 it('기본가를 상품별로 저장하고 미입력 상태와 사이즈 선택·분석 저장은 분리',()=>{
  const storage=memory(),other={...product,model:'other'};
  storage.write(registrationStorageKey(product),['23']);storage.write(registrationBasePriceKey(product),45000);
  expect(readRegistrationBasePrice(storage,product)).toBe(45000);expect(readRegistrationBasePrice(storage,other)).toBeNull();
  storage.write(registrationBasePriceKey(product),null);expect(readRegistrationBasePrice(storage,product)).toBeNull();
  expect(storage.read(registrationStorageKey(product),[])).toEqual(['23']);
 });
});

describe('기본가 방식의 개별·일괄 CSV',()=>{
 it('상품 단가는 입력값 하나, 이름에만 차액을 붙이고 검색용 사이즈 코드를 유지',()=>{
  const input=draft(),before=structuredClone(input),result=buildDraftCsv(input,[]);
  expect(result.errors).toEqual([]);expect(result.items.rows[0][7]).toBe('45000');
  expect(result.colorsizes.rows.map(row=>row[3])).toEqual(['23 +13300円','23.5 (US 4.5)','23.5 (US 5)']);
  expect(result.colorsizes.rows.map(row=>row[5])).toEqual(['230','235','235']);
  expect(result.warnings.join()).toContain('배송방법');expect(input).toEqual(before);
  const zip=unzipSync(csvZip(result));expect(strFromU8(zip['items.csv'])).toContain('"45000"');expect(strFromU8(zip['colorsizes.csv'])).toContain('"23 +13300円"');
 });
 it('선택한 사이즈가 모두 기본가보다 비싸도 상품 단가를 올리지 않음',()=>{
  const input=draft();input.sizes=input.sizes.slice(0,1);const result=buildDraftCsv(input,[]);
  expect(result.errors).toEqual([]);expect(result.minPrice).toBe(45000);expect(result.colorsizes.rows[0][3]).toBe('23 +13300円');
 });
 it('미입력·잘못된 기본가·분석 가격이 있으면 완성 CSV를 다운로드하지 못함',()=>{
  for(const value of [null,0,-1,1.5,NaN,Infinity])expect(()=>csvZip(buildDraftCsv(draft(value),[]))).toThrow('기본 판매가');
  const input=draft();input.sizes[0].sale=0;expect(()=>csvZip(buildDraftCsv(input,[]))).toThrow('판매가');
 });
 it('기존 추가금 문구를 제거한 뒤 중복 옵션을 검사하고 새 차액을 산출',()=>{
  const input=draft();input.sizes[0].size='23 +2000YEN';expect(buildDraftCsv(input,[]).colorsizes.rows[0][3]).toBe('23 +13300円');
  input.sizes.push({size:'23',sale:60000});expect(buildDraftCsv(input,[]).errors.join()).toContain('중복');
 });
 it('배치 저장·재접속·편집 복원·ZIP까지 동일 기본가를 유지하고 분석 원본을 보존',()=>{
  const storage=memory(),w=workspace(),before=structuredClone(w),input=draft();input.sizes=input.sizes.slice(0,1);
  saveBatch(storage,upsertBatch([],w,input));const entries=readBatch(storage).entries;
  expect(entries[0].draft.basePriceJpy).toBe(45000);const restored=restoreBatchEditor(storage,entries[0]);
  expect(readRegistrationBasePrice(storage,product)).toBe(45000);expect(restored).toEqual(before);
  expect(storage.read(registrationStorageKey(product),[])).toEqual(['23.5 (US 4.5)','23.5 (US 5)']);
  const result=buildBatchCsv(entries,[]);expect(result.errors).toEqual([]);expect(result.items.rows[0][7]).toBe('45000');expect(result.colorsizes.rows[0][3]).toBe('23 +13300円');
  const updated=upsertBatch(entries,w,{...input,basePriceJpy:60000});expect(buildBatchCsv(updated,[]).colorsizes.rows[0][3]).toBe('23');expect(entries[0].draft.basePriceJpy).toBe(45000);
 });
 it('이전 배치 데이터는 보존하고 편집 시 기존 단가를 기본가 초깃값으로 복원',()=>{
  const storage=memory(),input=draft();delete input.basePriceJpy;saveBatch(storage,upsertBatch([],workspace(),input));
  const entries=readBatch(storage).entries;expect(entries).toHaveLength(1);expect(buildBatchCsv(entries,[]).items.rows[0][7]).toBe('43000');
  restoreBatchEditor(storage,entries[0]);expect(readRegistrationBasePrice(storage,product)).toBe(43000);
  expect(entries[0].draft.basePriceJpy).toBeUndefined();
 });
 it('기본가 미완성은 목록에 저장하되 잘못된 데이터 형식은 거부',()=>{
  const storage=memory(),entries=upsertBatch([],workspace(),draft(null));saveBatch(storage,entries);expect(readBatch(storage).entries[0].draft.basePriceJpy).toBeNull();
  // A missing base price lands in the unpriced queue unselected; even if the seller selects it, export is blocked.
  expect(entries[0].queue).toBe('unpriced');expect(entries[0].included).toBe(false);
  expect(()=>csvZip(buildBatchCsv([{...entries[0],included:true}],[]))).toThrow('기본 판매가');
  entries[0].draft.basePriceJpy='45000' as unknown as number;expect(()=>saveBatch(storage,entries)).toThrow('형식');
 });
});
