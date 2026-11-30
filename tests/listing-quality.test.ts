import {describe,it,expect} from 'vitest';
import {descriptionDraft,reviewedFacts,factsFromSources,type ListingFact} from '../src/core/listing';
import {emptyProduct} from '../src/core/types';
import {listingWritingPrompt} from '../src/core/listing-handoff';
const p={...emptyProduct(),brand:'Thug Club',name:'Armor Hoodie',color:'Black'};
const fact=(key:string,value:string):ListingFact=>({key,label:'仕様',value,source:'original',sourceUrl:'https://www.buyma.com/item/1/',evidence:value,selected:true});
describe('설명 작성 전 자동 검토',()=>{
 it('숨겨진 사양에 섞인 판매자 안내·한국어·근거 없는 주장 제외',()=>{const facts=[fact('features','送料無料、在庫あり'),fact('care','직접 손세탁할 것'),{...fact('fill','ダウン100%'),evidence:''},fact('material','cotton 100%')];const body=descriptionDraft(p,'Armor Hoodie',facts);expect(body).not.toMatch(/送料無料|在庫あり|손세탁|ダウン/);expect(body).toContain('コットン 100%');});
 it('동일 내용은 중복 가능하지만 서로 다른 소재는 자동 제외',()=>{expect(reviewedFacts([fact('material','cotton 100%'),fact('material','コットン 100%')])).toHaveLength(2);expect(reviewedFacts([fact('material','cotton 100%'),fact('material','ナイロン100%')])).toHaveLength(0);});
 it('선택하지 않은 공식 자료의 사양을 설명에 넣지 않음',()=>{const specs=[{key:'material',label:'소재',value:'ナイロン100%',source:'official',sourceUrl:'https://official.test/other',checkedAt:'',verifiedStatus:'source-confirmed' as const}];expect(factsFromSources(p,'',[],specs).some(f=>f.source==='official')).toBe(false);expect(factsFromSources(p,'',[{description:'Some description',sourceUrl:specs[0].sourceUrl}],specs).some(f=>f.source==='official')).toBe(true);});
 it('ChatGPT 전달 자료에서도 충돌·판매 안내를 확인된 사양으로 전달하지 않음',()=>{const prompt=listingWritingPrompt(p,'Armor','',[],[fact('material','コットン100%'),fact('material','ナイロン100%'),fact('features','送料無料')],'detailed','');const data=JSON.parse(prompt.split('【商品資料JSON】\n')[1]);expect(data.confirmedFacts).toEqual([]);expect(data.excludedFacts).toHaveLength(3);});
});
