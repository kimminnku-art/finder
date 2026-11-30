import {describe,it,expect} from 'vitest';
import {BUYMA_FIXED_FEE_NOTICE,buymaFixedFee,salesResult,saleForCost,saleDefaults} from '../src/core/sales';
import {registrationOffers} from '../src/core/registration';
import {listingPricingDefaults} from '../src/core/listing-pricing';
import {defaults} from '../src/core/calculations';
import type {Price} from '../src/core/types';

// Independent exhaustive oracle: test every permitted yen price rather than
// solving the implementation's tier equations or reusing its fee helper.
function brutePrice(cost:number,rate:number,margin:number,minimum:number,step:number,basis?:number){
 for(let sale=step;sale<=160000;sale+=step){
  const listing=basis??sale,fixed=listing<=9999?55:listing<=19999?110:listing<=99999?165:220;
  const profit=sale-cost-sale*rate-fixed;
  if(profit+1e-7>=minimum&&profit+1e-7>=sale*margin)return sale;
 }
 throw new Error('Oracle range exceeded');
}

describe('BUYMA 공지 기준 정액 수수료',()=>{
 it('네 가격 구간의 경계와 출처를 보존',()=>{
  expect(BUYMA_FIXED_FEE_NOTICE).toBe('https://buyersinfo.buyma.com/?p=95495');
  for(const [price,fee] of [[1,55],[9999,55],[10000,110],[19999,110],[20000,165],[99999,165],[100000,220],[200000,220]])expect(buymaFixedFee(price)).toBe(fee);
  for(const invalid of [0,-1,NaN,Infinity,null,undefined])expect(buymaFixedFee(invalid)).toBeNull();
 });
 it('기존 설정에도 자동 적용하고 정률·정액·총비용을 한 번씩만 합산',()=>{
  const r=salesResult(7000,{...saleDefaults,saleJpy:10000,taxJpy:300})!;
  expect(r.percentageFee).toBe(770);expect(r.fixedFee).toBe(110);expect(r.fee).toBe(880);
  expect(r.totalCost).toBe(7100);expect(r.totalExpenses).toBe(7980);expect(r.net).toBe(9120);expect(r.profit).toBe(2020);
  expect(r.marginPercent).toBeCloseTo(20.2);
 });
 it('수동 판매가를 올리지 않고 부족한 이익을 표시',()=>{
  const r=salesResult(9999,{...saleDefaults,saleJpy:10000},1500)!;
  expect(r.sale).toBe(10000);expect(r.profit).toBe(-879);expect(r.minimumMet).toBe(false);
 });
 it('명시한 기본가로 정액 구간을 정하고 정률은 전체 결제 예상액에 유지',()=>{
  const settings={...saleDefaults,saleJpy:30000};
  const r=salesResult(7000,settings,0,9999)!;
  expect(r.fixedFee).toBe(55);expect(r.percentageFee).toBe(2310);expect(r.fee).toBe(2365);
  expect(salesResult(7000,settings,0,10000)?.fixedFee).toBe(110);
  expect(salesResult(7000,settings)?.fixedFee).toBe(165);
  expect(salesResult(7000,settings,0,0)).toBeNull();
  const krw=saleForCost(60000,10000,1000,settings,9999)!;
  expect(krw.fixedFeeKrw).toBe(550);expect(krw.totalExpensesKrw).toBe(93650);expect(krw.profitKrw).toBe(206350);
 });
});

describe('정액 수수료 경계의 목표가 역산',()=>{
 it('마진·최소이익 독립 해의 최댓값이 실패하는 경우 두 조건을 재평가',()=>{
  const settings={...saleDefaults,mode:'margin' as const,marginPercent:20};
  const r=salesResult(7163.5,settings,2011)!;
  expect(salesResult(7163.5,settings)?.sale).toBe(9985);
  expect(r.minimumSale).toBe(10060);expect(r.sale).toBe(10061);
  expect(r.marginPercent).toBeGreaterThanOrEqual(20);expect(r.profit).toBeGreaterThanOrEqual(2011);expect(r.minimumApplied).toBe(true);
  expect(salesResult(7163.5,{...settings,mode:'price',saleJpy:10060})!.marginPercent).toBeLessThan(20);
 });
 it('100엔 올림으로 새 구간에 진입하면 새 수수료로 다시 역산',()=>{
  const r=salesResult(7174.5,{...saleDefaults,mode:'margin',marginPercent:20,roundTo:100})!;
  expect(r.sale).toBe(10100);expect(r.fixedFee).toBe(110);expect(r.marginPercent).toBeGreaterThanOrEqual(20);
  expect(salesResult(7174.5,{...saleDefaults,saleJpy:10000})!.marginPercent).toBeLessThan(20);
 });
 it('세 경계·세 올림단위·두 이익 하한을 완전탐색 최저가와 비교',()=>{
  for(const boundary of [10000,20000,100000])for(const step of [1,10,100] as const)for(const shift of [-80,0,80])for(const minimum of [0,boundary*.2011]){
   const cost=boundary*.723-(boundary===10000?55:boundary===20000?110:165)+shift;
   const r=salesResult(cost,{...saleDefaults,mode:'margin',marginPercent:20,roundTo:step},minimum)!;
   expect(r.sale).toBe(brutePrice(cost,.077,.2,minimum,step));
   expect(r.breakEvenSale).toBe(brutePrice(cost,.077,0,0,step));
   expect(r.minimumSale).toBe(brutePrice(cost,.077,0,minimum,step));
   expect(r.profit+1e-7).toBeGreaterThanOrEqual(minimum);expect(r.marginPercent+1e-7).toBeGreaterThanOrEqual(20);
  }
 });
 it('기본가 기준으로 고정한 수수료도 목표 마진·최소이익에 함께 포함',()=>{
  const r=salesResult(50000,{...saleDefaults,mode:'margin',marginPercent:20,roundTo:100},20000,9999)!;
  expect(r.fixedFee).toBe(55);expect(r.sale).toBe(brutePrice(50000,.077,.2,20000,100,9999));
 });
});

describe('등록 준비 기본가와 추가요금',()=>{
 const row=(size:string):Price=>({size,amount:10000,source:'manual',kind:'instant-buy',sourceUrl:'',observedAt:null,note:''});
 const costs={costs:defaults,premium:false,fast:false,extra:0,shippingKrw:0,rate:1000,settings:{...saleDefaults,mode:'price' as const},prices:{S:10000,M:30000}};
 const options={...listingPricingDefaults(),waiveSmallExtra:false,autoInquiry:false};
 it('100엔 반올림된 실제 CSV 기본가로 모든 사이즈의 정액 구간 결정',()=>{
  const rows=registrationOffers([row('S'),row('M')],costs,9990,options);
  expect(rows.map(r=>r.totalJpy)).toEqual([10000,30000]);
  expect(rows.map(r=>r.profit!.fixedFee)).toEqual([110,110]);
  expect(rows.map(r=>r.profit!.percentageFee)).toEqual([770,2310]);
  expect(rows[1].sale!.fixedFee).toBe(165);
 });
 it('기본가 2만엔·10만엔 반올림 경계와 제외 사이즈에서도 같은 기준 유지',()=>{
  for(const [base,fixed] of [[19950,165],[99950,220]]){
   const rows=registrationOffers([row('S'),row('M')],{...costs,prices:{S:150000,M:140000}},base,options,['M']);
   expect(rows.map(r=>r.profit!.fixedFee)).toEqual([fixed,fixed]);
  }
 });
});
