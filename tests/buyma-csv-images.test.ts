import {describe,it,expect} from 'vitest';
import {strFromU8,unzipSync} from 'fflate';
import {buildDraftCsv,csvZip,isPublicCsvImageUrl,type DraftCsvInput} from '../src/core/buyma-csv';
import {buildBatchCsv,type BatchEntry} from '../src/core/batch-listing';
import {FIXED_NOTICE_IMAGE_URL} from '../src/core/buyma-defaults';
import {emptyProduct} from '../src/core/types';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
const input=(imageUrls?:string[],id='PF-IMAGES'):DraftCsvInput=>({title:'商品名',description:'商品の説明',sizes:[{size:'ONE SIZE',sale:30000}],imageUrls,basePriceJpy:30000,settings:{managementNumber:id,brandId:'0',brandName:'Brand',categoryId:'3341',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}});
const first='https://images.example.com/front.jpg',second='https://images.example.com/edited.png';
const images=(result:ReturnType<typeof buildDraftCsv>,index=0)=>result.items.headers.flatMap((h,i)=>h.startsWith('商品イメージ')?[result.items.rows[index][i]]:[]);
const zipText=(result:ReturnType<typeof buildDraftCsv>)=>strFromU8(unzipSync(csvZip(result))['items.csv']);
describe('BUYMA 상품 사진 CSV 준비 API',()=>{
 it('대표·선택 순서를 유지하고 안내 이미지를 마지막에 넣으며 ZIP에서 덮어쓰지 않음',()=>{
  const result=buildDraftCsv(input([second,first]),[]),before=JSON.stringify(result);
  expect(result.errors).toEqual([]);expect(images(result)).toEqual([second,first,FIXED_NOTICE_IMAGE_URL]);
  const csv=zipText(result);expect(csv).toContain('"商品イメージ1","商品イメージ2","商品イメージ3"');expect(csv).toContain(`"${second}","${first}","${FIXED_NOTICE_IMAGE_URL}"`);expect(JSON.stringify(result)).toBe(before);
 });
 it('사진 없는 구버전·신규 상품은 안내 한 장만 유지',()=>{
  for(const urls of [undefined,[]]){const r=buildDraftCsv(input(urls),[]);expect(r.errors).toEqual([]);expect(images(r)).toEqual([FIXED_NOTICE_IMAGE_URL]);expect(zipText(r)).not.toContain('商品イメージ2');}
 });
 it('19장+안내는 모두 내보내고 20장 상품사진은 자르지 않고 차단',()=>{
  const urls=Array.from({length:19},(_,i)=>`https://images.example.com/${i}.jpg`),r=buildDraftCsv(input(urls),[]);
  expect(r.errors).toEqual([]);expect(images(r)).toHaveLength(20);expect(zipText(r)).toContain('商品イメージ20');expect(zipText(r)).not.toContain('商品イメージ21');
  const invalid=buildDraftCsv(input([...urls,first]),[]);expect(invalid.errors.join()).toContain('19장');expect(()=>csvZip(invalid)).toThrow('19장');
 });
 it('기존 안내 URL이 섞여도 하나만 마지막에 넣음',()=>{const r=buildDraftCsv(input([FIXED_NOTICE_IMAGE_URL,first,FIXED_NOTICE_IMAGE_URL]),[]);expect(images(r)).toEqual([first,FIXED_NOTICE_IMAGE_URL]);});
 it('상품마다 사진 수가 다른 일괄 CSV를 공통 헤더로 정렬하고 기존 상품과 섞지 않음',()=>{
  const drafts=[input([first,second],'PF-A'),input(undefined,'PF-B'),input([second],'PF-C')];
  const entries:BatchEntry[]=drafts.map((draft,i)=>({id:String(i),included:true,draft,addedAt:'2026-11-25',updatedAt:'2026-11-25',workspace:{version:1,product:{...emptyProduct(),url:'https://www.buyma.com/item/'+(i+1)},candidate:null,url:'',kurl:i===1?'':'https://kream.co.kr/products/'+(i+1),rows:[],selected:'',settings:defaults,packing:packingDefaults('의류'),extra:0,fast:false,feeMode:'auto',official:null,internationalShipping:shippingDefaults,saleSettings:saleDefaults,salePrices:{},fx:null}})),r=buildBatchCsv(entries,[]);
  expect(r.errors).toEqual([]);expect(r.items.rows.every(row=>row.length===r.items.headers.length)).toBe(true);
  expect(r.items.rows.map(row=>row[r.items.headers.indexOf('買付先URL1')])).toEqual(['https://kream.co.kr/products/1','','https://kream.co.kr/products/3']);
  expect(images(r,0)).toEqual([first,second,FIXED_NOTICE_IMAGE_URL]);expect(images(r,1)).toEqual([FIXED_NOTICE_IMAGE_URL,'','']);expect(images(r,2)).toEqual([second,FIXED_NOTICE_IMAGE_URL,'']);
  const csv=zipText(r);expect(csv).toContain(`"${FIXED_NOTICE_IMAGE_URL}","",""`);expect(csv).toContain(`"${second}","${FIXED_NOTICE_IMAGE_URL}",""`);
 });
 it.each(['blob:https://site.example/id','data:image/png;base64,a','http://images.example.com/a.jpg','https://user:password@images.example.com/a.jpg','https://images.example.com/a.jpg?token=secret','https://images.example.com/a.jpg?X-Amz-Credential=secret','https://images.example.com/a.jpg#secret','https://product-finder.example.chatgpt.site/a.jpg','https://image-studio.example.chatgpt.site/a.jpg','https://localhost/a.jpg','https://127.0.0.1/a.jpg','https://[::1]/a.jpg','https://images.example.com/login/a.jpg','https://images.example.com/a.webp','https://images.example.com/a.svg','https://images.example.com/a.jpg\n'])('임시·인증·비지원 주소를 차단: %s',url=>{
  expect(isPublicCsvImageUrl(url)).toBe(false);const r=buildDraftCsv(input([url]),[]);expect(r.errors.join()).toContain('HTTPS');expect(()=>csvZip(r)).toThrow();
 });
 it('직접 수정되거나 오래된 CSV 결과도 다운로드 직전에 다시 검증',()=>{
  const r=buildDraftCsv(input([first,second]),[]),i=r.items.headers.indexOf('商品イメージ1');r.items.rows[0][i]='blob:bad';expect(()=>csvZip(r)).toThrow('HTTPS');
  r.items.rows[0][i]='';expect(()=>csvZip(r)).toThrow('빈칸');
 });
});
