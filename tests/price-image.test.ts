import {describe,it,expect} from 'vitest';
import {imagePrices,applyImagePrices,parseAmount,matchImageSize,ocrSize,priceImageScale,mergeOcrPasses,mergeCardImagePrices,type OcrWord} from '../src/core/price-image';
const word=(text:string,x:number,y:number,w=45,confidence=95):OcrWord=>({text,confidence,bbox:{x0:x,y0:y,x1:x+w,y1:y+18}});
describe('W 접두 여성 신발 가격표',()=>{
 it('W 표기를 보존하고 바지 표기와 가격은 구분한다',()=>{
  expect(ocrSize('W220')).toBe('W220');expect(ocrSize('w 225')).toBe('W225');expect(ocrSize('⚡ W22.5')).toBe('W22.5');
  expect(ocrSize('W235 (US 5)')).toBe('W235 (US 5)');expect(ocrSize('W32 L32')).toBe('32-32');
  for(const s of ['W999','W233000','W189,000'])expect(ocrSize(s)).toBeNull();
 });
 it('W끼리 cm/mm를 매칭하고 일반·남성·다른 US 옵션은 덮어쓰지 않는다',()=>{
  expect(matchImageSize('W220',['W22','220','M220']).matchedSize).toBe('W22');
  expect(matchImageSize('W225',['W22.5']).target).toBe('W22.5');
  expect(matchImageSize('W220',['22','220','M220'])).toMatchObject({target:'W220'});
  expect(matchImageSize('W220',['22','220','M220']).matchedSize).toBeUndefined();
  expect(matchImageSize('220',['W22']).matchedSize).toBeUndefined();
  expect(matchImageSize('W220 (US 5)',['W22 (US 4.5)'])).toMatchObject({target:'W22 (US 5)'});
  expect(matchImageSize('W220 (US 5)',['W22 (US 4.5)']).matchedSize).toBeUndefined();
 });
 it('첨부 가격표의 12개 사이즈와 구매입찰 4개를 순서대로 적용한다',()=>{
  const amounts=['233,000','189,000','278,000','237,000','923,000','359,000','847,000','구매입찰','구매입찰','1,053,000','구매입찰','구매입찰'];
  const words=amounts.flatMap((amount,i)=>{const x=50+i%3*150,y=20+Math.floor(i/3)*60;return [word(`W${220+i*5}`,x,y),word(amount,x-12,y+22,70)];});
  const found=imagePrices(words,[]);expect(found).toHaveLength(12);expect(found.every(r=>r.selected)).toBe(true);
  const applied=applyImagePrices([],found,'kream','women.png','now');
  expect(applied.map(r=>[r.size,r.amount])).toEqual([['W220',233000],['W225',189000],['W230',278000],['W235',237000],['W240',923000],['W245',359000],['W250',847000],['W255',null],['W260',null],['W265',1053000],['W270',null],['W275',null]]);
  expect(applied.filter(r=>r.availability==='out-of-stock').map(r=>r.size)).toEqual(['W255','W260','W270','W275']);
 });
});
describe('가격표 이미지 읽기',()=>{
 it('사용자가 보낸 빠른배송 아이콘 가격표의 1~4 사이즈를 모두 복원',()=>{
  const captured=[['+1',84,286,433,356,478],['2',96,912,432,940,477],['+3',91,1494,432,1581,478],['197,000',96,238,509,400,553],['189,000',96,842,509,1012,553],['189,000',96,1444,509,1625,553],['+4',88,278,673,365,718],['194,000',96,234,749,404,793]] as const;
  const words:OcrWord[]=captured.map(([text,confidence,x0,y0,x1,y1])=>({text,confidence,bbox:{x0,y0,x1,y1}}));
  const result=imagePrices(words,['1','2','3','4']);
  expect(result.map(r=>[r.target,r.amount])).toEqual([['1',197000],['2',189000],['3',189000],['4',194000]]);
  expect(result.every(r=>r.selected)).toBe(true);expect(priceImageScale(466,216)).toBe(4);
 });
 it('아이콘은 제거하되 가격과 사이즈 추가금은 사이즈로 오인하지 않음',()=>{
  expect(ocrSize('#1')).toBe('1');expect(ocrSize('⚡ XL')).toBe('XL');expect(ocrSize('+4')).toBe('4');
  expect(ocrSize('+20000')).toBeNull();expect(ocrSize('25.5 +20000YEN')).toBeNull();expect(ocrSize('197,000')).toBeNull();
 });
 it('해상도별 누락을 보완하고 같은 위치의 같은 가격만 중복 제거',()=>{
  const original=[word('+1',70,108,18),word('2',228,108,8),word('+3',373,108,22),word('197,000',59,127,42),word('189,000',210,127,43),word('189,000',361,127,46),word('+4',69,168,22),word('194,000',58,187,43)];
  const scaled=(words:OcrWord[],scale:number)=>({scale,words:words.map(w=>({...w,bbox:{x0:w.bbox.x0*scale,y0:w.bbox.y0*scale,x1:w.bbox.x1*scale,y1:w.bbox.y1*scale}}))});
  const merged=mergeOcrPasses([scaled(original.filter(w=>w.text!=='2'),4),scaled(original.filter(w=>w.text!=='+3'&&w.bbox.x0<350),2)]);
  const result=imagePrices(merged,['1','2','3','4']);expect(result.map(r=>[r.size,r.amount])).toEqual([['1',197000],['2',189000],['3',189000],['4',194000]]);expect(result.every(r=>r.selected)).toBe(true);
 });
 it('같은 위치의 가격이 다르게 읽히면 자동 적용을 해제',()=>{
  const a=[word('2',50,20),word('189,000',40,55,80)],b=[word('2',50,20),word('199,000',40,55,80)];
  const result=imagePrices(mergeOcrPasses([{words:a,scale:1},{words:b,scale:1}]),['2']);expect(result).toHaveLength(1);expect(result[0].selected).toBe(false);expect(result[0].note).toContain('두 번 읽은 숫자가 다릅니다');
 });
 it('격자형 가격표의 같은 열 사이즈와 가격을 연결하고 cm와 mm를 매칭',()=>{const r=imagePrices([word('240',50,20),word('245',200,20),word('250',350,20),word('450,000',35,55,80),word('460,000',185,55,80),word('470,000',335,55,80)],['24','24.5 +20000YEN','25']);expect(r.map(x=>[x.target,x.amount])).toEqual([['24',450000],['24.5',460000],['25',470000]]);expect(r[1].matchedSize).toBe('24.5 +20000YEN');});
 it('표형과 의류 사이즈도 읽는다',()=>{const r=imagePrices([word('S',30,20),word('100,000원',180,20,90),word('M',30,70),word('110,000원',180,70,90)],['S','M']);expect(r.map(x=>[x.size,x.amount])).toEqual([['S',100000],['M',110000]]);});
 it('가격이 멀리 떨어진 요약 카드와 품절은 자동 구매가로 쓰지 않는다',()=>{expect(imagePrices([word('24',230,100),word('467,850',35,200,130),word('450,000',195,330,80)],['24'])).toHaveLength(0);expect(imagePrices([word('250',50,20),word('품절',45,55)],['25'])).toHaveLength(0);});
 it('낮은 인식률과 중복 사이즈는 기본 적용하지 않는다',()=>{const r=imagePrices([word('S',30,20,45,40),word('100,000',180,20,90)],['S']);expect(r[0].selected).toBe(false);const dup=imagePrices([word('S',30,20),word('100,000',180,20,90),word('S',30,70),word('110,000',180,70,90)],['S']);expect(dup.every(x=>!x.selected)).toBe(true);});
 it('가격 기호와 잘못된 숫자 처리',()=>{expect(parseAmount('₩450,000')).toBe(450000);expect(parseAmount('450.000')).toBe(450000);for(const s of ['24.5','450','1,23','입찰','2026-10-30'])expect(parseAmount(s)).toBeNull();expect(matchImageSize('265',['26.5','27']).target).toBe('26.5');});
 it('선택한 행만 수정하며 이미지 출처를 남기고 중복 적용은 차단',()=>{const rows=[{size:'S',amount:999,kind:'instant-buy' as const,source:'manual' as const,sourceUrl:'',observedAt:null,note:''},{size:'M',amount:200,kind:'instant-buy' as const,source:'manual' as const,sourceUrl:'',observedAt:null,note:''}];const items=imagePrices([word('S',30,20),word('100,000',180,20,90)],['S']);const next=applyImagePrices(rows,items,'https://kream.co.kr/products/1','prices.png','2026-10-30T00:00:00Z');expect(next[0].source).toBe('image');expect(next[0].amount).toBe(100000);expect(next[1].amount).toBe(200);expect(rows[0].amount).toBe(999);expect(()=>applyImagePrices(rows,[...items,...items],'','','')).toThrow('중복');});
});


