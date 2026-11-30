import {describe,it,expect} from 'vitest';
import {listingOffers,listingShippingGroups,listingPricingDefaults,listingBasePrice,offerSizeKey,remapPricingOptions,isListingPricingOptions,validManualExtra,type ListingPricingOptions} from '../src/core/listing-pricing';
import {registrationOffers,registrationOfferText,registrationPricingKey,readRegistrationPricing,type RegistrationCosts} from '../src/core/registration';
import {buildDraftCsv,csvZip,resolveCsvListing,type DraftCsvInput} from '../src/core/buyma-csv';
import {saveBatch,readBatch,upsertBatch,restoreBatchEditor,buildBatchCsv,type BatchWorkspace} from '../src/core/batch-listing';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
import {emptyProduct,type Price} from '../src/core/types';
import type {StorageAdapter} from '../src/core/storage';
import {strFromU8,unzipSync} from 'fflate';

const options=(change:Partial<ListingPricingOptions>={}):ListingPricingOptions=>({...listingPricingDefaults(),...change});
const sizes=(values:number[])=>values.map((sale,i)=>({size:String(23+i/2),sale}));
const input=(values=[45000,47049,58349,60050]):DraftCsvInput=>({title:'商品',description:'商品説明',sizes:sizes(values),basePriceJpy:45049,pricingOptions:options(),settings:{managementNumber:'PF-RULES',brandId:'0',brandName:'TEST',categoryId:'3321',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}});
const product={...emptyProduct(),url:'https://www.buyma.com/item/110016710/',model:'TEST',name:'Test'};
const costs:RegistrationCosts={costs:defaults,premium:false,fast:false,extra:0,shippingKrw:16950,rate:900,settings:{...saleDefaults,mode:'price'},prices:{'23':45000,'23.5':47049,'24':58349,'24.5':60050}};
const rows:Price[]=input().sizes.map(row=>({size:row.size,amount:300000,kind:'instant-buy',source:'manual',sourceUrl:'',observedAt:null,note:''}));
const workspace=():BatchWorkspace=>({version:1,product,candidate:null,url:product.url,kurl:'',rows,selected:'23',settings:defaults,packing:packingDefaults('신발'),extra:0,fast:false,feeMode:'auto',official:null,internationalShipping:shippingDefaults,saleSettings:costs.settings,salePrices:costs.prices,fx:null});
function memory(){const map=new Map<string,string>();return {read<T>(key:string,fallback:T){return map.has(key)?JSON.parse(map.get(key)!):fallback as T;},write(key:string,value:unknown){map.set(key,JSON.stringify(value));return true;},remove(key:string){map.delete(key);}} satisfies StorageAdapter;}

