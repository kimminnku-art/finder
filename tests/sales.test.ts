import {describe,it,expect} from 'vitest';
import {jkShipping,krwToJpy,salesResult,saleForCost,saleDefaults,JK_RATES} from '../src/core/sales';
import {cost,defaults} from '../src/core/calculations';
import {classifyJapanCustoms,estimateJapanTaxes} from '../src/core/japan-customs';
import {emptyProduct} from '../src/core/types';
describe('JK조광 제공 요금',()=>{
 it('60개 0.5kg 구간과 대표 요금을 보존',()=>{expect(JK_RATES).toHaveLength(60);expect(jkShipping(.2)?.total).toBe(8950);expect(jkShipping(1)?.total).toBe(11350);expect(jkShipping(1.665)?.total).toBe(16950);expect(jkShipping(3)?.total).toBe(22200);expect(jkShipping(20.5)?.total).toBe(113550);expect(jkShipping(30)?.total).toBe(160650);});
 it('경계 위는 다음 구간, 범위 초과와 빈 값은 미확인',()=>{expect(jkShipping(3.00001)?.total).toBe(25100);expect(jkShipping(30.001)).toBeNull();for(const n of [0,-1,NaN,null,undefined])expect(jkShipping(n)).toBeNull();expect(jkShipping(3,1000)?.total).toBe(23200);});
});
describe('모든 사이즈 공통 마진율',()=>{
 const amounts=[197000,189000,189000,194000,null];
 const settings={...saleDefaults,mode:'margin' as const,marginPercent:20};
 const calculate=(shipping=16950,rate=850)=>amounts.map(amount=>saleForCost(cost(amount,defaults,false,false,0)?.total,shipping,rate,settings));
 it('사이즈마다 다른 원가와 공통 배송비로 각각 판매가를 계산',()=>{
  const result=calculate();expect(result.map(r=>r?.sale??null)).toEqual([36589,35244,35244,36085,null]);
  expect(result.slice(0,4).every(r=>r!.marginPercent>=20)).toBe(true);
 });
 it('배송비와 환율 변경이 모든 유효한 사이즈에 반영됨',()=>{
  const before=calculate();expect(calculate(22200).slice(0,4).every((r,i)=>r!.sale>before[i]!.sale)).toBe(true);
  expect(calculate(16950,900).slice(0,4).every((r,i)=>r!.sale<before[i]!.sale)).toBe(true);
  expect(saleForCost(100000,null,850,settings)).toBeNull();expect(saleForCost(100000,16950,null,settings)).toBeNull();
 });
 it('직접 입력한 사이즈별 판매가로 실제 마진을 계산',()=>{
  const first=saleForCost(100000,16950,850,{...saleDefaults,saleJpy:20000});
  const second=saleForCost(100000,16950,850,{...saleDefaults,saleJpy:25000});
  expect(first?.sale).toBe(20000);expect(second?.marginPercent).toBeGreaterThan(first!.marginPercent);
  expect(saleForCost(100000,16950,850,{...saleDefaults,saleJpy:null})).toBeNull();
 });
});
describe('원화·엔화 및 시트 판매가 계산',()=>{
 it('100엔당 환율과 누락을 구분',()=>{expect(krwToJpy(100000,850)).toBeCloseTo(11764.705882);expect(krwToJpy(0,850)).toBe(0);expect(krwToJpy(null,850)).toBeNull();expect(krwToJpy(100,0)).toBeNull();});
 it('사용자 시트 한글 7행의 정률 수수료를 유지하고 신규 정액 165엔을 차감',()=>{const cost=krwToJpy(701170,848.4985);const r=salesResult(cost,{...saleDefaults,saleJpy:93800});expect(r?.percentageFee).toBeCloseTo(7222.6);expect(r?.fixedFee).toBe(165);expect(r?.fee).toBeCloseTo(7387.6);expect(r?.profit).toBeCloseTo(3940.836706-165);expect(r?.marginPercent).toBeCloseTo((3940.836706-165)/93800*100);});
 it('목표 마진 20% 역산 후 실제 마진이 목표 이상이며 반올림 단위 내',()=>{const cost=krwToJpy(467850+22200,851.31)!;const s={...saleDefaults,mode:'margin' as const,marginPercent:20,roundTo:100 as const};const r=salesResult(cost,s)!;expect(r.sale%100).toBe(0);expect(r.marginPercent).toBeGreaterThanOrEqual(20);expect(salesResult(cost,{...s,mode:'price',saleJpy:r.sale-100})!.marginPercent).toBeLessThan(20);});
 it('별도 세금과 손실을 반영하며 잘못된 마진 역산은 차단',()=>{expect(salesResult(10000,{...saleDefaults,saleJpy:10000,taxJpy:500})?.profit).toBe(-1047);expect(salesResult(10000,{...saleDefaults,mode:'margin',marginPercent:92.3})).toBeNull();expect(salesResult(null,{...saleDefaults,saleJpy:10000})).toBeNull();expect(salesResult(10000,{...saleDefaults,saleJpy:0})).toBeNull();});
});

