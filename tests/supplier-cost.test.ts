import {describe,expect,it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {BatchSupplierSearch} from '../src/components/BatchSupplierSearch';
import {applySupplierOffer,commonListingSupplier,kreamPriceRow,latestSupplierOffers,matchesSupplierProduct,matchesSupplierSize,rowCost,supplierComparisonProduct,withKreamPriceRow} from '../src/core/supplier-cost';
import {batchEntryResult,batchStockDraft,upsertBatch,validWorkspace,saveBatch,readBatch,restoreBatchEditor,type BatchWorkspace} from '../src/core/batch-listing';
import {applyBatchSupplierCosts,batchSupplierSizes,cheaperSupplierCandidates} from '../src/core/batch-supplier-cost';
import type {StorageAdapter} from '../src/core/storage';
import {csvZip,type DraftCsvInput} from '../src/core/buyma-csv';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
import {registrationOffers} from '../src/core/registration';
import {emptyProduct,type Price,type Product} from '../src/core/types';
import type {SupplierOffer} from '../src/supplier-offer-inbox';

const product:Product={...emptyProduct(),name:'Air Force',platform:'kream',url:'https://kream.co.kr/products/2345',model:'CW2288-111',color:'White',category:'신발',sizes:['27','27.5']};
const offer:SupplierOffer={id:'bbd1e804-94da-41c3-903d-16a86db0ed71',url:'https://shop.example/items/2711',shopName:'편집숍',title:'에어 포스',sku:'cw2288-111',color:'화이트',size:'270 mm',priceKrw:96_000,shippingKrw:3_000,feeKrw:0,capturedAt:'2026-11-29T10:00:00Z',inStock:true};
const rows:Price[]=product.sizes.map(size=>({size,amount:100000,source:'manual',kind:'instant-buy',sourceUrl:product.url,observedAt:null,note:'KREAM 확인',availability:'available'}));
const workspace:BatchWorkspace={version:1,product,candidate:null,url:product.url,kurl:product.url,rows,selected:'27',settings:defaults,packing:packingDefaults('신발'),extra:0,fast:true,feeMode:'regular',official:null,internationalShipping:shippingDefaults,saleSettings:saleDefaults,salePrices:{'27':25000,'27.5':25000},fx:null};
const draft:DraftCsvInput={title:'商品名',description:'商品説明',basePriceJpy:25000,sizes:product.sizes.map(size=>({size,sale:25000,referenceSizeId:'3'})),settings:{managementNumber:'PF-SAMPLE-01',brandId:'105',brandName:'',categoryId:'3301',colorName:'ホワイト',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000',listingMode:'draft'}};
const costs={costs:defaults,premium:false,fast:true,extra:0,shippingKrw:8950,rate:900,settings:saleDefaults,prices:workspace.salePrices};

describe('선택한 사이즈의 구매처 원가',()=>{
 it('같은 구매처/규격의 최신 확인값만 표시하고 적용해 둔 가격은 별도로 보존한다',()=>{
  const applied=applySupplierOffer(rows,product,'27',offer);
  const newer={...offer,id:'f14ee29b-aa25-4a9f-b1d7-3b93b37803d3',size:'27 cm',capturedAt:'2026-11-30T10:00:00Z',inStock:false,priceKrw:99999};
  const otherShop={...offer,url:'https://another.example/items/27'};
  expect(latestSupplierOffers([newer,otherShop,offer],product)).toEqual([newer,otherShop]);
  expect(applied[0].supplierOffer).toEqual(offer);
 });
 it('명시적으로 연결한 KREAM의 품번·색상만 사용하고 원본과 충돌하는 후보는 배제한다',()=>{
  const buyma={...product,url:'https://www.buyma.com/item/123/',model:'',color:''};
  expect(matchesSupplierProduct(supplierComparisonProduct(buyma,product,product.url),offer)).toBe(true);
  expect(supplierComparisonProduct(buyma,product,'https://kream.co.kr/products/6789')).toBe(buyma);
  expect(matchesSupplierProduct(supplierComparisonProduct({...buyma,color:'Black'},product,product.url),offer)).toBe(false);
 });
 it('동일 품번·색상·사이즈만 적용하고 수수료와 배송을 한 번씩 합산한다',()=>{
  const updated=applySupplierOffer(rows,product,'27',offer);
  expect(updated[1]).toBe(rows[1]);expect(updated[0].sourceUrl).toBe(offer.url);
  expect(rowCost(rows[0],defaults,false,true,0)?.total).toBe(108300);
  expect(rowCost(updated[0],defaults,true,true,500)?.total).toBe(99500);
  const profits=(list:Price[])=>registrationOffers(list,costs,25000).map(row=>row.profit?.profitKrw);
  expect(profits(updated)[0]!-profits(rows)[0]!).toBeCloseTo(9300);expect(profits(updated)[1]).toBe(profits(rows)[1]);
  expect(applySupplierOffer(updated,product,'27',null)).toEqual(rows);
 });
 it('가격 담기 대상이 다르거나 품절·사이즈 중복이면 적용하지 않는다',()=>{
  for(const mismatch of [{sku:'CW2288-112'},{color:'off white'},{size:'270 (US 9)'},{size:'W270'},{inStock:false}])
   expect(()=>applySupplierOffer(rows,product,'27',{...offer,...mismatch})).toThrow();
  expect(()=>applySupplierOffer([...rows,{...rows[0],size:'270 mm'}],product,'27',offer)).toThrow('중복');
  expect(matchesSupplierProduct({...product,color:''},offer)).toBe(false);
  expect(matchesSupplierSize({...product,category:'의류'},'27',offer)).toBe(false);
 });
 it('KREAM 재확인은 선택한 편집숍에 영향을 주지 않으며 복원하면 최근 구매입찰이 반영된다',()=>{
  const applied=applySupplierOffer(rows,product,'27',offer);
  const changed=withKreamPriceRow(applied[0],{...rows[0],availability:'out-of-stock',amount:null});
  expect(changed.supplierOffer).toEqual(offer);expect(changed.availability).toBe('available');
  expect(kreamPriceRow(changed).amount).toBeNull();expect(validWorkspace({...workspace,rows:[changed,rows[1]]})).toBe(true);
  expect(applySupplierOffer([changed,rows[1]],product,'27',null)[0]).toMatchObject({availability:'out-of-stock',amount:null,sourceUrl:product.url});
 });
 it('구매 가능한 모든 사이즈가 같은 구매처일 때 개별 및 일괄 CSV ZIP에 실제 주소와 이름을 쓴다',()=>{
  const one=applySupplierOffer(rows,product,'27',offer);
  const w={...workspace,rows:one};
  expect(commonListingSupplier(one,draft.sizes)).toBeUndefined();
  const mixed=batchStockDraft({workspace:w,draft});
  expect(mixed.purchaseUrl).toBe(product.url);expect(mixed.supplierPurchase).toBeUndefined();
  const partial={...draft,sizes:[draft.sizes[0]]};
  const saved=upsertBatch([],w,partial)[0];
  const result=batchEntryResult(saved,[['105','adidas',false]]);
  expect(result.errors).toEqual([]);expect(result.items.rows[0].slice(20,22)).toEqual(['편집숍',offer.url]);
  expect(csvZip(result).length).toBeGreaterThan(0);
  expect(commonListingSupplier(one,[draft.sizes[0],{...draft.sizes[1],availability:'out-of-stock'}])).toEqual(offer);
 });
});

describe('일괄·미계산 목록의 사이즈별 원가 적용',()=>{
 const larger:SupplierOffer={...offer,id:'a5e515fe-53c7-4bf7-a15d-da25711873bd',size:'275',priceKrw:105000};
 const w:BatchWorkspace={...workspace,fx:{krwPer100Jpy:900,date:'2026-11-20',requestedDate:'2026-11-20',checkedAt:'2026-11-21T01:00:00Z',source:'수동',sourceUrl:'',method:'manual',note:''}};
 const entry=upsertBatch([],w,draft)[0];
 const offers=[offer,larger];
 it('목록에는 현재 총원가보다 낮은 사이즈와 구매처만 표시하고 원문 검색은 펼칠 때만 연다',()=>{
  const render=(inbox:SupplierOffer[])=>renderToStaticMarkup(createElement(BatchSupplierSearch,{entry,inbox,onSave:()=>true}));
  const expensive={...larger,shopName:'비싼 구매처',priceKrw:150000},html=render([offer,expensive]);
  expect(html).toContain('저렴한 사이즈 전체 선택 (1개)');
  expect(html).toContain('9,300원 절감');
  expect(html).not.toContain('비싼 구매처');
  expect(html).not.toContain('27.5 비교할 구매처');
  expect(html).not.toContain('<iframe');
  expect(render([expensive])).not.toContain('저렴한 사이즈 전체 선택');
 });
 it('사이즈별 최저가 순위를 표시하고 재고 미확인 또는 겹치는 규격은 선택하지 못하게 한다',()=>{
  const unavailable={...larger,inStock:false},unknown={...w.rows[1],amount:null,source:'unavailable' as const};
  const sizes=batchSupplierSizes({...entry,workspace:{...w,rows:[w.rows[0],unknown]}},[offer,unavailable,{...offer,sku:'wrong'}]);
  expect(sizes[0].candidates.map(c=>[c.id,c.total])).toEqual([[offer.id,99000],['kream',108300]]);
  expect(sizes[1].candidates).toHaveLength(2);
  expect(sizes[1].candidates.every(c=>!c.selectable&&c.total===null)).toBe(true);
  const duplicate={...entry,workspace:{...w,rows:[w.rows[0],{...w.rows[0],size:'270 mm'}]}};
  expect(batchSupplierSizes(duplicate,offers).every(r=>r.candidates.every(c=>!c.selectable))).toBe(true);
 });
 it('선택한 한 사이즈에만 저장하고 그 사이즈의 이익을 다시 계산한다',()=>{
  const prev=batchEntryResult(entry,[]).offers.map(o=>o.profit?.profitKrw);
  const changed=applyBatchSupplierCosts(entry,offers,new Map([['27',offer.id]]));
  expect(changed.workspace.rows[0].supplierOffer).toEqual(offer);
  expect(changed.workspace.rows[1]).toBe(entry.workspace.rows[1]);
  expect(changed.draft.sizes.map(s=>s.sale)).toEqual(draft.sizes.map(s=>s.sale));
  const next=batchEntryResult(changed,[]).offers.map(o=>o.profit?.profitKrw);
  expect(next[0]!-prev[0]!).toBeCloseTo(9300);expect(next[1]).toBe(prev[1]);
  expect(()=>applyBatchSupplierCosts(changed,offers,new Map([['27','kream']]))).toThrow();
  const kreamDiscount=withKreamPriceRow(changed.workspace.rows[0],{...rows[0],amount:70_000});
  const discounted={...changed,workspace:{...changed.workspace,rows:[kreamDiscount,rows[1]]}};
  expect(applyBatchSupplierCosts(discounted,offers,new Map([['27','kream']])).workspace.rows[0].amount).toBe(70_000);
 });
 it('전체를 선택해도 각 사이즈의 가격을 쓰며 실패한 후보가 하나라도 있으면 아무것도 적용하지 않는다',()=>{
  const applied=applyBatchSupplierCosts(entry,offers,new Map([['27',offer.id],['27.5',larger.id]]));
  expect(applied.workspace.rows.map(row=>row.amount)).toEqual([96000,105000]);
  expect(applied.draft.supplierPurchase?.url).toBe(offer.url);
  expect(()=>applyBatchSupplierCosts(entry,offers,new Map([['27',offer.id],['27.5',offer.id]]))).toThrow();
  expect(entry.workspace.rows).toEqual(rows);
  const unavailable={...offer,id:'60213481-445d-4fb8-b8ac-31967a6ce894',capturedAt:'2026-12-01T00:00:00Z',inStock:false};
  expect(()=>applyBatchSupplierCosts(entry,[...offers,unavailable],new Map([['27',offer.id]]))).toThrow();
  expect(batchSupplierSizes(applied,[unavailable]).find(r=>r.size==='27')?.candidates.some(c=>c.id===offer.id)).toBe(false);
 });
 it('원가가 미확인·동일·더 높거나 품절인 구매처는 비교 결과와 적용 대상에서 제외한다',()=>{
  const unavailable={...entry,workspace:{...w,rows:[{...rows[0],amount:null,availability:'out-of-stock' as const}]}};
  const cheaper=(item:typeof entry,list:SupplierOffer[])=>batchSupplierSizes(item,list).flatMap(cheaperSupplierCandidates);
  expect(cheaper(unavailable,[offer])).toEqual([]);
  expect(()=>applyBatchSupplierCosts(unavailable,offers,new Map([['27',offer.id]]))).toThrow();
  for(const rejected of [{...offer,shippingKrw:12300},{...offer,feeKrw:11000},{...offer,size:'28'},{...offer,color:'Black'},{...offer,inStock:false}]){
   expect(cheaper(entry,[rejected])).toEqual([]);
   expect(()=>applyBatchSupplierCosts(entry,[rejected],new Map([['27',offer.id]]))).toThrow();
  }
  expect(cheaper(entry,[{...offer,shippingKrw:12299}]).map(c=>c.total)).toEqual([108299]);
 });
 it('현재 원가가 있는 미계산 상품에 절감된 원가를 저장하고 재열기까지 검증한다',()=>{
  const unpriced=upsertBatch([],w,{...draft,basePriceJpy:null})[0];
  const next=applyBatchSupplierCosts(unpriced,offers,new Map([['27',offer.id]]));
  const data=new Map<string,unknown>(),storage:StorageAdapter={read:<T>(k:string,f:T)=>data.has(k)?structuredClone(data.get(k)) as T:f,write(k,v){data.set(k,structuredClone(v));return true;},remove(k){data.delete(k);}};
  saveBatch(storage,[next]);
  const loaded=readBatch(storage);
  expect(loaded.error).toBe('');expect(loaded.entries[0].queue).toBe('unpriced');expect(loaded.entries[0].draft.basePriceJpy).toBeNull();
  expect(loaded.entries[0].draft.sizes[0].availability).toBe('available');
  const restored=restoreBatchEditor(storage,loaded.entries[0]);
  expect(restored.rows[0].supplierOffer).toEqual(offer);expect(restored.rows[0].kreamBaseline?.availability).toBe('available');
 });
});
