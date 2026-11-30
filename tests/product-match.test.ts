import {describe,it,expect} from 'vitest';
import {compareProducts,verifiedCandidateSpecifications} from '../src/core/product-match';
import {emptyProduct} from '../src/core/types';
const base={...emptyProduct(),brand:'Thug Club',name:'Thug Club Armor Hoodie Black',model:'TC24SS-001',color:'Black'};
describe('동일 상품 비교 강화',()=>{
 it('품번·브랜드·명시 색상 모두 같을 때 확정',()=>{expect(compareProducts(base,{...base,model:'tc24ss-001',color:'블랙'}).status).toBe('정확히 일치');});
 it('같은 품번이라도 색상·색상 코드·대상이 다르면 확정하지 않음',()=>{for(const change of [{color:'White'},{name:'Thug Club Armor Hoodie Women'},{colorCode:'102'}]){const left={...base,name:'Thug Club Armor Hoodie Men',colorCode:'101'};expect(compareProducts(left,{...base,...change}).status).toBe('일치하지 않음');}});
 it('같은 브랜드·색상인 아머와 드래곤 후디를 구분',()=>{expect(compareProducts({...base,model:''},{...base,name:'Thug Club Dragon Hoodie Black',model:''}).status).toBe('일치하지 않음');});
 it('협업 브랜드 누락과 574 같은 공통 모델명만으로 확정하지 않음',()=>{const nb={...base,brand:'New Balance',name:'New Balance x Stone Island 574 GHOST',model:'574',color:'Dark Grey'};expect(compareProducts(nb,{...nb,name:'New Balance 574 GHOST'}).status).not.toBe('정확히 일치');expect(compareProducts(nb,nb).status).toBe('일치 가능성 높음');});
 it('상품명에서 추론한 색상은 명시 색상과 구분',()=>{const result=compareProducts(base,{...base,color:''});expect(result.status).toBe('일치 가능성 높음');expect(result.checks.find(c=>c.label==='색상')?.note).toContain('상품명');});
 it('같은 품번의 이름 번역 차이는 자동 불일치 처리하지 않음',()=>{expect(compareProducts(base,{...base,name:'Thug Club Shield Hoodie'}).status).toBe('일치 가능성 높음');});
 it('후보의 사양은 확정된 동일 상품일 때만 설명에 공급',()=>{const specs=[{key:'material',label:'소재',value:'cotton 100%',source:'kream',sourceUrl:'https://kream.co.kr/products/1',checkedAt:'',verifiedStatus:'source-confirmed' as const}],candidate={...base,research:{specifications:specs,images:[],reviews:[],description:'',sourceUrl:'',checkedAt:'',status:''}};expect(verifiedCandidateSpecifications(base,candidate)).toEqual(specs);expect(verifiedCandidateSpecifications(base,{...candidate,color:'White'})).toEqual([]);expect(verifiedCandidateSpecifications({...base,model:''},candidate)).toEqual([]);});
});
