import {describe,expect,it} from 'vitest';
import {ocrSize,matchImageSize,imagePrices,imagePriceChange,parseAmount,type OcrWord} from '../src/core/price-image';
import {pantsSizeKey,sizeKey,sortSizeItems} from '../src/core/size-rows';

describe('waist and inseam size recognition',()=>{
 it('preserves both components while normalizing supported label separators',()=>{
  for(const text of ['32-32','32 – 32','32−32','32×32','32 X 32','32/32','32 32','W32 L32','W 32 / L 32','W32L32','３２－３２','⚡ 32-32','+32-32'])expect(ocrSize(text),text).toBe('32-32');
  expect(ocrSize('29-32')).toBe('29-32');expect(ocrSize('30-30')).toBe('30-30');
 });
 it('does not turn prices, missing separators or extra unrelated tokens into pants sizes',()=>{
  for(const text of ['1,500,000','590,000','458000','3232','4 32-32','32-32 458,000','32-32 +2000YEN','9-32','99-99','32-999'])expect(ocrSize(text),text).toBeNull();
  expect(parseAmount('1,500,000')).toBe(1500000);expect(parseAmount('32-32')).toBeNull();
  expect(pantsSizeKey('32')).toBeNull();
 });
 it('matches equivalent pairs without merging distinct inseams or single numeric sizes',()=>{
  expect(matchImageSize('32-32',['W32 L32','32-30','32']).matchedSize).toBe('W32 L32');
  expect(matchImageSize('32-30',['32-32','32']).matchedSize).toBeUndefined();
  expect(sizeKey('W32 L32 +2000円')).toBe(sizeKey('32-32'));
  expect(sizeKey('32-30')).not.toBe(sizeKey('32-32'));
  expect(matchImageSize('32-32',['32-32','W32 L32']).note).toContain('여러');
 });
 it('sorts waist first then inseam while preserving equivalent pair order',()=>{
  expect(sortSizeItems(['36-32','30-32','29-32','30-30','28-32','W28 L30','32-32','28×30'],x=>x)).toEqual(['W28 L30','28×30','28-32','29-32','30-30','30-32','32-32','36-32']);
 });
 it('pairs the five priced pants cards without borrowing prices from bidding-only cards',()=>{
  const expected:[string,number][]=[['29-32',1500000],['30-32',590000],['32-32',458000],['34-32',477000],['36-32',550000]];
  const words:OcrWord[]=expected.flatMap(([size,amount],index)=>[
   {text:size,confidence:95,cardId:String(index),bbox:{x0:0,y0:index*50,x1:70,y1:index*50+15}},
   {text:String(amount),confidence:95,cardId:String(index),bbox:{x0:0,y0:index*50+20,x1:70,y1:index*50+35}},
  ]);
  words.push(
   {text:'28-30',confidence:95,cardId:'bid-only',bbox:{x0:0,y0:0,x1:70,y1:15}},
   {text:'구매입찰',confidence:95,cardId:'bid-only',bbox:{x0:0,y0:20,x1:70,y1:35}},
  );
  const found=imagePrices(words,[]);expect(found.filter(r=>r.availability!=='out-of-stock').map(r=>[r.target,r.amount])).toEqual(expected);expect(found.find(r=>r.target==='28-30')).toMatchObject({availability:'out-of-stock',amount:0});expect(found.every(r=>r.selected)).toBe(true);
  const applied=imagePriceChange([],found,'source','pants.png','now').rows;
  expect(applied.filter(r=>r.availability!=='out-of-stock').map(r=>[r.size,r.amount])).toEqual(expected);expect(applied.find(r=>r.size==='28-30')).toMatchObject({availability:'out-of-stock',amount:null});expect(imagePriceChange(applied,found,'source','pants.png','later').rows).toHaveLength(6);
 });
});
