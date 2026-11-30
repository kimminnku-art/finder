import {describe,it,expect} from 'vitest';
import fixture from './fixtures/kream-us-options-ocr.json';
import {detectPriceCards,cleanPriceCardPixels,priceCardWords} from '../src/core/price-image-cards';
import {imagePrices,imagePriceChange,matchImageSize,ocrSize} from '../src/core/price-image';
import {sizeKey,sortSizeItems} from '../src/core/size-rows';
import {recommendedReferenceSize} from '../src/core/buyma-category';
import {buildDraftCsv,csvZip} from '../src/core/buyma-csv';
import {defaults} from '../src/core/calculations';
import {registrationPrices,registrationPriceText} from '../src/core/registration';
import {saleDefaults} from '../src/core/sales';

const expected=[['230',369000],['235 (US 4.5)',589000],['235 (US 5)',350000],['240 (US 5.5)',400000],['240 (US 6)',345000],['245',349000],['250',314000],['255',320000],['260',307000],['265',324000],['270',303000],['275',285000],['280',270000],['285',240000],['290',248000],['295',250000],['300',242000],['305',209000],['310',220000],['320',370000],['330',363000]];
const captured=()=>imagePrices(fixture.flatMap(r=>priceCardWords(r.card,r.lines)),[]);
describe('KREAM 카드별 이미지 인식과 US 옵션',()=>{
 it('2026-11-11 첨부 이미지의 실제 OCR 결과에서 21개 옵션·가격을 모두 복원',()=>{
  const found=captured();expect(found.map(r=>[r.size,r.amount])).toEqual(expected);expect(found.every(r=>r.selected)).toBe(true);
  expect(found.some(r=>r.size==='4'||r.amount===4245||r.amount===4260)).toBe(false);
 });
 it('빨간 가격으로 카드 영역을 구하고 번개는 지우되 작은 숫자의 반투명 가장자리는 보존',()=>{
  const width=300,height=130,pixels=new Uint8ClampedArray(width*height*4).fill(255);
  for(const y of [34,94])for(const x of [35,135,235])for(let dy=0;dy<8;dy++)for(let dx=0;dx<30;dx++){const i=((y+dy)*width+x+dx)*4;pixels.set([255,80,70,255],i);}
  const cards=detectPriceCards(pixels,width,height);expect(cards).toHaveLength(6);expect(cards[0].bbox.x1).toBeLessThanOrEqual(cards[1].bbox.x0);expect(cards[0].bbox.y1).toBeLessThan(cards[3].bbox.y0);
  const cleaned=cleanPriceCardPixels(new Uint8ClampedArray([0,200,80,255,255,150,150,255,80,80,80,255]));expect([...cleaned]).toEqual([255,255,255,255,150,150,150,255,80,80,80,255]);
  expect(detectPriceCards(new Uint8ClampedArray(width*height*4).fill(255),width,height)).toEqual([]);
 });
 it('각 카드의 두 줄을 묶고 이웃 카드의 사이즈나 US 숫자를 가격으로 사용하지 않음',()=>{
  const card=fixture[1].card;expect(priceCardWords(card,[{text:'235 (US 4.5)',confidence:95}])).toEqual([]);
  const a=priceCardWords(fixture[0].card,fixture[0].lines),b=priceCardWords(card,fixture[1].lines);
  expect(imagePrices([a[0],b[1]],[])).toEqual([]);
  expect(ocrSize('⚡ 235 (US 4.5)')).toBe('235 (US 4.5)');expect(ocrSize('240 [US 5.5)')).toBe('240 (US 5.5)');
 });
 it('mm→cm로 연결하면서 두 US 옵션을 합치거나 기존 일반 사이즈에 덮어쓰지 않음',()=>{
  const a=matchImageSize('235 (US 4.5)',['23.5']),b=matchImageSize('235 (US 5)',['23.5']);
  expect(a.target).toBe('23.5 (US 4.5)');expect(b.target).toBe('23.5 (US 5)');expect(a.matchedSize).toBeUndefined();expect(b.matchedSize).toBeUndefined();
  expect(matchImageSize('235 (US 5)',['23.5 (US 4.5)','23.5 (US 5)']).matchedSize).toBe('23.5 (US 5)');
  expect(matchImageSize('235',['23.5 (US 4.5)','23.5 (US 5)']).note).toContain('여러');
  expect(sizeKey(a.target)).not.toBe(sizeKey(b.target));
  const first=imagePriceChange([],captured(),'kream','capture.png','now'),second=imagePriceChange(first.rows,captured(),'kream','capture.png','later');
  expect(first.rows.map(r=>[r.size,r.amount])).toEqual(expected);expect(second.rows).toHaveLength(21);
 });
 it('옵션명은 등록 준비·CSV에 보존하고 일본 검색용 사이즈는 길이 기준으로 추천',()=>{
  const applied=imagePriceChange([],captured(),'kream','capture.png','now').rows;
  const ready=registrationPrices(applied,{costs:defaults,premium:false,fast:false,extra:0,shippingKrw:16950,rate:900,settings:{...saleDefaults,mode:'price'},prices:Object.fromEntries(applied.map(r=>[r.size,60000]))});
  expect(registrationPriceText(ready,[])).toContain('235 (US 4.5)：60,000円');expect(registrationPriceText(ready,[])).toContain('235 (US 5)：60,000円');
  expect(recommendedReferenceSize('3321','235 (US 4.5)')).toBe('235');expect(recommendedReferenceSize('3321','23.5 (US 5)')).toBe('235');
  const result=buildDraftCsv({title:'商品',description:'説明',sizes:ready.map(r=>({size:r.label,sale:r.saleJpy!})),settings:{managementNumber:'PF-OPTIONS',brandId:'105',brandName:'',categoryId:'3321',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}},[['105','adidas',false]]);
  // 21 options exceed BUYMA's 20-size limit: export is blocked, but nothing is silently truncated.
  expect(result.errors).toHaveLength(1);expect(result.errors[0]).toContain('21/20');expect(()=>csvZip(result)).toThrow();expect(result.colorsizes.rows).toHaveLength(21);expect(result.colorsizes.rows.slice(1,3).map(r=>[r[3],r[5]])).toEqual([['235 (US 4.5)','235'],['235 (US 5)','235']]);
  expect(sortSizeItems(['245','240 (US 5.5)','235 (US 4.5)','235 (US 5)'],s=>s)).toEqual(['235 (US 4.5)','235 (US 5)','240 (US 5.5)','245']);
 });
});
