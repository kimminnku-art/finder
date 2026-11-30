import {describe,it,expect} from 'vitest';
import {purchasePriceRows,updateBatchPurchaseRows} from '../src/core/purchase-edit';
import {manualStockChange} from '../src/components/SizePriceTable';
import {upsertBatch,saveBatch,readBatch,restoreBatchEditor,batchEntryResult,type BatchWorkspace} from '../src/core/batch-listing';
import {registrationPrices,type RegistrationCosts} from '../src/core/registration';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
import {emptyProduct} from '../src/core/types';
import type {StorageAdapter} from '../src/core/storage';
import type {BuymaBrand} from '../src/core/buyma-catalog';

function workspace(id=1):BatchWorkspace{return {version:1,product:{...emptyProduct(),url:`https://www.buyma.com/item/${id}/`,brand:'adidas',name:'Sample',model:'M1',sizes:['S','M']},candidate:null,url:'',kurl:'',rows:['S','M'].map(size=>({size,amount:100000,feeOverride:4300,kind:'instant-buy',source:'image',sourceUrl:'https://kream.co.kr/products/123',observedAt:null,note:''})),selected:'S',settings:defaults,packing:packingDefaults('의류'),extra:0,fast:false,feeMode:'regular',official:null,internationalShipping:shippingDefaults,saleSettings:{...saleDefaults,mode:'price'},salePrices:{S:25000,M:28000},fx:null};}
function costs(w:BatchWorkspace):RegistrationCosts{return {costs:w.settings,premium:false,fast:w.fast,extra:w.extra,shippingKrw:16950,rate:900,settings:w.saleSettings,prices:w.salePrices};}
function entry(id=1){const w=workspace(id);return upsertBatch([],w,{title:'adidas 商品',description:'商品説明',sizes:[{size:'S',sale:25000,referenceSizeId:'2'},{size:'M',sale:28000,referenceSizeId:'3'}],basePriceJpy:25000,imageUrls:['https://example.com/product.jpg'],settings:{managementNumber:'TEST-'+id,brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}})[0];}
function memory():StorageAdapter{const data=new Map<string,unknown>();return {read:<T>(k:string,f:T):T=>data.has(k)?structuredClone(data.get(k)) as T:f,write:(k,v)=>{data.set(k,structuredClone(v));return true;},remove:k=>{data.delete(k);}};}

describe('등록 준비 원가 빠른 수정',()=>{
 it('실제 변경 시에만 수수료를 초기화하고 다른 사이즈와 원본 배열을 보존',()=>{
  const w=workspace(),unchanged=purchasePriceRows(w.rows,'S',100000,'now');
  expect(unchanged[0].feeOverride).toBe(4300);
  const next=purchasePriceRows(w.rows,'S',150000,'now');
  expect(next[0]).toMatchObject({amount:150000,availability:'available',feeOverride:null,source:'manual',observedAt:'now'});
  expect(next[1]).toBe(w.rows[1]);expect(w.rows[0].amount).toBe(100000);
  expect(()=>purchasePriceRows(w.rows,'S',NaN)).toThrow();
 });
 it('원가를 저장·재진입해도 수동 판매가·기본가·사진·선택과 다른 상품은 유지',()=>{
  const entries=[entry(),entry(2)],w=structuredClone(entries[0].workspace);w.rows=purchasePriceRows(w.rows,'S',150000);
  const next=updateBatchPurchaseRows(entries,w,costs(w),'updated');
  expect(next[1]).toBe(entries[1]);expect(next[0].draft).toEqual({...entries[0].draft,sizes:entries[0].draft.sizes.map(row=>({...row,availability:'available'}))});
  expect(next[0].workspace.salePrices).toEqual(w.salePrices);expect(next[0].included).toBe(entries[0].included);
  const storage=memory();saveBatch(storage,next);const restored=restoreBatchEditor(storage,readBatch(storage).entries[0]);expect(restored.rows[0].amount).toBe(150000);expect(restored.salePrices.S).toBe(25000);
 });
 it('구매입찰은 BUYMA 재고 0으로 저장되고 재입고 가격 입력 시 재고 1로 복원',()=>{
  const original=entry(),w=structuredClone(original.workspace);w.rows=manualStockChange(w.rows,'S','out-of-stock').rows;
  const out=updateBatchPurchaseRows([original],w,costs(w)),brands:BuymaBrand[]=[['105','adidas(アディダス)',false]];
  const result=batchEntryResult(out[0],brands);expect(result.errors).toEqual([]);expect(result.colorsizes.rows.find(row=>row[3]==='S')?.[8]).toBe('0');
  w.rows=purchasePriceRows(w.rows,'S',120000);const back=updateBatchPurchaseRows(out,w,costs(w));
  expect(batchEntryResult(back[0],brands).colorsizes.rows.find(row=>row[3]==='S')?.[8]).toBe('1');
 });
 it('목표 마진 분석가는 재계산하며 등록 기본가는 유지하고 미등록 상품을 추가하지 않음',()=>{
  const original=entry(),w=structuredClone(original.workspace);w.saleSettings.mode='margin';w.rows=purchasePriceRows(w.rows,'S',200000);
  const next=updateBatchPurchaseRows([original],w,costs(w));
  expect(next[0].draft.sizes[0].sale).toBe(registrationPrices(w.rows,costs(w))[0].saleJpy);expect(next[0].draft.basePriceJpy).toBe(25000);
  const entries=[original];expect(updateBatchPurchaseRows(entries,workspace(9),costs(w))).toBe(entries);
 });
});
