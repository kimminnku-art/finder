import {describe,it,expect} from 'vitest';
import {starterPackingPresets,validPackingPreset,appliedPackingPreset} from '../src/core/packing-presets';
import {weight} from '../src/core/calculations';
describe('저장 포장 재사용',()=>{
 it('기본 프리셋은 검증 가능한 포장값이며 신발 상자를 합산',()=>{expect(starterPackingPresets.every(validPackingPreset)).toBe(true);const shoe=starterPackingPresets.find(p=>p.id==='default-신발')!;expect(shoe.packing.package).toBe(350);expect(weight(shoe.packing)!.actual).toBe(1.665);});
 it('다른 상품의 실측 표시를 넘기지 않으며 저장 원본을 보존',()=>{const preset={...starterPackingPresets[0],packing:{...starterPackingPresets[0].packing,basis:'실측값' as const,referenceSize:'XL'}};const applied=appliedPackingPreset(preset);expect(applied.basis).toBe('추정값');expect(applied.referenceSize).toBe('');expect(weight(applied)).toEqual(weight(preset.packing));expect(preset.packing.basis).toBe('실측값');});
 it('손상되거나 계산할 수 없는 저장값을 거부',()=>{for(const value of [null,{}, {...starterPackingPresets[0],packing:{...starterPackingPresets[0].packing,divisor:0}},{...starterPackingPresets[0],packing:{...starterPackingPresets[0].packing,product:-1}}])expect(validPackingPreset(value)).toBe(false);});
});
