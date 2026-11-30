import {describe,it,expect} from 'vitest';
import {linkedPurchaseUrl,normalizePurchaseUrl} from '../src/core/purchase-source';
describe('구매처 상품 URL 연결',()=>{
 it('빈 주소와 BUYMA 참고 상품을 구매처로 내보내지 않는다',()=>{
  expect(normalizePurchaseUrl(undefined)).toBe('');expect(normalizePurchaseUrl(' ')).toBe('');
  expect(linkedPurchaseUrl({product:{url:'https://www.buyma.com/item/123/'}})).toBe('');
  expect(linkedPurchaseUrl({product:{url:''},candidate:{url:'https://www.buyma.com/item/456/'}})).toBe('');
 });
 it('색상 상품 자체 ID를 우선하며 base_product_id와 부모 draft 주소로 바꾸지 않는다',()=>{
  expect(linkedPurchaseUrl({product:{url:'https://kream.co.kr/products/102?base_product_id=101'},kurl:'https://kream.co.kr/products/101',candidate:{url:'https://kream.co.kr/products/100'}})).toBe('https://kream.co.kr/products/102');
 });
 it('BUYMA 상품에서는 직접 연결 주소를 후보보다 우선하고 없을 때만 후보 사용',()=>{
  const source={product:{url:'https://www.buyma.com/item/123/'},candidate:{url:'https://kream.co.kr/products/101'}};
  expect(linkedPurchaseUrl({...source,kurl:'https://www.kream.co.kr/products/102/'})).toBe('https://kream.co.kr/products/102');expect(linkedPurchaseUrl(source)).toBe('https://kream.co.kr/products/101');
  expect(linkedPurchaseUrl({...source,kurl:'https://evil.test/products/102'})).toBe('https://evil.test/products/102');
 });
 it.each(['http://kream.co.kr/products/1','https://kream.co.kr:444/products/1','https://kream.co.kr/products/0','https://kream.co.kr/products/1/more','https://kream.co.kr/products/1\t'])('잘못된 상품 주소를 허용하지 않는다: %s',value=>expect(()=>normalizePurchaseUrl(value)).toThrow('구매처 URL'));
});