describe('일본 수입세를 포함한 판매가와 예상 이익',()=>{
 const profile=classifyJapanCustoms({...emptyProduct(),category:'의류',name:'Cotton denim jacket',originalName:'コットン100% デニムジャケット'});
 const settings={...saleDefaults,customsProfile:profile};
 it('판매가와 추가요금의 실제 합계로 두 세금을 다시 계산하고 정액 수수료 기준은 기본가',()=>{
  for(const sale of [16000,16666,16667,27000,210000]){
   const tax=estimateJapanTaxes(sale,profile);
   const result=saleForCost(80000,20000,1000,{...settings,saleJpy:sale},9999)!;
   expect(result.dutyJpy).toBe(tax.dutyJpy);
   expect(result.consumptionJpy).toBe(tax.consumptionJpy);
   expect(result.importTaxJpy).toBe(tax.totalJpy);
   const applied=Math.round(tax.totalJpy/3);
   expect(result.appliedImportTaxJpy).toBe(applied);
   expect(result.totalCost).toBe(10000+applied);
   expect(result.profit).toBeCloseTo(sale*(1-.077)-55-10000-applied,6);
  }
 });
 it('기존 합산 세액은 한 번만 차감하고 명시적 자동 전환·0% 수동 세율은 보존',()=>{
  const legacy=salesResult(7000,{...settings,saleJpy:40000,taxJpy:1300})!;
  expect(legacy).toMatchObject({totalCost:7433,importTaxJpy:1300,appliedImportTaxJpy:433,dutyJpy:null,consumptionJpy:null});
  const exemptDuty=salesResult(7000,{...settings,saleJpy:40000,customsMode:'auto',taxJpy:1300,customsRatePercent:0})!;
  expect(exemptDuty.dutyJpy).toBe(0);
  expect(exemptDuty.consumptionJpy).toBeGreaterThan(0);
  expect(exemptDuty.totalCost).toBe(7000+Math.round(exemptDuty.consumptionJpy!/3));
  expect(salesResult(7000,{...settings,saleJpy:40000,customsMode:'legacy',taxJpy:0})?.importTaxJpy).toBe(0);
 });
 it('면세·정액 수수료·일반세율 경계의 최저 목표가를 독립 완전탐색과 비교',()=>{
  for(const [base,minimum] of [[10091,2900],[10420,3500],[70420,19800],[213600,66800],[218640,72200]]){
   const step=base<20000?1:100;
   const margin=.2;
   let expected:number|null=null;
   for(let sale=step;sale<=430000;sale+=step){
    const payable=estimateJapanTaxes(sale,profile).totalJpy;
    const fee=sale<10000?55:sale<20000?110:sale<100000?165:220;
    const gain=sale*(1-.077)-base-Math.round(payable/3)-fee;
    if(gain+1e-7>=minimum&&gain+1e-7>=sale*margin){expected=sale;break;}
   }
   expect(expected).not.toBeNull();
   const result=salesResult(base,{...settings,mode:'margin',marginPercent:margin*100,roundTo:step},minimum)!;
   expect(result.sale).toBe(expected);
   expect(result.minimumMet).toBe(true);
   expect(result.marginPercent+1e-7).toBeGreaterThanOrEqual(20);
  }
 });
 it('일반세율로 세액이 떨어지는 첫 1엔에서 이익 기준을 충족하면 그 가격을 선택',()=>{
  const sale=333334;
  const tax=estimateJapanTaxes(sale,profile).totalJpy;
  expect(tax).toBeLessThan(estimateJapanTaxes(sale-1,profile).totalJpy);
  const costAtCrossing=sale*(1-.077)-220-Math.round(tax/3);
  const result=salesResult(costAtCrossing,{...settings,mode:'margin',marginPercent:0})!;
  expect(result.sale).toBe(sale);
 });
 it('역산할 수 없는 목표에서도 직접 입력한 판매가의 손실은 확인 가능',()=>{
  const extreme={...settings,customsRatePercent:100,feePercent:90,marginPercent:1};
  expect(salesResult(90000,{...extreme,mode:'margin'})).toBeNull();
  const direct=salesResult(90000,{...extreme,mode:'price',saleJpy:95000})!;
  expect(direct.profit).toBeLessThan(0);
  expect(direct.minimumSale).toBeNull();
 });
});
