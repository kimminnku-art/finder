import type {BuymaBrand} from '../src/core/buyma-catalog';
import {describe,it,expect} from 'vitest';
import {unzipSync,strFromU8} from 'fflate';
import {createHash} from 'node:crypto';
import {purchaseDeadline,PURCHASE_PERIOD_DAYS,FIXED_NOTICE_IMAGE_URL} from '../src/core/buyma-defaults';
import {buildDraftCsv,csvZip,type DraftCsvInput} from '../src/core/buyma-csv';
import {buildBatchCsv} from '../src/core/batch-listing';
import {entryFor} from './helpers/batch-entry';
import image from '../src/data/buyma-notice-image.json';

const input=(id=1):DraftCsvInput=>({title:'商品 '+id,description:'説明',sizes:[{size:'ONE SIZE',sale:73340,referenceSizeId:''}],settings:{managementNumber:'PF-DEADLINE-'+id,brandId:'105',brandName:'',categoryId:'3360',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'001',shippingArea:'2002003',shippingCity:'001'}});
const brands:BuymaBrand[]=[['105','adidas',false]];
describe('구매기한 90일 고정',()=>{
 it('일본 날짜 기준으로 연도와 월을 넘어 정확히 90일 뒤를 계산',()=>{
  expect(PURCHASE_PERIOD_DAYS).toBe(90);
  expect(purchaseDeadline(new Date('2026-11-10T00:00:00+09:00'))).toBe('2027/02/08');
  expect(purchaseDeadline(new Date('2028-01-01T00:00:00+09:00'))).toBe('2028/03/31');
  expect(purchaseDeadline(new Date('2027-01-01T00:00:00+09:00'))).toBe('2027/04/01');
 });
 it('UTC 자정이 아닌 일본 자정에 날짜를 바꿈',()=>{
  expect(purchaseDeadline(new Date('2026-11-09T14:59:59Z'))).toBe('2027/02/07');
  expect(purchaseDeadline(new Date('2026-11-09T15:00:00Z'))).toBe('2027/02/08');
 });
 it('밤새 열린 화면의 오래된 날짜도 다운로드 시 갱신하며 입력 결과는 변경하지 않음',()=>{
  const result=buildDraftCsv(input(),brands);const index=result.items.headers.indexOf('購入期限');result.items.rows[0][index]='2020/01/01';
  const csv=strFromU8(unzipSync(csvZip(result,new Date('2026-11-09T15:00:00Z')))['items.csv']);
  expect(csv).toContain('"購入期限"');expect(csv).toContain('"2027/02/08"');expect(csv).not.toContain('2020/01/01');expect(result.items.rows[0][index]).toBe('2020/01/01');expect(result.items.rows[0][2]).toBe('下書き');
 });
 it('이전에 담아 둔 5개 상품에도 모두 같은 다운로드 기준 구매기한을 적용',()=>{
  const entries=Array.from({length:5},(_,i)=>entryFor(input(i),String(i)));const result=buildBatchCsv(entries,brands);
  const csv=strFromU8(unzipSync(csvZip(result,new Date('2026-11-10T03:00:00Z')))['items.csv']);expect(csv.match(/2027\/02\/08/g)).toHaveLength(5);expect(result.items.rows.every(r=>r[8]==='10')).toBe(true);expect(result.colorsizes.rows.every(r=>r[5]==='0')).toBe(true);
  expect(result.items.headers.filter(h=>h.startsWith('商品イメージ'))).toEqual(['商品イメージ1']);expect(csv.split(FIXED_NOTICE_IMAGE_URL)).toHaveLength(6);expect(result.items.rows.every(r=>r[result.items.headers.indexOf('商品イメージ1')]===FIXED_NOTICE_IMAGE_URL)).toBe(true);
 });
 it('첨부 PNG를 픽셀 변환 없이 그대로 저장하고 외부 이미지 주소로 가장하지 않음',()=>{
  const bytes=Buffer.from(image.dataUrl.split(',')[1],'base64');expect(createHash('sha256').update(bytes).digest('hex')).toBe(image.sha256);expect(bytes.length).toBe(97522);expect(bytes.readUInt32BE(16)).toBe(image.width);expect(bytes.readUInt32BE(20)).toBe(image.height);expect(image.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
 });
 it('이미지 항목이 없는 구버전 결과도 다운로드 시 안내 이미지 한 장을 추가하고 입력은 보존',()=>{
  const result=buildDraftCsv(input(),brands);result.items={headers:result.items.headers.slice(0,-1),rows:result.items.rows.map(r=>r.slice(0,-1))};
  const before=JSON.stringify(result),csv=strFromU8(unzipSync(csvZip(result))['items.csv']);
  expect(csv).toContain('"商品イメージ1"');expect(csv).not.toContain('商品イメージ2');expect(csv.split(FIXED_NOTICE_IMAGE_URL)).toHaveLength(2);expect(csv).not.toContain('data:image');expect(JSON.stringify(result)).toBe(before);
 });
 it('상품 이미지 주소는 보존하고 공통 안내는 마지막에 추가',()=>{
  const result=buildDraftCsv(input(),brands),index=result.items.headers.indexOf('商品イメージ1');result.items.rows[0][index]='https://example.com/old.jpg';
  const csv=strFromU8(unzipSync(csvZip(result))['items.csv']);expect(csv).toContain(FIXED_NOTICE_IMAGE_URL);expect(csv).toContain('https://example.com/old.jpg');expect(csv.indexOf('https://example.com/old.jpg')).toBeLessThan(csv.indexOf(FIXED_NOTICE_IMAGE_URL));expect(result.items.rows[0][index]).toContain('example.com');
 });
});
