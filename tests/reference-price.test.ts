import {describe,it,expect} from 'vitest';
import {analysisReferencePrice} from '../src/core/reference-price';
import {listingBasePrice,listingOffers,listingPricingDefaults} from '../src/core/listing-pricing';
const rows=(prices:unknown[])=>prices.map(saleJpy=>({saleJpy}));

describe('등록 기본가 최저가와 중앙값 평균',()=>{
 it('가격순 중앙값을 사용하며 최고가와의 중간값으로 바꾸지 않는다',()=>{
  expect(analysisReferencePrice(rows([100000,40000,60000]))).toEqual({lowest:40000,median:60000,priceJpy:50000,count:3});
 });
 it('짝수 개 중앙값은 가운데 두 값 평균이며 동일 가격도 사이즈 수대로 센다',()=>{
  expect(analysisReferencePrice(rows([80000,40000,100000,60000]))).toEqual({lowest:40000,median:70000,priceJpy:55000,count:4});
  expect(analysisReferencePrice(rows([45000,45000,74300]))?.priceJpy).toBe(45000);
 });
 it('재고 없음과 유효하지 않은 분석가는 제외하고 한 개만 있어도 계산한다',()=>{
  expect(analysisReferencePrice([...rows([null,0,-10,NaN,Infinity,'50000',4.2,45000]),{saleJpy:10000,unavailable:true}])).toEqual({lowest:45000,median:45000,priceJpy:45000,count:1});
  expect(analysisReferencePrice([])).toBeNull();
  expect(analysisReferencePrice([...rows([null,0]),{saleJpy:10000,unavailable:true}])).toBeNull();
 });
 it('1엔 반올림 후 기존 기본가 100엔 옵션과 추가요금 1000엔 옵션을 유지한다',()=>{
  const reference=analysisReferencePrice(rows([43003,45000,58300]))!;
  expect(reference.priceJpy).toBe(44002);
  const options=listingPricingDefaults();
  expect(listingBasePrice(reference.priceJpy,{...options,roundTo:1})).toBe(44002);
  expect(listingBasePrice(reference.priceJpy,{...options,roundTo:100})).toBe(44000);
  const offers=listingOffers([{size:'S',sale:43003},{size:'M',sale:45000},{size:'L',sale:58300}],reference.priceJpy,{...options,roundTo:100});
  expect(offers.basePriceJpy).toBe(44000);expect(offers.offers[2].extraJpy).toBe(14000);
 });
 it('원본 순서를 변경하지 않으며 안전 정수 범위의 큰 값도 처리한다',()=>{
  const input=rows([60000,40000,50000]);analysisReferencePrice(input);expect(input.map(r=>r.saleJpy)).toEqual([60000,40000,50000]);
  expect(analysisReferencePrice(rows([Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER]))?.priceJpy).toBe(Number.MAX_SAFE_INTEGER);
 });
});
