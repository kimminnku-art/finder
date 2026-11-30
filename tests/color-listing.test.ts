import {describe,it,expect} from 'vitest';
import {prepareColorListing,appendColorListings,existingKreamUrls,type ColorListingInput} from '../src/core/color-listing';
import {upsertBatch,type BatchWorkspace} from '../src/core/batch-listing';
import {buildDraftCsv,resolveCsvListing,type DraftCsvInput} from '../src/core/buyma-csv';
import {defaults,packingDefaults,premiumEligible,weight} from '../src/core/calculations';
import {saleDefaults,shippingDefaults,jkShipping} from '../src/core/sales';
import {listingBasePrice,listingOffers,listingPricingDefaults} from '../src/core/listing-pricing';
import {listingStorageKey,registrationStorageKey,registrationPrices} from '../src/core/registration';
import {productSaleSettings} from '../src/core/customs-settings';
import {analysisReferencePrice} from '../src/core/reference-price';
import {emptyProduct,type Price} from '../src/core/types';
// @ts-expect-error Browser storage module intentionally ships as JavaScript.
import {productPhotoKey} from '../public/studio/product-store.mjs';

const now='2026-11-23T12:00:00Z';
const price=(size:string,amount:number|null,availability?:Price['availability']):Price=>({size,amount,availability,kind:'instant-buy',source:'public',sourceUrl:'https://kream.co.kr/products/102',observedAt:now,note:''});
function workspace():BatchWorkspace{return {version:1,product:{...emptyProduct(),platform:'buyma',url:'https://www.buyma.com/item/123/',name:'Jacket Black',originalName:'Jacket Black',brand:'adidas',category:'의류',model:'ABC-BK',color:'Black',image:'https://images.example/old.jpg',sizes:['XS','S','M'],provenance:{sheet:'private research'},listingVariantId:'old-split'},candidate:{...emptyProduct(),platform:'kream',url:'https://kream.co.kr/products/101',color:'Black'},url:'https://www.buyma.com/item/123/',kurl:'https://kream.co.kr/products/101',rows:[price('S',999999)],selected:'S',settings:defaults,packing:{...packingDefaults('의류'),basis:'공식 자료',source:'old official',referenceSize:'S'},extra:1000,fast:false,feeMode:'auto',official:{grams:400,size:'S',source:'old official',checkedAt:now},internationalShipping:shippingDefaults,saleSettings:{...saleDefaults,mode:'price',saleJpy:90000},salePrices:{S:90000},fx:{krwPer100Jpy:900,date:'2026-11-22',requestedDate:'2026-11-23',checkedAt:now,source:'test',sourceUrl:'',note:'',method:'manual'}};}
function draft():DraftCsvInput{return {title:'adidas ブラック ABC-BK',description:'Black denim jacket。カラー：ブラック。品番：ABC-BK。',sizes:[{size:'S',sale:90000}],basePriceJpy:90000,pricingOptions:{...listingPricingDefaults(),overrides:{S:'manual'},manualExtras:{S:29000},discountOverrides:{S:'show'}},imageUrls:['https://images.example/old.jpg'],settings:{managementNumber:'PF-OLD',brandId:'105',brandName:'',categoryId:'3301',themeId:'57',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000',listingMode:'auto'}};}
function input(id=102):ColorListingInput{return {url:`https://www.kream.co.kr/products/${id}?base_product_id=101`,name:'Jacket Green',color:'Green',colorNameJa:'グリーン',colorId:'6',model:'ABC-GR',image:'https://images.example/green.jpg',sizes:['XS','S','M'],prices:[price('XS',null,'out-of-stock'),price('S',150000,'available'),price('M',180000,'available')].map(p=>({...p,sourceUrl:`https://kream.co.kr/products/${id}`}))};}

describe('색상별 독립 출품',()=>{
 it('새 색상은 미선택으로 담고 기존 선택 및 업데이트 이후 선택 상태를 보존',()=>{
  const original=workspace();delete original.product.listingVariantId;
  const selected=upsertBatch([],original,draft());
  const first=prepareColorListing(workspace(),draft(),input(102),now),second=prepareColorListing(workspace(),draft(),input(103),now);
  const before=structuredClone(selected),added=appendColorListings(selected,[first,second],now);
  expect(selected).toEqual(before);expect(added.map(e=>e.included)).toEqual([true,false,false]);
  const updated=upsertBatch(added,first.workspace,{...first.draft,title:'수정한 색상 상품'});
  expect(updated.map(e=>e.included)).toEqual([true,false,false]);
  const manuallySelected=updated.map((e,i)=>i===1?{...e,included:true}:e);
  expect(upsertBatch(manuallySelected,first.workspace,first.draft).map(e=>e.included)).toEqual([true,true,false]);
  const unselected=selected.map(e=>({...e,included:false}));
  expect(appendColorListings(unselected,[first]).every(e=>!e.included)).toBe(true);
 });
 it('새 색상의 구매처는 부모가 아닌 해당 색상 KREAM URL이며 CSV에도 반영',()=>{
  const d={...draft(),purchaseUrl:'https://kream.co.kr/products/101'},prepared=prepareColorListing(workspace(),d,input(102),now);
  expect(prepared.draft.purchaseUrl).toBe('https://kream.co.kr/products/102');const csv=buildDraftCsv(prepared.draft,[['105','adidas',false]]);
  expect(csv.items.rows[0][csv.items.headers.indexOf('買付先URL1')]).toBe('https://kream.co.kr/products/102');expect(d.purchaseUrl).toBe('https://kream.co.kr/products/101');
 });
 it('기존 상품·사진·연구·공식무게·판매가를 섞지 않고 공통 설정만 재사용',()=>{
  const w=workspace(),d=draft(),before=structuredClone({w,d}),next=prepareColorListing(w,d,input(),now);
  expect({w,d}).toEqual(before);
  expect(next.workspace.product.url).toBe('https://kream.co.kr/products/102');
  expect(next.workspace.product.listingVariantId).toBeUndefined();expect(next.workspace.candidate).toBeNull();
  expect(next.workspace.product.provenance.cloneReferenceBuyma).toBe(w.product.url);
  expect(next.workspace.product.provenance.sheet).toBeUndefined();expect(next.workspace.product.research).toBeUndefined();expect(next.workspace.product.referenceOfficial).toBeUndefined();
  expect(next.workspace.product.image).toBe(input().image);expect(next.draft.imageUrls).toEqual([]);
  expect(next.workspace.official).toBeNull();expect(next.workspace.packing.basis).toBe('추정값');expect(next.workspace.packing.referenceSize).toBe('');
  expect(next.workspace.saleSettings.mode).toBe('margin');expect(next.workspace.saleSettings.saleJpy).toBeNull();expect(next.workspace.salePrices).toEqual({});expect(next.draft.basePriceJpy).not.toBe(90000);
  expect(next.draft.settings.themeId).toBe('57');expect(next.draft.pricingOptions).toEqual({...listingPricingDefaults(),overrides:{},manualExtras:{},discountOverrides:{}});
  next.workspace.settings.regular=99;next.workspace.packing.product=99;next.draft.settings.themeId='0';expect({w,d}).toEqual(before);
 });
 it('색상별 등록 키·사진 키·일괄 ID·관리번호가 독립적이고 원본 목록 보존',()=>{
  const original=workspace();delete original.product.listingVariantId;
  const entries=upsertBatch([],original,draft()),a=prepareColorListing(workspace(),draft(),input(102),now),b=prepareColorListing(workspace(),draft(),input(103),now),result=appendColorListings(entries,[a,b],now);
  expect(result).toHaveLength(3);expect(result[0]).toBe(entries[0]);
  for(const identity of [(e:typeof result[number])=>e.id,(e:typeof result[number])=>listingStorageKey(e.workspace.product),(e:typeof result[number])=>registrationStorageKey(e.workspace.product),(e:typeof result[number])=>productPhotoKey(e.workspace.product),(e:typeof result[number])=>e.draft.settings.managementNumber])expect(new Set(result.map(identity)).size).toBe(3);
  a.workspace.rows[0].note='changed';expect(result[1].workspace.rows[0].note).not.toBe('changed');
 });
 it('새 원가의 기존 마진 계산과 최저가·중앙값 평균 및 100엔 반올림을 그대로 사용',()=>{
  const n=prepareColorListing(workspace(),draft(),input(),now),w=n.workspace;
  const calculated=registrationPrices(w.rows,{costs:w.settings,premium:premiumEligible(w.product),fast:w.fast,extra:w.extra,shippingKrw:jkShipping(weight(w.packing)?.comparison)?.total??null,rate:900,settings:productSaleSettings(w.product,null,w.saleSettings),prices:{}});
  expect(n.draft.basePriceJpy).toBe(listingBasePrice(analysisReferencePrice(calculated)?.priceJpy,n.draft.pricingOptions));
  expect(n.draft.sizes.find(r=>r.size==='S')?.sale).toBe(calculated.find(r=>r.size==='S')?.saleJpy);
  const custom=prepareColorListing(workspace(),draft(),{...input(),basePriceJpy:23449},now);expect(custom.draft.basePriceJpy).toBe(23400);
  const offers=listingOffers(custom.draft.sizes.filter(r=>r.availability!=='out-of-stock'),custom.draft.basePriceJpy,custom.draft.pricingOptions);expect(offers.offers.every(o=>o.extraJpy===null||o.extraJpy%1000===0)).toBe(true);
 });
 it('구매입찰만 BUYMA 재고 코드 0을 넣고 가격 미확인 사이즈는 판매 가능으로 내보내지 않음',()=>{
  const i=input();i.sizes.push('L','XL');i.prices.push(price('L',null,'available'));
  const prepared=prepareColorListing(workspace(),draft(),i,now),result=buildDraftCsv(prepared.draft,[['105','adidas',false]]);
  expect(result.errors).toEqual([]);
  expect(prepared.workspace.rows.find(r=>r.size==='XL')?.availability).toBeUndefined();expect(prepared.workspace.rows.find(r=>r.size==='L')?.availability).toBeUndefined();
  expect(prepared.draft.sizes.map(r=>r.size)).toEqual(['XS','S','M']);expect(prepared.draft.settings.listingMode).toBe('draft');
  const stock=result.colorsizes.headers.indexOf('在庫ステータス'),size=result.colorsizes.headers.indexOf('サイズ名称');
  expect(result.colorsizes.rows.find(r=>r[size]==='XS')?.[stock]).toBe('0');expect(result.colorsizes.rows.filter(r=>r[stock]==='1')).toHaveLength(2);
 });
 it('색상·품번을 바꾼 참고 설명은 검토 초안이며 사용자 직접 입력은 그대로 사용',()=>{
  const prepared=prepareColorListing(workspace(),draft(),input(),now);
  expect(prepared.draft.title).toBe('adidas グリーン ABC-GR');expect(prepared.draft.description).not.toMatch(/Black|ブラック|ABC-BK/);expect(prepared.draft.settings.listingMode).toBe('draft');expect(prepared.warnings.join()).toContain('검토');
  const edited=prepareColorListing(workspace(),draft(),{...input(),title:'직접 제목',description:'직접 설명'},now);expect(edited.draft.title).toBe('직접 제목');expect(edited.draft.description).toBe('직접 설명');expect(edited.draft.settings.listingMode).toBe('auto');
  expect(resolveCsvListing(edited.draft).mode).toBeDefined();
 });
 it('삽입한 일본어 색상과 품번을 다시 치환하거나 브랜드 단어를 손상시키지 않음',()=>{
  const w=workspace(),d=draft();w.product.color='Green';d.settings.colorName='グリーン';d.title='Evergreen Green グリーン ABC-BK';
  const n=prepareColorListing(w,d,{...input(),color:'Light Green',colorNameJa:'ライトグリーン',model:'GREEN-NEW'},now);
  expect(n.draft.title).toBe('Evergreen ライトグリーン ライトグリーン GREEN-NEW');
 });
 it('기존 BUYMA 연결 KREAM과 새 색상의 추적 URL 중복 모두 원자적으로 거부',()=>{
  const w=workspace();delete w.product.listingVariantId;const entries=upsertBatch([],w,draft()),before=structuredClone(entries),a=prepareColorListing(workspace(),draft(),input(),now);
  expect(existingKreamUrls(entries)).toEqual(new Set(['https://kream.co.kr/products/101']));
  expect(()=>prepareColorListing(w,draft(),{...input(),url:'https://kream.co.kr/products/101?foo=1'},now)).toThrow('기준 상품');
  const duplicate=structuredClone(a);duplicate.workspace.product.model='different';expect(()=>appendColorListings(entries,[a,duplicate])).toThrow('이미');expect(entries).toEqual(before);
  const existing=appendColorListings(entries,[a]);expect(()=>appendColorListings(existing,[a])).toThrow('이미');
 });
 it('100개 한도와 관리번호 충돌을 처리하며 반쯤 추가하지 않음',()=>{
  const a=prepareColorListing(workspace(),draft(),input(),now),b=prepareColorListing(workspace(),draft(),input(103),now);b.draft.settings.managementNumber=a.draft.settings.managementNumber;
  const entries=appendColorListings([],[a,b]);expect(new Set(entries.map(e=>e.draft.settings.managementNumber)).size).toBe(2);
  const full=Array.from({length:100},(_,i)=>({...entries[0],id:'old-'+i}));expect(()=>appendColorListings(full,[b])).toThrow('최대 100개');expect(full).toHaveLength(100);
 });
 it('이전 색상 가격·잘못된 기본가·동일 사이즈 중복은 거부',()=>{
  expect(()=>prepareColorListing(workspace(),draft(),{...input(),prices:[{...price('S',10000),sourceUrl:'https://kream.co.kr/products/101'}]})).toThrow('다른 색상');
  expect(()=>prepareColorListing(workspace(),draft(),{...input(),basePriceJpy:-1})).toThrow('기본 판매가');
  expect(()=>prepareColorListing(workspace(),draft(),{...input(),prices:[price('S',10000),price('s',20000)]})).toThrow('중복');
 });
});
