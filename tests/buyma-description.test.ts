import {describe,it,expect} from 'vitest';
import {strFromU8,unzipSync} from 'fflate';
import {FIXED_PURCHASE_NOTICE,buymaTextLength,SIZE_SUPPLEMENT_LIMIT,PRODUCT_COMMENT_LIMIT} from '../src/core/buyma-description';
import {buildDraftCsv,csvZip,type DraftCsvInput} from '../src/core/buyma-csv';
import {buildBatchCsv,type BatchEntry} from '../src/core/batch-listing';
import {registrationCopyText} from '../src/core/registration';
import type {BuymaBrand} from '../src/core/buyma-catalog';

const requested=`【ご購入前の注意事項】

★【関税・消費税・送料】込みの価格となっておりますので、安心してお買い求めください。

★海外からのお取り寄せ商品のため、買付先の状況や国際配送、通関手続き等により、お届けまでに通常よりお時間をいただく場合がございます。

★サイズは実寸を基準としておりますが、採寸方法により多少の誤差が生じる場合がございます。あらかじめご了承ください。

★お使いのパソコンやスマートフォンの画面設定、撮影時の照明などにより、実際の商品と色味が若干異なる場合がございます。

★付属品（箱・保存袋・ショッパー等）は、ブランドや買付先、入荷時期によって異なる場合がございます。付属品についてご希望がございましたら、ご購入前にお問い合わせください。`;
const brands:BuymaBrand[]=[['105','adidas',false]];
const draft=(description='商品の説明',id=1):DraftCsvInput=>({title:'adidas 商品 '+id,description,sizes:[{size:'S',sale:21000}],settings:{managementNumber:'PF-DESCRIPTION-'+id,brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}});
const item=(result:ReturnType<typeof buildDraftCsv>,index=0)=>Object.fromEntries(result.items.headers.map((h,i)=>[h,result.items.rows[index][i]]));
describe('상품 설명과 고정 구매 전 주의사항의 CSV 배치',()=>{
 it('사용자가 지정한 문구와 빈 줄·별표 5개를 그대로 보존',()=>{expect(FIXED_PURCHASE_NOTICE).toBe(requested);expect(FIXED_PURCHASE_NOTICE.match(/★/g)).toHaveLength(5);});
 it('화면 이름이 아닌 공식 CSV 열 色サイズ補足에 고정 문구를 넣고 商品コメント에는 상품 설명을 입력',()=>{
  const description='【商品詳細】\n素材：スエード\n色：ブラック',result=buildDraftCsv(draft(description),brands),record=item(result);
  expect(result.errors).toEqual([]);expect(record['商品コメント']).toBe(description);expect(record['色サイズ補足']).toBe(requested);expect(result.items.headers).not.toContain('色・サイズ補足情報');expect(record['単価']).toBe('21000');expect(result.colorsizes.rows[0][8]).toBe('1');
 });
 it('상품 설명이 비어 있거나 옛 저장 데이터에 다른 주의사항 값이 있어도 고정 문구는 항상 적용',()=>{
  const old={...draft(''),purchaseNotice:'다른 문구',comment:'다른 문구'};const record=item(buildDraftCsv(old,brands));expect(record['色サイズ補足']).toBe(requested);expect(record['商品コメント']).toBe('');
 });
 it('이전에 담아 둔 5개 일괄 상품도 각각의 설명과 같은 고정 문구를 분리하여 생성',()=>{
  // Legacy entries contain only a draft; exporting does not need to rewrite stored workspaces.
  const entries=Array.from({length:5},(_,i)=>({id:'legacy-'+i,draft:draft('商品 '+(i+1)+' の説明',i+1),included:true} as BatchEntry));
  const result=buildBatchCsv(entries,brands);expect(result.errors).toEqual([]);expect(result.items.rows).toHaveLength(5);
  entries.forEach((entry,i)=>{expect(item(result,i)['商品コメント']).toBe(entry.draft.description);expect(item(result,i)['色サイズ補足']).toBe(requested);});
 });
 it('ZIP에서도 두 텍스트의 줄바꿈·따옴표·일본어와 BOM을 보존',()=>{
  const files=unzipSync(csvZip(buildDraftCsv(draft('素材,"スエード"\nブラック'),brands))),csv=strFromU8(files['items.csv']);expect([...files['items.csv'].slice(0,3)]).toEqual([239,187,191]);expect(csv).toContain('"色サイズ補足"');expect(csv).toContain(requested.replace(/\n/g,'\r\n'));expect(csv).toContain('"素材,""スエード""\r\nブラック"');
 });
 it('반각 3000·전각 1500 경계와 혼합 텍스트를 검사하고 초과 설명을 잘라내지 않음',()=>{
  expect(buymaTextLength('ABCあｱ\r\n')).toBe(7);expect(SIZE_SUPPLEMENT_LIMIT).toBe(2000);expect(buymaTextLength(FIXED_PURCHASE_NOTICE)).toBeLessThanOrEqual(SIZE_SUPPLEMENT_LIMIT);expect(PRODUCT_COMMENT_LIMIT).toBe(3000);
  for(const description of ['a'.repeat(3000),'あ'.repeat(1500),'a'.repeat(1000)+'あ'.repeat(1000)])expect(buildDraftCsv(draft(description),brands).errors).toEqual([]);
  for(const description of ['a'.repeat(3001),'あ'.repeat(1501)]){const result=buildDraftCsv(draft(description),brands);expect(result.errors.join()).toContain('3,000');expect(item(result)['商品コメント']).toBe(description);expect(()=>csvZip(result)).toThrow();}
 });
 it('복사 버튼도 두 BUYMA 입력칸을 구분하고 고정 주의사항을 별도로 복사',()=>{
  expect(registrationCopyText('notice','title','body','')).toBe(requested);expect(registrationCopyText('body','title','body','')).toBe('body');const all=registrationCopyText('all','title','body','S：21,000円');expect(all).toContain('【商品コメント】\nbody');expect(all).toContain('【色・サイズ補足情報】\n'+requested);
 });
});
