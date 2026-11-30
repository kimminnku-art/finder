import {describe,it,expect} from 'vitest';
import {saleForCost,saleDefaults} from '../src/core/sales';
describe('최소 원화 이익 15,000원',()=>{
 const settings={...saleDefaults,mode:'margin' as const,marginPercent:4};
 it('낮은 마진율보다 이익 기준가가 높으면 모든 원가에 하한 적용',()=>{
  for(const domestic of [30000,100000,210000]){const r=saleForCost(domestic,16950,847.51,settings)!;expect(r.profitKrw).toBeGreaterThanOrEqual(15000);expect(r.marginPercent).toBeGreaterThanOrEqual(4);expect(r.minimumApplied).toBe(true);expect(r.minimumMet).toBe(true);const below=saleForCost(domestic,16950,847.51,{...settings,mode:'price',saleJpy:r.sale-1})!;expect(below.profitKrw).toBeLessThan(15000);}
 });
 it('높은 마진 목표는 이익 하한 때문에 낮아지지 않음',()=>{const r=saleForCost(100000,16950,850,{...settings,marginPercent:25})!;expect(r.minimumApplied).toBe(false);expect(r.marginPercent).toBeGreaterThanOrEqual(25);expect(r.profitKrw).toBeGreaterThan(15000);});
 it('직접 입력 판매가는 그대로 두고 미달 표시와 기준가 제공',()=>{const r=saleForCost(100000,16950,850,{...settings,mode:'price',saleJpy:15000})!;expect(r.sale).toBe(15000);expect(r.minimumMet).toBe(false);expect(r.minimumSale).toBeGreaterThan(r.sale);expect(r.breakEvenSale).not.toBeNull();expect(r.minimumSale).toBeGreaterThan(r.breakEvenSale!);});
 it('환율·배송비·관세·수수료와 100엔 올림을 반영',()=>{for(const rate of [810,900]){const r=saleForCost(200000,22200,rate,{...settings,feePercent:10,taxJpy:1000,roundTo:100})!;expect(r.sale%100).toBe(0);expect(r.profitKrw).toBeGreaterThanOrEqual(15000);expect(r.fixedFee).toBe(165);expect(r.profitKrw).toBeCloseTo((r.sale*.9-333-165)*rate/100-222200,5);}});
 it('0원 설정은 하한 해제하고 환율 누락·잘못된 하한은 계산하지 않음',()=>{expect(saleForCost(100000,0,850,{...settings,minProfitKrw:0})!.minimumApplied).toBe(false);expect(saleForCost(100000,0,undefined,settings)).toBeNull();expect(saleForCost(100000,0,850,{...settings,minProfitKrw:-1})).toBeNull();});
});
