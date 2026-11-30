import {describe,it,expect} from 'vitest';
import {aiWritingMaterial} from '../src/components/AiListingWriting';
import {emptyProduct} from '../src/core/types';
import type {ListingFact} from '../src/core/listing';
const product={...emptyProduct(),brand:'New Balance',name:'New Balance x Stone Island 574',model:'574',color:'Dark Grey',url:'https://www.buyma.com/item/122837656/'};
const fact=(key:string,value:string):ListingFact=>({key,label:'仕様',value,source:'original',sourceUrl:product.url,evidence:value,selected:true});
const input={product,model:'574',original:'스웨이드 어퍼',sources:[],facts:[],length:'extended' as const,titleLimit:40};
describe('GPT 작성 요청의 상품 자료',()=>{
 it('콜라보 브랜드 전체와 원본 본문을 보내고 공식 근거가 없으면 빈 배열을 유지한다',()=>{const value=aiWritingMaterial(input);expect(value.product.brands).toEqual(['New Balance','Stone Island']);expect(value.original).toBe('스웨이드 어퍼');expect(value.sources).toEqual([]);expect(value.length).toBe('extended');});
 it('선택 해제·충돌·판매자 문구는 확인된 사양에서 제외한다',()=>{const facts=[fact('material','コットン100%'),fact('material','ナイロン100%'),{...fact('foam','EVA'),selected:false},fact('features','送料無料')];const value=aiWritingMaterial({...input,facts});expect(value.facts).toEqual([]);expect(value.excludedFacts).toHaveLength(4);});
 it('긴 원문을 조용히 자르지 않고 서버 검증으로 보내며 제목은 60자 이내로 요청한다',()=>{const original='実物の資料'.repeat(6000),source={title:'Official',description:original,sourceUrl:'https://official.test/item'};const value=aiWritingMaterial({...input,original,sources:[source],titleLimit:100});expect(value.original).toBe(original);expect(value.sources[0].description).toBe(original);expect(value.titleLimit).toBe(60);});
});
