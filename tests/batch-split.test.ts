import {describe,it,expect} from 'vitest';
import {upsertSplitBatch,upsertBatch,readBatch,saveBatch,restoreBatchEditor,batchProductId,batchEntryResult,batchSplitSiblings,buildBatchCsv,BATCH_STORAGE_KEY,type BatchWorkspace,type SplitBatchDraft} from '../src/core/batch-listing';
import {listingStorageKey,registrationStorageKey,registrationBasePriceKey,registrationPricingKey} from '../src/core/registration';
import {listingPricingDefaults} from '../src/core/listing-pricing';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
import {emptyProduct} from '../src/core/types';
import type {DraftCsvInput} from '../src/core/buyma-csv';
import type {StorageAdapter} from '../src/core/storage';
// @ts-expect-error The vendored browser module is JavaScript; identity is pure and safe to test in Node.
import {productPhotoKey} from '../public/studio/product-store.mjs';

function workspace(id=1):BatchWorkspace{return {version:1,product:{...emptyProduct(),url:`https://www.buyma.com/item/${id}/`,brand:'adidas',name:'상품 '+id,model:'M'+id,color:'Black',sizes:['XS','S','M','L','XL']},candidate:null,url:`https://www.buyma.com/item/${id}/`,kurl:'',rows:['XS','S','M','L','XL'].map(size=>({size,amount:size==='XL'?null:100000,kind:'instant-buy',source:'manual',sourceUrl:'',observedAt:null,note:'',...(size==='XL'?{availability:'out-of-stock' as const}:{})})),selected:'M',settings:defaults,packing:packingDefaults('의류'),extra:0,fast:false,feeMode:'auto',official:null,internationalShipping:shippingDefaults,saleSettings:{...saleDefaults,mode:'price'},salePrices:{XS:40000,S:42000,M:60000,L:90000,XL:null},fx:null};}
function draft(sizes=['XS','S','M','L','XL'],base=42000):DraftCsvInput{return {title:'adidas 商品',description:'商品説明',basePriceJpy:base,pricingOptions:listingPricingDefaults(),sizes:sizes.map(size=>({size,sale:workspace().salePrices[size]??0,...(size==='XL'?{availability:'out-of-stock' as const}:{})})),settings:{managementNumber:'PF-ORIGINAL',brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}};}
function groups():SplitBatchDraft[]{return [{groupId:'low',label:'낮은 가격',draft:draft(['XS','S'],42000)},{groupId:'high',label:'높은 가격',draft:draft(['M','L','XL'],90000)}];}
function memory(){const values=new Map<string,unknown>();return {values,storage:{read:<T>(key:string,fallback:T):T=>structuredClone(values.get(key)??fallback) as T,write:(key:string,value:unknown)=>{values.set(key,structuredClone(value));return true;},remove:(key:string)=>{values.delete(key);}} satisfies StorageAdapter};}

