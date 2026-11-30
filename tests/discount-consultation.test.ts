import {describe,it,expect} from 'vitest';
import {registrationOffers,type RegistrationCosts} from '../src/core/registration';
import {listingPricingDefaults,offerSizeKey,isListingPricingOptions,remapPricingOptions} from '../src/core/listing-pricing';
import {buildDraftCsv,type DraftCsvInput} from '../src/core/buyma-csv';
import {batchStockDraft,batchEntryResult,upsertBatch,saveBatch,readBatch,upsertSplitBatch,type BatchWorkspace} from '../src/core/batch-listing';
import {priceGroupDrafts,movePriceGroupSize,priceGroupOptions} from '../src/core/price-groups';
import {purchasePriceRows,updateBatchPurchaseRows} from '../src/core/purchase-edit';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults} from '../src/core/sales';
import {emptyProduct,type Price} from '../src/core/types';
import type {StorageAdapter} from '../src/core/storage';

const fees={...defaults,regular:0,premium:0,vat:0,normalShipping:0,fastShipping:0};
const options={...listingPricingDefaults(),autoInquiry:false};
const row=(size:string,amount:number|null=69780):Price=>({size,amount,source:'manual',kind:'instant-buy',sourceUrl:'',observedAt:null,note:''});
const costs:RegistrationCosts={costs:fees,premium:false,fast:false,extra:0,shippingKrw:0,rate:100,settings:{...saleDefaults,customsMode:'legacy',feePercent:0,mode:'price',minProfitKrw:0},prices:{S:100000,M:100000,L:100000}};
const draft=():DraftCsvInput=>({title:'商品',description:'説明',sizes:[{size:'S',sale:100000},{size:'M',sale:100000}],basePriceJpy:100000,pricingOptions:options,settings:{managementNumber:'DISCOUNT',brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}});
const brands:[string,string,boolean][]=[['105','adidas',false]];
function workspace():BatchWorkspace{return {version:1,product:{...emptyProduct(),url:'https://www.buyma.com/item/123/',sizes:['S','M']},candidate:null,url:'',kurl:'',rows:[row('S',60830),row('M',60829)],selected:'S',settings:fees,packing:packingDefaults('의류'),extra:0,fast:false,feeMode:'regular',official:null,internationalShipping:{basis:'manual',manualKg:.5,surcharge:0},saleSettings:costs.settings,salePrices:costs.prices,fx:{krwPer100Jpy:100,date:'2026-11-24',requestedDate:'2026-11-24',checkedAt:'now',source:'test',sourceUrl:'',note:'',method:'manual'}};}