describe('기본가 100엔·추가금 1,000엔 반올림과 면제',()=>{
 it('기본가 반올림 옵션을 켜도 추가금을 이중 반올림하지 않고 500엔 경계를 보존',()=>{
  for(const roundTo of [1,100] as const){
   const r=listingOffers(sizes([58449,58450,58499,58500,58549]),45000,options({roundTo,waiveSmallExtra:false,autoInquiry:false}));
   expect(r.offers.map(row=>row.extraJpy)).toEqual([13000,13000,13000,14000,14000]);
   expect(r.offers.map(row=>row.totalJpy)).toEqual([58000,58000,58000,59000,59000]);
  }
 });
 it('기본가는 100엔·추가금은 원래 차액에서 1,000엔으로 반올림',()=>{
  expect(listingBasePrice(45049,options())).toBe(45000);expect(listingBasePrice(45050,options())).toBe(45100);
  const r=listingOffers(sizes([58349,58350]),45049,options({autoInquiry:false}));
  expect(r.offers.map(row=>[row.extraJpy,row.totalJpy])).toEqual([[13000,58000],[13000,58000]]);
 });
 it('반올림 후 2,000엔 이하만 면제하고 3,000엔은 유지',()=>{
  const r=listingOffers(sizes([46950,47000,47499,47500]),45000,options({autoInquiry:false}));
  expect(r.offers.map(row=>row.extraJpy)).toEqual([0,0,0,3000]);expect(r.offers.map(row=>row.totalJpy)).toEqual([45000,45000,45000,48000]);
 });
 it('상품별 면제 해제·반올림 해제와 사이즈별 예외가 독립적으로 동작',()=>{
  const r=listingOffers(sizes([46000,46000,59000,60000]),45000,options({autoInquiry:false,overrides:{'23':'charge','24':'waive','24.5':'inquiry'}}));
  expect(r.offers.map(row=>row.extraJpy)).toEqual([1000,0,0,15000]);expect(r.offers[3].label).toBe('24.5 お問い合わせ');
  expect(listingOffers(sizes([46001]),45000,options({waiveSmallExtra:false,autoInquiry:false,roundTo:1})).offers[0].extraJpy).toBe(1000);
  expect(listingOffers(sizes([46001]),45000,options({waiveSmallExtra:false,autoInquiry:false})).offers[0].extraJpy).toBe(1000);
 });
 it('면제한 가격으로 이익을 다시 계산하고 분석 원본은 보존',()=>{
  const before=structuredClone(costs),r=registrationOffers(rows,costs,45049,options());
  expect(r[1].saleJpy).toBe(47049);expect(r[1].profit?.sale).toBe(45000);expect(r[1].waived).toBe(true);
  expect(r[3].profit?.sale).toBe(60000);expect(r[3].inquiry).toBe(true);expect(costs).toEqual(before);
 });
 it('유효하지 않은 분석가와 기본가는 완성 출품가로 쓰지 않음',()=>{
  for(const bad of [null,0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER])expect(listingBasePrice(bad,options())).toBeNull();
  expect(listingOffers(sizes([0]),45000,options()).ready).toBe(false);
  const bad=input();bad.sizes[0].sale=0;expect(()=>csvZip(buildDraftCsv(bad,[]))).toThrow('판매가');
 });
 it('기본가 반올림을 꺼도 추가금은 1,000엔 단위이고 총액은 기본가+추가금과 일치',()=>{
  const p=options({roundTo:1,waiveSmallExtra:false,autoInquiry:false}),r=listingOffers(sizes([58351,58548,58549]),45049,p);
  expect(r.basePriceJpy).toBe(45049);expect(r.offers.map(row=>row.extraJpy)).toEqual([13000,13000,14000]);
  expect(r.offers.map(row=>row.totalJpy)).toEqual([58049,58049,59049]);
  const d=input([58351,58548,58549]);d.pricingOptions=p;const csv=buildDraftCsv(d,[]);expect(csv.errors).toEqual([]);expect(csv.items.rows[0][7]).toBe('45049');expect(csv.colorsizes.rows.map(row=>row[3])).toEqual(['23 +13000円','23.5 +13000円','24 +14000円']);
 });
 it('면제와 문의도 반올림한 추가금으로 판단하고 1~499엔 차액은 0엔 처리',()=>{
  const r=listingOffers(sizes([45499,45500,47499,47500]),45000,options({roundTo:1,autoInquiry:false}));
  expect(r.offers.map(row=>row.extraJpy)).toEqual([0,0,0,3000]);
  expect(listingOffers(sizes([45500]),45000,options({roundTo:1,waiveSmallExtra:false,autoInquiry:false})).offers[0].extraJpy).toBe(1000);
 });
 it('반올림으로 같아진 추가금은 배송방법 하나로 모으고 문의·면제는 제외',()=>{
  const r=listingOffers(sizes([58302,58499,58500,45000,46000,70000]),45000,options({roundTo:1,autoInquiry:false,overrides:{'25.5':'inquiry'}}));
  expect(listingShippingGroups(r.offers)).toEqual([{extraJpy:13000,sizes:['23','23.5']},{extraJpy:14000,sizes:['24']}]);
  expect(listingShippingGroups(r.offers.filter(row=>row.sourceLabel!=='23'))[0].sizes).toEqual(['23.5']);
 });
});

