import {describe,expect,it} from 'vitest';
import {discoverSupplierPages,searchSuppliers,validSupplierRequest} from '../server/adapters/supplier-search';
import {verifiedSupplierOffers,type SupplierRequest} from '../server/adapters/supplier-offers';
import {supplierSearchTerms,supplierSearchText} from '../src/core/supplier-query';
describe('국내 판매처 검색어',()=>{
 const product={brand:'ナイキ',model:'スニーカー',name:'【NIKE】人気 靴',originalName:'',color:'블랙（ブラック）',koreanName:'에어 포스 1'};
 it('일본어 모델만 있으면 한국어 상품명을 사용한다',()=>{
  expect(supplierSearchTerms(product)).toEqual({identity:'에어 포스 1',query:'에어 포스 1 Nike 블랙 구매'});
 });
 it('품번을 우선하고 반각 가나·한자·일본어 구두점을 제외한다',()=>{
  expect(supplierSearchTerms({...product,sku:'ＨＱ－１２３（限定）',color:'ﾌﾞﾗｯｸ'})).toEqual({identity:'HQ-123',query:'HQ-123 Nike 구매'});
  expect(supplierSearchText("限定【Arc’teryx】 베타 ＬＴ")).toBe("Arc’teryx 베타 LT");
 });
 it('일본어를 제외한 뒤 브랜드만 남으면 검색하지 않는다',()=>{
  expect(supplierSearchTerms({...product,koreanName:''})).toEqual({identity:'',query:''});
 });
});
describe('목록의 판매처 후보',()=>{
 const url='https://www.musinsa.com/products/23',now=new Date('2026-11-29T01:00:00Z');
 const criteria:SupplierRequest={query:'HQ-123 구매',identity:'HQ-123',sku:'HQ-123',color:'블랙',category:'의류',sizes:[{size:'M',currentTotal:105000}],extra:1000};
 const offer={'@type':'Offer',price:99000,priceCurrency:'KRW',availability:'https://schema.org/InStock',
  shippingDetails:{shippingDestination:{addressCountry:'KR'},shippingRate:{value:3000,currency:'KRW'}},
  priceSpecification:{'@type':'PaymentChargeSpecification',price:1000,priceCurrency:'KRW'}};
 const product={'@type':'Product',url,sku:'HQ-123',name:'HQ-123 Jacket',color:'black',size:'M',offers:offer};
 const page=(data:unknown)=>'<script type="application/ld+json">'+JSON.stringify(data)+'</script>';
 const verify=(p:unknown,input=criteria)=>verifiedSupplierOffers(page(p),url,'무신사',input,now);
 it('등록된 상세 페이지 주소만 사용하고 추적 링크를 통합한다',()=>{
  expect(discoverSupplierPages([url,url+'?utm_campaign=a','javascript:alert(1)','https://musinsa.com.example.com/products/23','https://www.musinsa.com/category/2'])).toEqual([url]);
 });
 it('원화 금액, 국내 배송비, 구매 수수료와 공통 비용을 포함해 같은 옵션만 비교한다',()=>{
  expect(verify(product)).toMatchObject([{sku:'HQ-123',size:'M',priceKrw:99000,shippingKrw:3000,feeKrw:1000,inStock:true}]);
  expect(verify(product,{...criteria,sizes:[{size:'M',currentTotal:104000}]})).toEqual([]);
  for(const mismatch of [{sku:'HQ-123A'},{color:'white'},{size:'L'},{url:'https://www.musinsa.com/products/2'}])
   expect(verify({...product,...mismatch})).toEqual([]);
  for(const change of [{priceCurrency:'JPY'},{availability:'https://schema.org/OutOfStock'},{priceSpecification:undefined},
   {shippingDetails:undefined},{shippingDetails:{...offer.shippingDetails,shippingDestination:{addressCountry:'US'}}},
   {priceValidUntil:'2020-01-01'},{itemCondition:'https://schema.org/UsedCondition'}]){
   expect(verify({...product,offers:{...offer,...change}})).toEqual([]);
  }
 });
 it('인덱스에 나온 금액과 검색 목록의 추천 상품은 사용하지 않는다',async()=>{
  const search=async()=>[{link:url,title:'HQ-123',description:'판매가 40,000원'}];
  const result=await searchSuppliers(criteria,{},async()=>page([product,product]),search);
  expect(result).toEqual({checked:1,partial:false,offers:[]});
 });
 it('브랜드 충돌 또는 모델명만 같은 다른 상품을 제외한다',()=>{
  expect(verify({...product,brand:'Nike'},{...criteria,brand:'adidas'})).toEqual([]);
  const weak={...product,sku:'Jacket',brand:{name:'ナイキ'}},input={...criteria,sku:'Jacket',brand:'Nike',names:['Oxford Jacket']};
  expect(verify(weak,input)).toEqual([]);
  expect(verify({...weak,name:'Oxford Jacket'},input)).toHaveLength(1);
 });
 it('같은 상품 본문의 배송·가격표에 명시된 비용도 비교한다',()=>{
  const bare={...product,offers:{...offer,shippingDetails:undefined,priceSpecification:undefined}};
  const table=(shipping:string,fee:string)=>'<dl><dt>국내 배송비</dt><dd>'+shipping+'</dd><dt>구매 수수료</dt><dd>'+fee+'</dd></dl>';
  const main=(content:string)=>'<main><h1>HQ-123 Jacket</h1>'+content+'</main>';
  const costs=(details:string,p:unknown=bare)=>verifiedSupplierOffers(page(p)+details,url,'무신사',criteria,now);
  expect(costs(main(table('3,000 원','무료')))).toMatchObject([{priceKrw:99000,shippingKrw:3000,feeKrw:0}]);
  expect(costs(main('<table><tr><th>배송비</th><td>무료배송</td></tr><tr><th>결제수수료</th><td>1,000원</td></tr></table>'))).toMatchObject([{shippingKrw:0,feeKrw:1000}]);
  for(const details of [main(table('5만원 이상 무료','없음')),main(table('무료반품','무료')),main(table('3000원','')),
   main('<aside>'+table('무료','없음')+'</aside>'),main('<div class="other-sellers">'+table('무료','무료')+'</div>'),
   main('<div class="promo-banner">'+table('무료','없음')+'</div>'),main(table('무료','없음')+table('3000원','없음')),
   '<main><h1>다른 상품</h1>'+table('무료','없음')+'</main>',table('무료','없음')])expect(costs(details)).toEqual([]);
  expect(costs(main(table('무료','무료')),product)).toEqual([]);
  expect(costs(main(table('무료','무료')),{...product,offers:{...offer,priceSpecification:undefined,shippingDetails:{doesNotShip:true}}})).toEqual([]);
 });
 it('Google 발견 링크를 같은 검증 경로로 검사한다',async()=>{
  const result=await searchSuppliers({...criteria,urls:[url]}, {},async()=>page(product),async()=>{throw Error('네이버 요청 불필요');});
  expect(result.offers).toHaveLength(1);
  expect(validSupplierRequest({...criteria,urls:Array(10).fill(url)})).toBe(false);
 });
});