describe('구매입찰 재고 없음',()=>{
 it('첨부된 XS 구매입찰과 나머지 5개 가격을 서로 섞지 않고 적용한다',()=>{
  const labels=['XS','S','M','L','XL','XXL'],amounts=['구매입찰','360,000','389,000','359,000','340,000','348,000'];
  const words=labels.flatMap((size,i)=>{const x=45+(i%3)*150,y=10+Math.floor(i/3)*60;return [word(size,x,y,45),word(amounts[i],x-12,y+22,70)];});
  const found=imagePrices(mergeOcrPasses([{words,scale:1}]),labels);
  expect(found.map(r=>[r.size,r.amount,r.availability])).toEqual(labels.map((s,i)=>[s,i?Number(amounts[i].replace(',','')):0,i?'available':'out-of-stock']));
  const previous=labels.map(size=>({size,amount:999999,availability:'available' as const,kind:'instant-buy' as const,source:'manual' as const,sourceUrl:'',observedAt:null,note:''}));
  const applied=applyImagePrices(previous,found,'kream','capture.png','now');
  expect(applied[0]).toMatchObject({size:'XS',amount:null,availability:'out-of-stock',source:'image'});
  expect(applied[1]).toMatchObject({size:'S',amount:360000,availability:'available'});expect(previous[0].amount).toBe(999999);
 });
 it('전부 입찰이어도 읽으며 가격 누락·불확실한 인식은 자동 품절 처리하지 않는다',()=>{
  const found=imagePrices([word('S',40,10),word('구매 입찰',30,33,70),word('M',190,10),word('구매입찰',180,33,70),word('L',340,10)],[]);
  expect(found.map(r=>r.size)).toEqual(['S','M']);expect(found.every(r=>r.selected&&r.availability==='out-of-stock')).toBe(true);
  expect(imagePrices([word('S',40,10),word('구매입찰',30,33,70,35)],[])[0].selected).toBe(false);
  expect(imagePrices([word('S',40,10),word('입찰',30,33,70)],[])).toEqual([]);
 });
 it('같은 위치에 가격과 구매입찰이 함께 읽히면 확인 대상으로 남긴다',()=>{
  const words=[word('XS',40,10),word('구매입찰',30,33,70)];
  const merged=mergeOcrPasses([{words,scale:1},{words:[word('XS',40,10),word('350000',30,33,70)],scale:1}]);
  expect(imagePrices(merged,[]).every(r=>!r.selected)).toBe(true);
 });
 it('빨간 카드 결과에 전체 OCR의 품절만 합치고 기존 가격을 바꾸지 않는다',()=>{
  const cards=imagePrices([word('S',190,10),word('360000',180,33,70)],[]);
  const full=imagePrices([word('XS',40,10),word('구매입찰',30,33,70),word('S',190,10),word('380000',180,33,70)],[]);
  expect(mergeCardImagePrices(cards,full).map(r=>[r.size,r.amount])).toEqual([['XS',0],['S',360000]]);
 });
 it('다시 가격이 읽히면 품절 표시를 해제하고 미선택 품절은 기존 값을 유지한다',()=>{
  const old=[{size:'XS',amount:null,availability:'out-of-stock' as const,kind:'instant-buy' as const,source:'image' as const,sourceUrl:'',observedAt:null,note:''}];
  const priced=imagePrices([word('XS',40,10),word('360000',30,33,70)],[]);
  expect(applyImagePrices(old,priced,'','','')[0]).toMatchObject({amount:360000,availability:'available'});
  const bid=imagePrices([word('XS',40,10),word('구매입찰',30,33,70)],[])[0];
  const chosen=imagePrices([word('S',190,10),word('350000',180,33,70)],[]);
  expect(applyImagePrices([{...old[0],amount:300000,availability:'available'}],[{...bid,selected:false},...chosen],'','','').find(r=>r.size==='XS')?.amount).toBe(300000);
 });
});