describe('절반 이상일 때 높은 차액부터 문의 표시',()=>{
 it('정확히 절반도 처리하고 문의를 실제 추가요금 대상에서 숨기지 않음',()=>{
  const r=listingOffers(sizes([45000,47000,58300,60100]),45000,options());
  expect(r.offers.map(row=>row.label)).toEqual(['23','23.5','24 +13000円','24.5 お問い合わせ']);
  expect(r).toMatchObject({actualExtraCount:2,numericExtraCount:1,inquiryCount:1,maxNumericCount:1,halfOrMore:true,numericHalfOrMore:false});
  expect(r.offers[3].extraJpy).toBe(15000);expect(r.offers[3].totalJpy).toBe(60000);
 });
 it('홀수·짝수·단일 옵션에서도 숫자 추가금은 엄격히 절반 미만',()=>{
  for(const count of [1,2,3,4,5,6,21]){
   const r=listingOffers(sizes(Array.from({length:count},(_,i)=>50000+i*100)),45000,options());
   expect(r.numericExtraCount).toBe(Math.floor((count-1)/2));expect(r.numericExtraCount*2).toBeLessThan(count);expect(r.halfOrMore).toBe(true);
  }
 });
 it('제외된 옵션은 분모·순위에 넣지 않고 복사와 편집이 같은 문의 대상을 표시',()=>{
  const r=registrationOffers(rows,costs,45000,options(),['23']);
  expect(r.find(row=>row.size==='24.5')?.inquiry).toBe(true);
  const text=registrationOfferText(r,['23'],45000,options());expect(text).toContain('24.5 お問い合わせ 割引相談可（価格はご購入前にお問い合わせください）');expect(text).not.toContain('60,000');expect(text).not.toContain('\n23（');
 });
 it('같은 추가금은 작은 사이즈부터 고르고 입력 순서·CSV 정렬에 영향받지 않음',()=>{
  const source=[{size:'L',sale:50000},{size:'S',sale:50000},{size:'M',sale:50000},{size:'XS',sale:45000}];
  const named=(s:typeof source)=>listingOffers(s,45000,options()).offers.filter(row=>row.inquiry).map(row=>row.sourceLabel).sort();
  expect(named(source)).toEqual(['M','S']);expect(named([...source].reverse())).toEqual(['M','S']);
 });
 it('자동 문의를 끄거나 수동 유지로 제외할 수 있고 고정 때문에 초과하면 그대로 알림',()=>{
  const source=sizes([45000,50000,60000,70000]);
  expect(listingOffers(source,45000,options({autoInquiry:false})).numericExtraCount).toBe(3);
  const r=listingOffers(source,45000,options({overrides:{'24.5':'charge','24':'charge'}}));
  expect(r.offers[1].inquiry).toBe(true);expect(r.offers[2].inquiry).toBe(false);expect(r.numericHalfOrMore).toBe(true);
 });
 it('불명확한 분석가는 자동 문의 대상 판정을 보류하고 재계산 시 중복 문구를 붙이지 않음',()=>{
  expect(listingOffers([{size:'23',sale:null},{size:'24',sale:60000}],45000,options()).inquiryCount).toBe(0);
  expect(offerSizeKey('23.5 (US 4.5) お問い合わせ')).toBe('23.5 (US 4.5)');
  expect(listingOffers([{size:'23.5 (US 4.5) お問い合わせ',sale:58300}],60000,options()).offers[0].label).toBe('23.5 (US 4.5)');
 });
});