describe('가격대별 출품 묶음 저장',()=>{
 it('묶음을 하나만 내보내거나 다른 묶음을 목록에서 빼도 일본어 설명에 상대편의 판매 사이즈를 붙인다',()=>{
  const {storage}=memory(),all=upsertSplitBatch([],workspace(),groups());
  const unrelated=upsertSplitBatch([],workspace(2),groups());
  expect(batchSplitSiblings(all[0],[...all,...unrelated])).toEqual([{familyId:all[0].split!.sourceId,managementId:all[1].draft.settings.managementNumber,sizes:['M','L']}]);
  all[0].draft.description='2026/11/28\n商品紹介';
  saveBatch(storage,[all[0]]);
  const remaining=readBatch(storage).entries,output=buildBatchCsv(remaining,[['105','adidas',false]]);
  const body=output.items.rows[0][output.items.headers.indexOf('商品コメント')];
  expect(body).toMatch(/2026\/11\/28\n【他のサイズ/);expect(body).toContain('M / L');expect(body).not.toMatch(/XL|XS/);
  expect(remaining[0].draft.description).toBe(all[0].draft.description);
  expect(buildBatchCsv([{...all[0],draft:{...all[0].draft,description:''}}],[]).errors.join(' ')).toContain('상품 설명을 입력');
  expect(buildBatchCsv([{...all[0],draft:{...all[0].draft,description:'あ'.repeat(1499)}}],[]).errors.join(' ')).toContain('3,000');
 });
 it('이전 저장본은 실제 남아 있는 형제만 복원하고 묶음 재편성·개별 품절 수정을 반영한다',()=>{
  const {storage}=memory(),first=upsertSplitBatch([],workspace(),groups());
  for(const entry of first)delete entry.split!.members;
  storage.write(BATCH_STORAGE_KEY,{version:1,entries:first.slice(0,1)});expect(batchSplitSiblings(readBatch(storage).entries[0])).toEqual([]);
  storage.write(BATCH_STORAGE_KEY,{version:1,entries:first});expect(batchSplitSiblings(readBatch(storage).entries[0])[0].sizes).toEqual(['M','L']);
  const editedWorkspace=structuredClone(first[1].workspace);editedWorkspace.rows[0].availability='out-of-stock';
  const changed=upsertBatch(first,editedWorkspace,first[1].draft);
  expect(batchSplitSiblings(changed[0])[0].sizes).toEqual(['L']);
  const single=upsertSplitBatch(changed,workspace(),[groups()[0]]);
  expect(batchSplitSiblings(single[0])).toEqual([]);
 });
 it('미계산 목록에서 가격을 정해 여러 묶음으로 나눠도 같은 목록에 체크 해제 상태로 저장',()=>{
  const w=workspace(),original=upsertBatch([],w,{...draft(),basePriceJpy:null});
  const first=upsertSplitBatch(original,w,groups());
  expect(first.map(e=>[e.queue,e.included])).toEqual([['unpriced',false],['unpriced',false]]);
  first[0].included=true;
  const changed=groups();changed[1].groupId='new-high';
  const updated=upsertSplitBatch(first,w,changed);
  expect(updated.map(e=>[e.queue,e.included])).toEqual([['unpriced',true],['unpriced',false]]);
 });
 it('원본을 별도 번호의 묶음으로 교체하고 다른 상품과 원본 입력을 보존',()=>{
  const w=workspace(),original=upsertBatch([],w,draft()),all=upsertBatch(original,workspace(2),{...draft(),settings:{...draft().settings,managementNumber:'PF-OTHER'}}),before=structuredClone(all),input=groups();
  const next=upsertSplitBatch(all,w,input,'2026-11-23');
  expect(next).toHaveLength(3);expect(next[2]).toEqual(all[1]);expect(next.slice(0,2).map(e=>e.id)).toEqual(['buyma:1|split:low','buyma:1|split:high']);
  expect(new Set(next.map(e=>e.draft.settings.managementNumber)).size).toBe(3);expect(next[0].draft.settings.managementNumber).not.toBe('PF-ORIGINAL');
  expect(next[0].workspace.rows.map(r=>r.size)).toEqual(['XS','S']);expect(next[0].workspace.product.sizes).toEqual(['XS','S']);expect(next[0].workspace.salePrices).toEqual({XS:40000,S:42000});expect(next[0].workspace.selected).toBe('XS');
  expect(productPhotoKey(next[0].workspace.product)).toBe(productPhotoKey(w.product));expect(productPhotoKey(next[1].workspace.product)).toBe(productPhotoKey(w.product));
  input[0].draft.title='changed';w.rows[0].amount=9;expect(next[0].draft.title).toBe('adidas 商品');expect(next[0].workspace.rows[0].amount).toBe(100000);expect(all).toEqual(before);
 });
 it('같은 묶음 재담기는 ID·관리번호·처음 담은 시각을 유지하고 이전 묶음 수를 정리',()=>{
  const first=upsertSplitBatch([],workspace(),groups(),'first');first[0].included=false;
  const moved=groups();moved[0].draft=draft(['XS','S','M'],60000);moved[1].draft=draft(['L','XL'],90000);
  const next=upsertSplitBatch(first,workspace(),moved,'second');
  expect(next.map(e=>e.draft.settings.managementNumber)).toEqual(first.map(e=>e.draft.settings.managementNumber));expect(next[0].included).toBe(false);expect(next[0].addedAt).toBe('first');expect(next[0].updatedAt).toBe('second');expect(next[1].draft.sizes.map(s=>s.size)).toEqual(['L','XL']);
  expect(upsertSplitBatch(next,workspace(),[moved[0]])).toHaveLength(1);
 });
 it('저장·복원·개별 수정이 원본과 다른 묶음 저장키를 건드리지 않고 품절을 원래 묶음에만 유지',()=>{
  const {storage}=memory(),w=workspace(),entries=upsertSplitBatch([],w,groups());storage.write(listingStorageKey(w.product),{title:'원본 제목',body:'원본 설명'});saveBatch(storage,entries);
  const loaded=readBatch(storage);expect(loaded.error).toBe('');expect(loaded.entries).toEqual(entries);
  for(const entry of loaded.entries)restoreBatchEditor(storage,entry);
  expect(storage.read(listingStorageKey(w.product),{})).toEqual({title:'원본 제목',body:'원본 설명'});
  const keys=[listingStorageKey,registrationStorageKey,registrationBasePriceKey,registrationPricingKey];for(const key of keys)expect(new Set([w.product,...entries.map(e=>e.workspace.product)].map(key)).size).toBe(3);
  const changed={...entries[0].draft,title:'低価格の編集',basePriceJpy:45000};const next=upsertBatch(entries,entries[0].workspace,changed);expect(next[0].split).toEqual(entries[0].split);expect(next[1]).toEqual(entries[1]);
  restoreBatchEditor(storage,next[0]);expect(storage.read(registrationBasePriceKey(entries[0].workspace.product),null)).toBe(45000);expect(storage.read(registrationBasePriceKey(entries[1].workspace.product),null)).toBe(90000);
  const brands:[string,string,boolean][]=[['105','adidas',false]],low=batchEntryResult(next[0],brands),high=batchEntryResult(next[1],brands);
  expect(low.colorsizes.rows).toHaveLength(2);expect(high.colorsizes.rows).toHaveLength(3);const stockIndex=high.colorsizes.headers.indexOf('在庫ステータス');expect(high.colorsizes.rows.filter(row=>row[stockIndex]==='0')).toHaveLength(1);
  const combined=buildBatchCsv(next,brands);expect(combined.errors).toEqual([]);expect(combined.items.rows).toHaveLength(2);expect(combined.colorsizes.rows).toHaveLength(5);
  const itemId=combined.items.headers.indexOf('商品管理番号'),priceIndex=combined.items.headers.indexOf('単価'),sizeId=combined.colorsizes.headers.indexOf('商品管理番号'),sizeName=combined.colorsizes.headers.indexOf('サイズ名称');
  expect(combined.items.rows.map(row=>row[priceIndex])).toEqual(['45000','90000']);expect(combined.items.rows.map(row=>row[itemId])).toEqual(next.map(e=>e.draft.settings.managementNumber));
  expect(combined.colorsizes.rows.filter(row=>row[sizeId]===next[0].draft.settings.managementNumber).map(row=>row[sizeName])).toEqual(['XS','S']);
  expect(combined.colorsizes.rows.filter(row=>row[sizeId]===next[1].draft.settings.managementNumber).map(row=>row[sizeName])).toEqual(['M','L','XL']);
 });
 it('같은 원본의 일반 담기와 사라진 묶음 업데이트 및 다른 묶음 사이즈 유입을 막음',()=>{
  const entries=upsertSplitBatch([],workspace(),groups());expect(()=>upsertBatch(entries,workspace(),draft())).toThrow('가격대별 묶음');
  expect(()=>upsertBatch([],entries[0].workspace,entries[0].draft)).toThrow('변경되거나 제외');
  expect(()=>upsertBatch(entries,{...entries[0].workspace,rows:workspace().rows},entries[0].draft)).toThrow('다른 묶음');
  expect(()=>upsertBatch(entries,entries[0].workspace,draft(['M']))).toThrow('다른 묶음');expect(()=>upsertSplitBatch(entries,entries[0].workspace,groups())).toThrow('전체 상품');
 });
 it('정규화한 사이즈로 매칭하고 미국 사이즈 변형은 구별',()=>{
  const w=workspace();w.rows=w.rows.slice(0,2).map((r,i)=>({...r,size:i?'235 (US 5)':'235 (US 4.5)'}));w.product.sizes=w.rows.map(r=>r.size);w.salePrices={'235 (US 4.5)':40000,'235 (US 5)':50000};
  const gs=groups();gs[0].draft.sizes=[{size:'235 (US 4.5) +1000円',sale:40000}];gs[1].draft.sizes=[{size:'235 (US 5)',sale:50000}];const out=upsertSplitBatch([],w,gs);
  expect(out[0].workspace.rows[0].size).toBe('235 (US 4.5)');expect(out[1].workspace.rows[0].size).toBe('235 (US 5)');
 });
 it('중복·빈 묶음·존재하지 않는 사이즈·잘못된 가격을 원자적으로 거부',()=>{
  const entries=upsertBatch([],workspace(),draft()),before=structuredClone(entries);
  for(const mutate of [
   (g:SplitBatchDraft[])=>g[1].draft.sizes.push({...g[0].draft.sizes[0]}),
   (g:SplitBatchDraft[])=>{g[1].groupId=g[0].groupId;},
   (g:SplitBatchDraft[])=>{g[0].draft.sizes=[];},
   (g:SplitBatchDraft[])=>{g[0].draft.sizes=[{size:'unknown',sale:10}];},
   (g:SplitBatchDraft[])=>{g[0].draft.basePriceJpy=0;},
   (g:SplitBatchDraft[])=>{g[0].draft.basePriceJpy=NaN;},
   (g:SplitBatchDraft[])=>{g[0].label=' ';}
  ]){const g=groups();mutate(g);expect(()=>upsertSplitBatch(entries,workspace(),g)).toThrow();expect(entries).toEqual(before);}
 });
 it('100개 한도는 원본 교체를 감안하고 실패하면 기존 목록이 그대로 유지',()=>{
  let entries=upsertBatch([],workspace(),draft());for(let id=2;id<=100;id++)entries=upsertBatch(entries,workspace(id),draft());const before=structuredClone(entries);
  expect(()=>upsertSplitBatch(entries,workspace(),groups())).toThrow('최대 100개');expect(entries).toEqual(before);
  expect(upsertSplitBatch(entries.slice(0,99),workspace(),groups())).toHaveLength(100);
 });
 it('관리번호 충돌 시 새 고유 번호를 만들고 손상된 split 저장정보를 거부',()=>{
  const entries=upsertSplitBatch([],workspace(),groups()),{storage}=memory();entries[1].draft.settings.managementNumber=entries[0].draft.settings.managementNumber;
  const next=upsertSplitBatch(entries,workspace(),groups());expect(new Set(next.map(e=>e.draft.settings.managementNumber)).size).toBe(2);
  const broken=structuredClone(next);broken[0].split!.sourceId='wrong';expect(()=>saveBatch(storage,broken)).toThrow('형식');storage.write(BATCH_STORAGE_KEY,{version:1,entries:broken});expect(readBatch(storage).error).toContain('중단');
 });
 it('판매자가 직접 수정한 묶음 코멘트를 저장·복원하고 일괄 CSV에 그대로 내보낸다',()=>{
  const entries=upsertSplitBatch([],workspace(),groups()),{storage}=memory();
  const body='2026/11/28\n【別サイズ】\n・XL\nhttps://www.buyma.com/item/123/';
  const changed=upsertBatch(entries,entries[0].workspace,{...entries[0].draft,description:body,splitCommentManual:true});
  saveBatch(storage,changed);const saved=readBatch(storage).entries[0];
  restoreBatchEditor(storage,saved);
  expect(storage.read(listingStorageKey(saved.workspace.product),{})).toMatchObject({body,splitCommentManual:true});
  const csv=buildBatchCsv([saved],[]).items;
  expect(csv.rows[0][csv.headers.indexOf('商品コメント')]).toBe(body);
 });
 it('일반 상품의 기존 ID·저장키·업데이트 동작은 유지',()=>{
  const w=workspace(),first=upsertBatch([],w,draft());expect(batchProductId(w.product)).toBe('buyma:1');expect(listingStorageKey(w.product)).toBe('pf.listing.v1:'+encodeURIComponent(w.product.url+'|'+w.product.model));
  const next=upsertBatch(first,w,{...draft(),title:'수정'});expect(next).toHaveLength(1);expect(next[0].split).toBeUndefined();expect(next[0].draft.title).toBe('수정');
 });
});