describe('30% 초과 마진의 할인 상담 사이즈 문구',()=>{
 it('할인 표시 선택은 추가금 규칙과 독립이며 항상 표시도 품절에는 적용하지 않는다',()=>{
  const rules={...options,overrides:{S:'manual' as const,M:'inquiry' as const},manualExtras:{S:10000},discountOverrides:{S:'hide' as const,M:'show' as const,L:'show' as const}};
  const offers=registrationOffers([row('S',1),row('M',null),{...row('L',1),availability:'out-of-stock'}],costs,100000,rules);
  expect(offers[0]).toMatchObject({label:'S +10000円',totalJpy:110000,discountEligible:false,rule:'manual'});
  expect(offers[1]).toMatchObject({label:'M 割引相談可',profit:null,discountEligible:true,rule:'inquiry'});
  expect(offers[2]).toMatchObject({label:'L',discountEligible:false});
  const input=draft();input.pricingOptions=rules;input.sizes=[{size:'S',sale:100000,discountEligible:true},{size:'M',sale:100000},{size:'L',sale:0,availability:'out-of-stock'}];
  expect(buildDraftCsv(input,brands).colorsizes.rows.map(r=>r[3])).toEqual(['S +10000円','M 割引相談可','L']);
 });
 it('사이즈 변경·묶음 이동·미지정 재배정에서도 추가금과 할인 선택을 함께 보존한다',()=>{
  const rules={...options,overrides:{S:'manual' as const},manualExtras:{S:1500},discountOverrides:{S:'hide' as const,M:'show' as const}};
  expect(isListingPricingOptions(JSON.parse(JSON.stringify(rules)))).toBe(true);
  expect(isListingPricingOptions({...rules,discountOverrides:{S:'invalid'}})).toBe(false);
  expect(remapPricingOptions(rules,{S:'XS'},['XS'])).toMatchObject({overrides:{XS:'manual'},manualExtras:{XS:1500},discountOverrides:{XS:'hide'}});
  const groups=[{id:'a',label:'A',sizes:['S'],basePriceJpy:100000,pricingOptions:rules},{id:'b',label:'B',sizes:['M'],basePriceJpy:100000,pricingOptions:options}];
  const moved=movePriceGroupSize(groups,'S','b',options);
  expect(moved[0].pricingOptions?.discountOverrides).toEqual({});expect(moved[1].pricingOptions).toMatchObject({manualExtras:{S:1500},discountOverrides:{S:'hide'}});
  const retained=priceGroupOptions(moved[1],options),without=movePriceGroupSize(moved,'S','',options),back=movePriceGroupSize(without,'S','a',retained);
  expect(back[0].pricingOptions).toMatchObject({manualExtras:{S:1500},discountOverrides:{S:'hide'}});expect(rules.discountOverrides.S).toBe('hide');
 });
 it('저장된 묶음·일괄 CSV는 항상표시와 숨김을 유지하고 자동으로 돌리면 최신 마진으로 판단한다',()=>{
  const input=draft();input.pricingOptions={...options,discountOverrides:{S:'show',M:'hide'}};
  const entry=upsertBatch([],workspace(),input)[0];expect(entry.draft.sizes.map(r=>r.discountEligible)).toEqual([true,false]);
  expect(batchEntryResult(entry,brands).colorsizes.rows.map(r=>r[3])).toEqual(['S 割引相談可','M']);
  const automatic={...input,pricingOptions:{...input.pricingOptions!,discountOverrides:{S:'auto' as const,M:'auto' as const}}};
  expect(batchStockDraft({workspace:workspace(),draft:automatic}).sizes.map(r=>r.discountEligible)).toEqual([false,true]);
  const split=priceGroupDrafts([{id:'s',label:'S',sizes:['S'],basePriceJpy:100000,pricingOptions:{...options,discountOverrides:{S:'show'}}},{id:'m',label:'M',sizes:['M'],basePriceJpy:110000,pricingOptions:{...options,discountOverrides:{M:'hide'}}}],[row('S'),row('M')],costs,options,[],draft());
  expect(split.map(g=>g.draft.sizes[0].discountEligible)).toEqual([true,false]);
 });
 it('30% 정확히는 제외하고 초과한 알려진 이익만 표시하며 품절·원가·환율 미확인은 제외한다',()=>{
  const rows=registrationOffers([row('S'),row('M',69779),row('L',null),{...row('XL',1),availability:'out-of-stock'}],costs,100000,options);
  expect(rows[0].profit?.marginPercent).toBe(30);expect(rows.map(r=>r.discountEligible)).toEqual([false,true,false,false]);
  expect(rows[1]).toMatchObject({size:'M',sourceLabel:'M',label:'M 割引相談可',totalJpy:100000});expect(rows[3].label).toBe('XL');
  expect(registrationOffers([row('S',1)],{...costs,rate:null},100000,options)[0].discountEligible).toBe(false);
 });
 it('기본가와 원가·수동 추가금 변경에 따라 표시를 재계산하고 원본 사이즈 키는 유지한다',()=>{
  expect(registrationOffers([row('S')],costs,110000,options)[0].label).toBe('S 割引相談可');
  expect(registrationOffers([row('S')],costs,100000,options)[0].label).toBe('S');
  const manual={...options,overrides:{S:'manual' as const},manualExtras:{S:10000}};
  expect(registrationOffers([row('S')],costs,100000,manual)[0].label).toBe('S +10000円 割引相談可');
  expect(registrationOffers([row('S',90000)],costs,100000,manual)[0].label).toBe('S +10000円');
  expect(offerSizeKey('S +10000円 割引相談可')).toBe('S');expect(offerSizeKey('S お問い合わせ 割引相談可')).toBe('S');
 });
 it('CSV는 추가금·문의 뒤 한 번만 붙이고 재고 0과 미표시 재계산은 남은 문구를 제거한다',()=>{
  const input=draft();input.sizes=[{size:'S 割引相談可',sale:100000,discountEligible:true},{size:'M 割引相談可',sale:100000,discountEligible:false},{size:'L 割引相談可',sale:0,availability:'out-of-stock',discountEligible:true}];
  input.pricingOptions={...options,overrides:{S:'inquiry'},waiveSmallExtra:false};input.sizes[0].sale=110000;
  const csv=buildDraftCsv(input,brands);expect(csv.errors).toEqual([]);expect(csv.colorsizes.rows.map(r=>r[3])).toEqual(['S お問い合わせ 割引相談可','M','L']);expect(csv.colorsizes.rows[2][8]).toBe('0');
  expect(buildDraftCsv(draft(),brands).colorsizes.rows.map(r=>r[3])).toEqual(['S','M']);
 });
 it('가격 묶음은 부모 플래그 대신 각 기본가·수동 추가금으로 독립 재계산한다',()=>{
  const input=draft();input.sizes=input.sizes.map(r=>({...r,discountEligible:true}));
  const split=priceGroupDrafts([{id:'low',label:'낮음',sizes:['S'],basePriceJpy:100000},{id:'high',label:'높음',sizes:['M'],basePriceJpy:110000}], [row('S'),row('M')],costs,options,[],input);
  expect(split.map(g=>g.draft.sizes[0].discountEligible)).toEqual([false,true]);
  expect(split.map(g=>buildDraftCsv(g.draft,brands).colorsizes.rows[0][3])).toEqual(['S','M 割引相談可']);
  const entries=upsertSplitBatch([],workspace(),split);expect(entries.map(e=>e.draft.sizes[0].discountEligible)).toEqual([false,true]);
 });
 it('이전 일괄 목록을 읽고 CSV 생성할 때 재계산하며 구매가 수정·재고 없음·환율 누락에서 오래된 true를 제거한다',()=>{
  const w=workspace(),d=draft();d.sizes=d.sizes.map(r=>({...r,discountEligible:true}));
  const entries=upsertBatch([],w,d);expect(entries[0].draft.sizes.map(r=>r.discountEligible)).toEqual([false,true]);
  const data=new Map<string,unknown>(),storage:StorageAdapter={read:<T>(k:string,f:T)=>(data.get(k)??f) as T,write:(k,v)=>{data.set(k,structuredClone(v));return true;},remove:k=>{data.delete(k);}};
  saveBatch(storage,entries);expect(readBatch(storage).entries[0].draft.sizes.map(r=>r.discountEligible)).toEqual([false,true]);
  expect(batchEntryResult(entries[0],brands).colorsizes.rows.map(r=>r[3])).toEqual(['S','M 割引相談可']);
  const next={...w,rows:purchasePriceRows(w.rows,'M',90000)};
  expect(updateBatchPurchaseRows(entries,next,{...costs,shippingKrw:8950})[0].draft.sizes.map(r=>r.discountEligible)).toEqual([false,false]);
  expect(batchStockDraft({workspace:{...w,fx:null},draft:d}).sizes.every(r=>r.discountEligible===false)).toBe(true);
  expect(batchStockDraft({workspace:{...w,rows:w.rows.map(r=>({...r,availability:'out-of-stock'}))},draft:d}).sizes.every(r=>r.discountEligible===false)).toBe(true);
 });
});