describe('새 가격 옵션의 CSV·저장·복원',()=>{
 it('개별 CSV에 반올림·면제·문의 이름을 반영하고 실제 비율과 구매 가능 상태를 명시',()=>{
  const source=input(),before=structuredClone(source),r=buildDraftCsv(source,[]);expect(r.errors).toEqual([]);expect(r.items.rows[0][7]).toBe('45000');
  expect(r.colorsizes.rows.map(row=>row[3])).toEqual(['23','23.5','24 +13000円','24.5 お問い合わせ']);expect(r.colorsizes.rows.map(row=>row[5])).toEqual(['230','235','240','245']);
  expect(r.colorsizes.rows.every(row=>row[8]==='1')).toBe(true);expect(r.warnings.join()).toContain('2/4');expect(r.warnings.join()).toContain('구매 가능');
  expect(strFromU8(unzipSync(csvZip(r))['colorsizes.csv'])).toContain('24.5 お問い合わせ');expect(source).toEqual(before);
 });
 it('상품별 설정과 수동 예외를 일괄 저장·새로 읽기·편집 복원·ZIP에서 동일하게 유지',()=>{
  const storage=memory(),d=input();d.pricingOptions!.overrides['23.5']='charge';const before=structuredClone(d),w=workspace();
  saveBatch(storage,upsertBatch([],w,d));const entries=readBatch(storage).entries;expect(entries[0].draft).toEqual({...before,sizes:before.sizes.map(row=>({...row,discountEligible:false}))});
  restoreBatchEditor(storage,entries[0]);expect(readRegistrationPricing(storage,product)).toEqual(d.pricingOptions);expect(readRegistrationPricing(storage,{...product,model:'other'})).toEqual(listingPricingDefaults());
  const r=buildBatchCsv(entries,[]);expect(r.colorsizes).toEqual(buildDraftCsv(d,[]).colorsizes);expect(w.salePrices).toEqual(costs.prices);
  d.pricingOptions!.waiveSmallExtra=false;expect(entries[0].draft.pricingOptions!.waiveSmallExtra).toBe(true);
 });
 it('이전 배치는 출력이 바뀌지 않고 수정 화면에만 새 기본 옵션을 준비',()=>{
  const storage=memory(),d=input();delete d.pricingOptions;const entries=upsertBatch([],workspace(),d);saveBatch(storage,entries);expect(readBatch(storage).error).toBe('');
  const r=buildDraftCsv(d,[]);expect(r.items.rows[0][7]).toBe('45049');expect(r.colorsizes.rows[3][3]).toBe('24.5 +15001円');
  restoreBatchEditor(storage,entries[0]);expect(readRegistrationPricing(storage,product)).toEqual(listingPricingDefaults());expect(entries[0].draft.pricingOptions).toBeUndefined();
 });
 it('손상된 옵션은 배치 저장 시 거부하고 브라우저 설정은 정상 기본값으로 읽음',()=>{
  const storage=memory(),d=input();d.pricingOptions!.overrides['23']='unknown' as never;
  expect(()=>saveBatch(storage,upsertBatch([],workspace(),d))).toThrow('형식');storage.write(registrationPricingKey(product),d.pricingOptions);expect(readRegistrationPricing(storage,product)).toEqual(listingPricingDefaults());
 });
 it('사이즈명 수정과 삭제 시 개별 가격 처리 설정이 함께 이동',()=>{
  expect(remapPricingOptions(options({overrides:{'23.5 (US 4.5)':'charge','24':'waive','25':'inquiry'}}),{'24 +2000YEN':'24 (US 6)'},['23.5 (US 4.5)','24 (US 6)']).overrides).toEqual({'23.5 (US 4.5)':'charge','24 (US 6)':'waive'});
 });
});


