import {describe,expect,it,vi} from 'vitest';
import {load} from 'cheerio/slim';
import {KREAM_CARDS,kreamPage,loadKreamDetailForSelection,resolveKreamDetail,readKreamCard,readKreamDetail} from '../extensions/buyma-importer/src/kream-cards';

const search='https://kream.co.kr/search?keyword=nike',detail='https://kream.co.kr/products/36?base_product_id=123';
const photo='https://kream-phinf.pstatic.net/a.jpg';
function documentFor(html:string){
 const $=load(html);
 function element(n:any):any {
  const node=$(n);
  return {querySelector:(s:string)=>{const child=node.find(s).first()[0];return child?element(child):null;},querySelectorAll:(s:string)=>node.find(s).toArray().map(element),
   getAttribute:(key:string)=>node.attr(key)??null,textContent:node.text(),alt:node.attr('alt'),src:node.attr('src'),
   children:node.children().toArray(),closest:(s:string)=>node.closest(s)[0]};
 }
 return element($.root()[0]) as Document;
}
describe('KREAM 상품 선택',()=>{
 it('랭킹 카드에서 순위·거래량·할인율을 제외하고 상품 이름과 원화 가격을 가져온다',()=>{
  const sourceUrl='https://kream.co.kr/?tab=home_ranking_v2';
  const doc=documentFor('<a class="home-ranking-product-item home-ranking-list__item--product" href="/products/12831"><p>거래 82.1만</p><img alt="" src="'+photo+'"><p class="text-rank">3</p><p class="text-product-name">Nike Air Force 1</p><span>36%</span><p class="text-price">94,000원</p></a>');
  expect(kreamPage(sourceUrl)).toBe('list');
  const card=doc.querySelector(KREAM_CARDS);
  expect(card).toBeTruthy();
  expect(readKreamCard(card!,sourceUrl)).toMatchObject({id:'kream:12831',name:'Nike Air Force 1',priceKrw:94000,image:photo,sourceUrl});
 });
 it('검색 상품 카드 단위로 이름·브랜드·원화 참고가를 읽고 할인율과 다른 상품을 제외',()=>{
  const doc=documentFor('<div class="layout-grid-equal"><a class="product_card" href="/products/36?x=1"><div class="thumbnail"><img src="'+photo+'" alt="Nike shoe"></div><div class="layout_list_vertical"><div class="text_body"><p class="text-element semibold">Nike</p><p class="text-element">나이키 에어포스</p></div></div><div class="price-info-container"><p>36%</p><del><span>111,000원</span></del><p>94,000원</p></div></a><a class="product_card" href="/products/12831"><img alt="Next shoe"></a><a class="product_card" href="https://example.org/products/36"><img alt="외부"></a></div>');
  const [first,second,bad]=Array.from(doc.querySelectorAll(KREAM_CARDS)).map(el=>readKreamCard(el,search));
  expect(first).toMatchObject({source:'kream',id:'kream:36',url:'https://kream.co.kr/products/36',name:'나이키 에어포스',priceKrw:94000,priceJpy:null,image:photo,brand:'Nike'});
  expect(second).toMatchObject({id:'kream:12831',name:'Next shoe',priceKrw:null});
  expect(bad).toBeNull();
 });
 it('상세 갤러리의 상품 하나만 가져오며 관련 상품 사진·가격을 섞지 않음',()=>{
  const doc=documentFor('<link rel="canonical" href="https://kream.co.kr/products/36"><a class="product_card" href="/products/99"><img alt="관련 상품 - 1"><span class="price">70,000원</span></a><div><img alt="나이키 상품(Nike shoe) - 1" src="'+photo+'"></div>');
  expect(readKreamDetail(doc,detail)).toMatchObject({id:'kream:36',name:'나이키 상품(Nike shoe)',priceKrw:null,image:photo});
  expect(readKreamDetail(doc,'https://kream.co.kr/products/99')).toBeNull();
 });
 it('유사상품 이동 후 눌렀던 상품의 문서만 읽고 이전 상품 문서 또는 다른 주소의 응답은 거부',async()=>{
  const target='https://kream.co.kr/products/36',previous='https://kream.co.kr/products/42';
  const response=(url:string,canonical:string)=>({ok:true,url,text:async()=>'<link rel="canonical" href="'+canonical+'"><meta property="og:title" content="오르카 비니 | KREAM">'});
  const fetcher=vi.fn().mockResolvedValueOnce(response(target,target)).mockResolvedValueOnce(response(target,previous)).mockResolvedValueOnce(response(previous,previous));
  vi.stubGlobal('fetch',fetcher);
  vi.stubGlobal('DOMParser',class{parseFromString(html:string){return documentFor(html);}});
  const signal=new AbortController().signal;
  try{
   const read=()=>loadKreamDetailForSelection(target+'?base_product_id=42',signal);
   expect(await read()).toMatchObject({id:'kream:36',name:'오르카 비니',url:target});
   expect(fetcher).toHaveBeenCalledWith(target,expect.objectContaining({redirect:'error',signal}));
   await expect(read()).rejects.toThrow();
   await expect(read()).rejects.toThrow();
  }finally{vi.unstubAllGlobals();}
 });
 it('스타일·프로필·다른 도메인과 인증 정보가 포함된 URL은 상품 선택에서 제외',()=>{
  for(const url of ['https://kream.co.kr/search/style','https://kream.co.kr/search?tab=profile','https://kream.co.kr/social/products/36/details','https://kream.co.kr/my','https://kream.co.kr.evil.test/search','https://x@kream.co.kr/search'])expect(kreamPage(url)).toBeNull();
  expect(kreamPage('https://kream.co.kr/brands/adidas')).toBe('list');expect(kreamPage(detail)).toBe('detail');
 });
 it('문서 요청이 실패해도 이전 상품을 건너뛰고 화면에 나타난 새 색상의 유사상품 링크와 갤러리를 확인',async()=>{
  const target='https://kream.co.kr/products/36',old='https://kream.co.kr/products/42';
  const make=(id:string,name:string)=>documentFor('<meta property="og:url" content="'+old+'"><meta property="og:title" content="검정 비니 | KREAM"><a href="/products/image-search/'+id+'">유사 상품</a><img alt="'+name+' - 1" src="https://kream-phinf.pstatic.net/'+id+'.jpg">');
  let page=make('42','검정 비니');
  const previous=readKreamDetail(page,old);
  const live={querySelector:(s:string)=>page.querySelector(s),querySelectorAll:(s:string)=>page.querySelectorAll(s)} as Document;
  const fetcher=vi.fn().mockRejectedValue(new Error('HTTP 500'));
  vi.stubGlobal('fetch',fetcher);vi.useFakeTimers();
  try{
   const signal=new AbortController().signal;
   const waiting=resolveKreamDetail(live,target,previous,signal);
   await vi.advanceTimersByTimeAsync(360);
   expect(fetcher).toHaveBeenCalledTimes(1);
   page=make('36','흰색 비니');
   await vi.advanceTimersByTimeAsync(120);
   expect(await waiting).toMatchObject({id:'kream:36',name:'흰색 비니',image:'https://kream-phinf.pstatic.net/36.jpg'});
   await resolveKreamDetail(live,target,previous,signal);
   expect(fetcher).toHaveBeenCalledTimes(1);
  }finally{vi.useRealTimers();vi.unstubAllGlobals();}
 });
});
