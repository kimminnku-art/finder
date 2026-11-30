import {describe,it,expect} from 'vitest';
import {comparePricePlans} from '../src/core/price-comparison';
import {listingOffers,listingPricingDefaults,type ListingPricingOptions} from '../src/core/listing-pricing';
import {defaults} from '../src/core/calculations';
import {saleDefaults} from '../src/core/sales';
import {registrationOffers,type RegistrationCosts} from '../src/core/registration';
import type {Price} from '../src/core/types';

const row=(size:string,amount:number|null=100000):Price=>({size,amount,kind:'instant-buy',source:'manual',sourceUrl:'',observedAt:null,note:''});
const costs=(prices:Record<string,number|null>):RegistrationCosts=>({costs:defaults,premium:false,fast:false,extra:0,shippingKrw:10000,rate:900,settings:{...saleDefaults,mode:'price'},prices});
const options=listingPricingDefaults();
const compute=(values:number[],override:Partial<ListingPricingOptions>={})=>{
 const rows=values.map((_,i)=>row(String(i+1))),p=costs(Object.fromEntries(values.map((n,i)=>[String(i+1),n])));
 return comparePricePlans(rows,p,46000,{...options,...override});
};

describe('등록 준비 가격 운영안 비교',()=>{
 it('현재·평균·절반 미만 안을 비교하고 문의도 추가금 대상에 포함한다',()=>{
  const result=compute([40000,42000,44000,60000,62000,90000]);
  const [current,average,balanced]=result.plans;
  expect(result.total).toBe(6);expect(average.basePriceJpy).toBe(46000);
  expect(current.extraCount).toBe(3);expect(current.halfOrMore).toBe(true);expect(current.inquiryCount).toBe(1);
  expect(balanced.basePriceJpy).toBe(57600);expect(balanced.extraCount).toBe(2);expect(balanced.halfOrMore).toBe(false);expect(balanced.ready).toBe(true);
 });
 it('1엔/100엔 기본가와 1000엔 추가금·2000엔 면제 경계의 최소값',()=>{
  expect(compute([40000,60000,90000],{roundTo:1}).plans[2].basePriceJpy).toBe(57501);
  expect(compute([40000,60000,90000],{roundTo:1,waiveSmallExtra:false}).plans[2].basePriceJpy).toBe(59501);
  expect(compute([40000,60000,90000],{roundTo:100,waiveSmallExtra:false}).plans[2].basePriceJpy).toBe(59600);
 });
 it('품절·선택제외는 분모와 평균에서 제외하고 유효하지 않은 가격은 계산을 막는다',()=>{
  const rows=[row('S'),row('M'),{...row('L'),availability:'out-of-stock' as const},row('XL')],p=costs({S:40000,M:60000,L:1,XL:90000});
  const result=comparePricePlans(rows,p,40000,options,['XL']);
  expect(result.total).toBe(2);expect(result.plans[1].basePriceJpy).toBe(45000);expect(result.plans[2].extraCount).toBe(0);
  const missing=comparePricePlans(rows,{...p,prices:{...p.prices,M:null}},40000,options,['XL']);
  expect(missing.plans[2]).toMatchObject({ready:false,basePriceJpy:null,missingPriceCount:1});
  expect(missing.plans[2].reason).toContain('분석 판매가');
 });
 it('절반인 고정 수동 추가금은 불가, 절반 미만이면 유지하며 계산한다',()=>{
  const blocked=compute([40000,50000,60000,70000],{overrides:{'1':'manual','2':'manual'},manualExtras:{'1':1000,'2':1000}}).plans[2];
  expect(blocked.ready).toBe(false);expect(blocked.reason).toContain('수동 추가요금');
  const allowed=compute([40000,50000,60000,70000],{overrides:{'1':'manual'},manualExtras:{'1':1234}}).plans[2];
  expect(allowed.ready).toBe(true);expect(allowed.extraCount).toBe(1);expect(allowed.rows[0].extraJpy).toBe(1234);
 });
 it('면제·문의 선택을 바꾸지 않고 최저 분석가보다 낮은 기본가는 추천하지 않는다',()=>{
  const result=compute([40000,60000,90000],{overrides:{'1':'waive','2':'waive','3':'waive'}});
  expect(result.plans[2].basePriceJpy).toBe(40000);expect(result.plans[2].extraCount).toBe(0);
  expect(compute([40049,60000,90000],{overrides:{'1':'waive','2':'waive','3':'waive'}}).plans[2].basePriceJpy).toBe(40100);
  const inquiry=compute([40000,60000,90000],{overrides:{'3':'inquiry'}}).plans[0];expect(inquiry.extraCount).toBe(2);expect(inquiry.inquiryCount).toBeGreaterThan(0);
 });
 it('가격 없는 수동추가금은 허용하되 분석 하한이 전혀 없으면 추천하지 않는다',()=>{
  const rows=[row('S'),row('M')],p=costs({S:40000,M:null}),rules={...options,overrides:{M:'manual' as const},manualExtras:{M:0}};
  expect(comparePricePlans(rows,p,40000,rules).plans[2].ready).toBe(true);
  const unknown=comparePricePlans(rows,costs({S:null,M:null}),40000,{...rules,overrides:{S:'manual',M:'manual'},manualExtras:{S:0,M:0}});
  expect(unknown.plans[0].ready).toBe(true);expect(unknown.plans[2].ready).toBe(false);expect(unknown.plans[2].reason).toContain('분석 최저가');
 });
 it('기존 등록준비 예상이익과 일치하며 최소이익 미달과 원가 미확인은 구분한다',()=>{
  const rows=[row('S',400000),row('M',null)],p=costs({S:40000,M:60000}),result=comparePricePlans(rows,p,40000,options).plans[0];
  expect(result.belowMinimumCount).toBe(1);expect(result.unknownProfitCount).toBe(1);
  expect(result.rows[0].profit).toEqual(registrationOffers(rows,p,40000,options)[0].profit);
  expect(result.minimumProfitKrw).toBe(result.rows[0].profit!.profitKrw);
  expect(result.delivery.requiredCount).toBe(2);
 });
 it('빈 목록과 안전 정수 상한을 처리하고 입력값을 변경하지 않는다',()=>{
  expect(comparePricePlans([],costs({}),null,options).plans.every(p=>!p.ready)).toBe(true);
  const rows=[row('S')],p=costs({S:Number.MAX_SAFE_INTEGER}),before=JSON.stringify({rows,p,options});
  const result=comparePricePlans(rows,p,null,options);expect(result.plans[2].ready).toBe(false);
  expect(JSON.stringify({rows,p,options})).toBe(before);
 });
 it('각 추천값은 현재 규칙으로 조건을 만족하고 바로 아래 단위는 조건을 만족하지 않는다',()=>{
  for(const roundTo of [1,100] as const)for(const waiveSmallExtra of [true,false])for(const values of [[30001,51113],[30001,51113,79999],[30001,51113,79999,92001]]){
   const rules={...options,roundTo,waiveSmallExtra},plan=compute(values,rules).plans[2],base=plan.basePriceJpy!;
   const input=values.map((sale,i)=>({size:String(i+1),sale}));expect(plan.ready).toBe(true);expect(listingOffers(input,base,rules).halfOrMore).toBe(false);
   expect(listingOffers(input,base-roundTo,rules).halfOrMore).toBe(true);
  }
 });
});
