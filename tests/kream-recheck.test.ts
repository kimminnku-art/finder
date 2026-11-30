import {describe,expect,it} from 'vitest';
import {checkedRows,type Sheet} from '../src/kream-price-recheck';
import {applySupplierOffer} from '../src/core/supplier-cost';
import {isSupplierOffer,storeSupplierOffer} from '../src/supplier-offer-inbox';
import {emptyProduct,type Price} from '../src/core/types';
import type {BatchEntry} from '../src/core/batch-listing';

const url='https://kream.co.kr/products/748809',at='2026-11-29T04:00:00Z';
const product={...emptyProduct(),model:'EX1',color:'White',category:'신발' as const,url};
const offer={id:'f5555555-1111-4444-a000-f11111111111',url:'https://shop.example/a',shopName:'편집숍',title:'신발',sku:'EX1',color:'White',size:'270',priceKrw:96000,shippingKrw:3000,feeKrw:0,inStock:true,capturedAt:at};
function original(size:string):Price{return {size,amount:100000,kind:'instant-buy',source:'manual',sourceUrl:url,observedAt:null,note:''};}
function entry(rows:Price[]){return {workspace:{product,rows}} as BatchEntry;}
function sheet(rows:Sheet['rows']){return {rows,url,at};}
describe('KREAM 전용 재확인',()=>{
 it('구매입찰을 반영하면서 편집숍 원가와 확인하지 못한 사이즈를 보존한다',()=>{
  const rows=applySupplierOffer(['27','27.5','28'].map(original),product,'27',offer);
  const result=checkedRows(entry(rows),sheet([{size:'270',amount:null},{size:'275',amount:null}]));
  expect(result[0].after).toMatchObject({source:'supplier',amount:96000,kreamBaseline:{availability:'out-of-stock',amount:null}});
  expect(result[1].after).toMatchObject({source:'public',availability:'out-of-stock',amount:null});
  expect(result[2].after).toBe(rows[2]);expect(result[2].matched).toBe(false);
 });
 it('모호한 사이즈와 다른 상품을 차단한다',()=>{
  const input=entry(['27','27.5 (US 9)'].map(original));
  expect(checkedRows(input,sheet([{size:'270',amount:1},{size:'27',amount:2},{size:'275',amount:3}])).every(r=>!r.matched)).toBe(true);
  expect(()=>checkedRows(input,{...sheet([]),url:'https://kream.co.kr/products/123'})).toThrow();
 });
});
describe('구매처 수신 확인',()=>{
 it('재전송은 한 번 저장하고 잘못된 금액과 위험한 주소는 거부한다',()=>{
  const data=new Map<string,string>();
  const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)} as unknown as Storage;
  storeSupplierOffer(storage,offer);storeSupplierOffer(storage,offer);expect(data.size).toBe(1);
  expect(()=>storeSupplierOffer(storage,{...offer,priceKrw:2})).toThrow();
  expect(isSupplierOffer({...offer,url:'javascript:void(0)'})).toBe(false);
  expect(isSupplierOffer({...offer,feeKrw:-100})).toBe(false);
 });
});