describe('사이즈별 수동 추가요금',()=>{
 it('1,500·3,500엔을 반올림·면제·자동 문의 없이 입력값 그대로 반영',()=>{
  const opts=options({overrides:{'23':'manual','23.5':'manual'},manualExtras:{'23':1500,'23.5':3500}});
  const r=listingOffers(sizes([1,999999]),45000,opts);
  expect(r.offers.map(row=>[row.label,row.extraJpy,row.totalJpy,row.waived,row.inquiry])).toEqual([['23 +1500円',1500,46500,false,false],['23.5 +3500円',3500,48500,false,false]]);
  expect(r).toMatchObject({ready:true,actualExtraCount:2,numericExtraCount:2,halfOrMore:true,numericHalfOrMore:true});
 });
 it('수동0엔은 추가금 없이 기본가를 적용하고 분석가격 없이도 계산',()=>{
  const opts=options({overrides:{'23':'manual','23.5':'manual'},manualExtras:{'23':0,'23.5':1500}});
  const r=listingOffers([{size:'23',sale:null},{size:'23.5',sale:0}],45000,opts);
  expect(r.ready).toBe(true);expect(r.offers.map(row=>[row.label,row.totalJpy])).toEqual([['23',45000],['23.5 +1500円',46500]]);
 });
 it('자동으로 돌리면 보관된 수동금액을 적용하지 않으며 기존 자동면제 유지',()=>{
  const r=listingOffers(sizes([47000,58300]),45000,options({autoInquiry:false,manualExtras:{'23':90000,'23.5':0}}));
  expect(r.offers.map(row=>row.extraJpy)).toEqual([0,13000]);
 });
 it('빈값·음수·소수·NaN·무한대·문자·안전범위 초과를 금액으로 받아들이지 않음',()=>{
  for(const value of [undefined,null,-1,1.5,NaN,Infinity,'1500',Number.MAX_SAFE_INTEGER+1]){
   expect(validManualExtra(value)).toBe(false);
   const opts=options({overrides:{'23':'manual'},manualExtras:{'23':value as number}});
   const r=listingOffers(sizes([45000]),45000,opts);expect(r.ready).toBe(false);expect(r.offers[0].extraJpy).toBeNull();
  }
  expect(listingOffers(sizes([45000]),45000,options({overrides:{'23':'manual'}})).ready).toBe(false);
  expect(listingOffers(sizes([45000]),45000,options({overrides:{'23':'manual'},manualExtras:{'23':Number.MAX_SAFE_INTEGER}})).ready).toBe(false);
 });
 it('이전 설정은 유효하며 손상된 금액map과 규칙을 거부',()=>{
  expect(isListingPricingOptions(options())).toBe(true);expect(isListingPricingOptions(options({overrides:{'23':'manual'},manualExtras:{'23':0}}))).toBe(true);
  for(const manualExtras of [null,[],1500,{'23':-1},{'23':'1500'},{'23':NaN}])expect(isListingPricingOptions({...options(),manualExtras})).toBe(false);
 });
 it('원가가 있으면 수동 합계로 이익 계산, 원가가 없으면 이익 미확인 유지',()=>{
  const opts=options({overrides:{'23':'manual'},manualExtras:{'23':1500}});
  const r=registrationOffers(rows,{...costs,prices:{}},45000,opts).find(row=>row.size==='23')!;
  expect(r.saleJpy).toBeNull();expect(r.totalJpy).toBe(46500);expect(r.profit?.sale).toBe(46500);
  expect(registrationOffers([{...rows[0],amount:null}],{...costs,prices:{}},45000,opts)[0].profit).toBeNull();
 });
 it('수동 입력값을 CSV 사이즈명·정확한 배송ID와 공개/초안 결정에 반영',()=>{
  for(const amount of [0,1500,3500,11000,23000]){
   const d=input([0]);d.basePriceJpy=45000;d.settings.listingMode='auto';d.pricingOptions=options({overrides:{'23':'manual'},manualExtras:{'23':amount}});
   const r=buildDraftCsv(d,[]);expect(r.errors).toEqual([]);expect(r.colorsizes.rows[0][3]).toBe(amount?'23 +'+amount+'円':'23');
   expect(r.items.rows[0][7]).toBe('45000');expect(r.items.rows[0][2]).toBe(amount===23000?'下書き':'公開');
   const ids=r.items.rows[0][r.items.headers.indexOf('配送方法')];expect(ids).toBe(amount===1500?'1089875_1090381':amount===3500?'1089875_1090375':amount===11000?'1089875_1106734':'1089875');
   expect(resolveCsvListing(d).delivery.missingAmounts).toEqual(amount===23000?[23000]:[]);expect(()=>csvZip(r)).not.toThrow();
  }
 });
 it('잘못된 수동값은 CSV 오류로 표시하고 ZIP 생성 거부',()=>{
  for(const value of [undefined,-100,1.2,NaN,Infinity,Number.MAX_SAFE_INTEGER]){
   const d=input([45000]);d.pricingOptions=options({overrides:{'23':'manual'},manualExtras:value===undefined?undefined:{'23':value}});
   const r=buildDraftCsv(d,[]);expect(r.errors.join()).toContain('수동 추가요금');expect(()=>csvZip(r)).toThrow();
  }
 });
 it('수동금액과 모드를 사이즈명 변경시 함께 이동하고 삭제된 사이즈만 제거',()=>{
  const r=remapPricingOptions(options({overrides:{'23':'manual','24':'manual'},manualExtras:{'23':1500,'24':3500}}),{'23':'23 (US 5)'},['23 (US 5)']);
  expect(r.overrides).toEqual({'23 (US 5)':'manual'});expect(r.manualExtras).toEqual({'23 (US 5)':1500});
 });
 it('상품별 일괄 저장·편집 복원·CSV에서 수동 금액과 미분석 상태를 보존',()=>{
  const d=input([0,47000]);d.basePriceJpy=45000;d.pricingOptions=options({overrides:{'23':'manual'},manualExtras:{'23':1500}});
  const storage=memory();saveBatch(storage,upsertBatch([],workspace(),d));const restored=readBatch(storage);expect(restored.error).toBe('');
  restoreBatchEditor(storage,restored.entries[0]);expect(readRegistrationPricing(storage,product)).toEqual(d.pricingOptions);expect(readRegistrationPricing(storage,{...product,model:'other'})).toEqual(listingPricingDefaults());
  const result=buildBatchCsv(restored.entries,[]);expect(result.errors).toEqual([]);expect(result.colorsizes.rows[0][3]).toBe('23 +1500円');expect(restored.entries[0].draft.sizes[0].sale).toBe(0);
 });
});
