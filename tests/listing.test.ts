import {describe,it,expect,vi} from 'vitest';
import {detectBrands,manualBrands,brandNames} from '../src/core/brands';
import {parseBuyma} from '../server/adapters/parsers';
import {emptyProduct} from '../src/core/types';
import {searchQueries} from '../src/core/search';
import {modelLabel,titleOptions,keywordSuggestions,parseTraffic,relevantTraffic,extractListingFacts,descriptionDraft} from '../src/core/listing';
const product={...emptyProduct(),brand:'New Balance',name:'【NEW BALANCE x STONE ISLAND】574 GHOST Dark Grey',originalName:'',model:'574',color:'Dark Grey',category:'신발' as const,url:'https://www.buyma.com/item/122837656/'};
describe('참여 브랜드',()=>{
 it('BUYMA 단일 brand와 콜라보 제목을 합치고 추천 브랜드는 제외',()=>{const p=parseBuyma('<meta property="og:title" content="【NEW BALANCE x STONE ISLAND】574 GHOST Dark Grey"><script type="application/ld+json">{"@type":"Product","brand":{"name":"New Balance"}}</script><aside>Nike x sacai おすすめ</aside>',product.url);expect(brandNames(p)).toEqual(['New Balance','Stone Island']);expect(p.brand).toBe('New Balance × Stone Island');expect(searchQueries(p)[0]).toContain('Stone Island');});
 it('짧은 모델번호의 콜라보는 제품명·색상을 우선 검색',()=>expect(searchQueries(product)[0]).toBe('New Balance Stone Island 574 GHOST Dark Grey'));
 it('3자 협업과 별칭 중복',()=>expect(detectBrands([{name:'NIKE'},'나이키'],'Nike × sacai × Fragment コラボ').map(b=>b.name)).toEqual(['Nike','sacai','Fragment Design']));
 it('알 수 없는 브랜드도 제목 괄호 내 협업명과 수동 입력 지원',()=>{expect(detectBrands('Acme','【Acme x Studio Beta】Sneaker').map(b=>b.name)).toEqual(['Acme','Studio Beta']);expect(manualBrands('New Balance, 뉴발란스 × Stone Island').map(b=>b.name)).toEqual(['New Balance','Stone Island']);});
 it('MM6를 Maison Margiela와 이중 계산하지 않음',()=>expect(detectBrands('Salomon','MM6 Maison Margiela × Salomon XT-4').map(b=>b.name)).toEqual(['Salomon','MM6 Maison Margiela']));
 it('H&M 내부 앰퍼샌드를 분리하지 않음',()=>expect(manualBrands('H&M × Nike').map(b=>b.name)).toEqual(['H&M','Nike']));
 it('일반 상품 제목에 언급된 다른 브랜드를 자동 추가하지 않음',()=>expect(detectBrands('Nike','Nike sneaker compatible adidas').map(b=>b.name)).toEqual(['Nike']));
});
describe('무료 일본어 제목과 검색량',()=>{
 it('모든 브랜드와 간결한 모델명을 유지하며 검색량은 추정하지 않음',()=>{expect(modelLabel(product)).toBe('574 GHOST');expect(keywordSuggestions(product)[0]).toContain('ストーンアイランド');const titles=titleOptions(product,'574 GHOST',10);expect(titles.every(t=>t.monthly===null&&!t.withinLimit)).toBe(true);expect(titles[0].text).toContain('ニューバランス×ストーンアイランド');});
 it('CSV 따옴표와 TSV의 실제 정수만 읽음',()=>{const rows=parseTraffic('keyword,avg_monthly_searches\n"New Balance Stone Island 574","1,200"',{country:'JP',period:'2026-01',source:'Planner'});expect(rows[0].monthly).toBe(1200);expect(parseTraffic('キーワード\t月間平均検索ボリューム\n574\t0',{country:'JP',period:'2026-01',source:'Planner'})[0].monthly).toBe(0);});
 it('국가·기간 혼합, 범위, 중복 키워드는 거부',()=>{const context={country:'JP',period:'2026-01',source:'Planner'};for(const csv of ['keyword,monthly,country\na,12,US','keyword,monthly,period\na,12,2025-01','keyword,monthly\na,100-1000','keyword,monthly\na,12\nA,13'])expect(()=>parseTraffic(csv,context)).toThrow();expect(()=>parseTraffic('keyword,monthly\na,1',{...context,source:''})).toThrow();});
 it('모든 협업 브랜드와 모델이 일치하는 가져온 자료에서만 최대값 선택',()=>{const rows=parseTraffic('keyword,monthly\nNew Balance 574,90000\nNew Balance Stone Island 574,1200\nニューバランス ストーンアイランド 574,1800\nNike 574,900000',{country:'JP',period:'2026-01',source:'Planner'});expect(relevantTraffic(rows,{...product,model:'U574BST1'},'574 GHOST')).toHaveLength(2);expect(titleOptions(product,'574 GHOST',40,rows)[0].monthly).toBe(1800);});
});
describe('근거 기반 설명',()=>{
 it('원본과 공식의 사실을 조합하며 판매자 보증·배송 문구는 복제하지 않음',()=>{const facts=extractListingFacts(product,'ENCAP 送料無料 本物保証','Suede upper. EVA foam.','https://www.newbalance.com/item/');expect(facts.some(f=>f.source==='official'&&f.key==='upper')).toBe(true);expect(facts.some(f=>f.source==='original'&&f.key==='cushion')).toBe(true);const body=descriptionDraft(product,'574 GHOST',facts);expect(body).toContain('ニューバランスとストーンアイランド');expect(body).toContain('スエード');expect(body).not.toMatch(/送料無料|本物保証/);});
 it('충돌 값이 다시 선택되어도 자동 제외하고 나머지 설명 작성',()=>{const facts=extractListingFacts(product,'カラー: Black\nENCAP','カラー: White','https://www.newbalance.com/');expect(facts.filter(f=>f.key==='color').every(f=>!f.selected)).toBe(true);const body=descriptionDraft(product,'574',facts.map(f=>({...f,selected:true})));expect(body).not.toMatch(/ブラック|ホワイト|ダークグレー/);expect(body).toContain('ENCAP');});
 it('부정한 소재 주장을 사실로 바꾸지 않음',()=>{const facts=extractListingFacts(product,'','Not a suede upper.','https://www.newbalance.com/');expect(facts.some(f=>f.key==='upper')).toBe(false);});
});
