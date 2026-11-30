import {describe,it,expect} from 'vitest';
import {manualStockChange} from '../src/components/SizePriceTable';
import {registrationPrices} from '../src/core/registration';
import {buildDraftCsv} from '../src/core/buyma-csv';
import {defaults} from '../src/core/calculations';
import {saleDefaults} from '../src/core/sales';
import type {Price} from '../src/core/types';

const row=(size:string):Price=>({size,amount:100000,feeOverride:4300,availability:'available',kind:'instant-buy',source:'image',sourceUrl:'https://kream.co.kr/products/1',observedAt:'old',note:'가격표'});
const costs={costs:defaults,premium:false,fast:false,extra:0,shippingKrw:8950,rate:900,settings:{...saleDefaults,mode:'margin' as const},prices:{}};

describe('구매가 표의 수동 재고 상태',()=>{
 it('구매입찰로 바꾸면 과거 가격과 수수료를 비우며 다른 행과 원본은 보존한다',()=>{
  const rows=[row('XS'),row('S')],change=manualStockChange(rows,'XS','out-of-stock','now');
  expect(change.renames).toEqual({});
  expect(change.rows[0]).toEqual({...rows[0],availability:'out-of-stock',amount:null,feeOverride:null,source:'manual',observedAt:'now',note:'구매입찰 · 재고 없음 직접 확인'});
  expect(change.rows[1]).toBe(rows[1]);expect(rows[0].amount).toBe(100000);
 });
 it('구매 가능으로 복귀해도 이전 구매가·수수료를 복원하거나 판매가를 추정하지 않는다',()=>{
  const unavailable=manualStockChange([row('XS')],'XS','out-of-stock','first');
  const restored=manualStockChange(unavailable.rows,'XS','available','second').rows;
  expect(restored[0]).toMatchObject({availability:'available',amount:null,feeOverride:null,source:'manual',observedAt:'second'});
  expect(registrationPrices(restored,costs)[0]).toMatchObject({unavailable:false,saleJpy:null});
 });
 it('수동 품절을 등록 준비를 거쳐 초안·공개 CSV의 재고 없음 0으로 전달한다',()=>{
  const changed=manualStockChange([row('XS'),row('S')],'XS','out-of-stock');
  const prices=registrationPrices(changed.rows,costs);
  expect(prices[0]).toMatchObject({unavailable:true,saleJpy:null});expect(prices[1].saleJpy).toBeGreaterThan(0);
  for(const listingMode of ['draft','publish'] as const){
   const result=buildDraftCsv({title:'adidas パーカー',description:'日本語の商品説明',basePriceJpy:50000,
    sizes:prices.map(p=>({size:p.size,sale:p.saleJpy??0,...(p.unavailable?{availability:'out-of-stock' as const}:{})})),
    settings:{managementNumber:'PF-STOCK-TEST',brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'001',listingMode}
   },[['105','adidas(アディダス)',false]]);
   expect(result.errors).toEqual([]);
   expect(result.colorsizes.rows.map(r=>[r[3],r[8]])).toEqual([['XS','0'],['S','1']]);
  }
 });
});
