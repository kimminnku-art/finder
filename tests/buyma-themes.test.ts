import {describe,it,expect} from 'vitest';
import {strFromU8,unzipSync} from 'fflate';
import {buymaThemes,buymaThemeSource,themeLabel,searchBuymaThemes,isBuymaThemeId} from '../src/core/buyma-themes';
import {buildDraftCsv,csvZip,type DraftCsvInput} from '../src/core/buyma-csv';
import {buildBatchCsv} from '../src/core/batch-listing';
import {entryFor} from './helpers/batch-entry';
import {FIXED_NOTICE_IMAGE_URL} from '../src/core/buyma-defaults';
const input=(themeId?:string,id='PF-THEME'):DraftCsvInput=>({title:'商品名',description:'商品の説明',sizes:[{size:'ONE SIZE',sale:30000}],basePriceJpy:30000,settings:{managementNumber:id,brandId:'0',brandName:'Brand',categoryId:'3341',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000',themeId}});
const zipText=(result:ReturnType<typeof buildDraftCsv>)=>strFromU8(unzipSync(csvZip(result))['items.csv']);
const field=(result:ReturnType<typeof buildDraftCsv>,name:string,row=0)=>result.items.rows[row][result.items.headers.indexOf(name)];

describe('BUYMA 공식 테마 코드',()=>{
 it('모든 테마를 한글로 표시하고 한글 이름으로 검색하며 CSV에는 ID만 출력',()=>{
  for(const theme of buymaThemes){expect(themeLabel(theme.id)).toMatch(/[가-힣]/);expect(searchBuymaThemes(themeLabel(theme.id)).map(t=>t.id)).toContain(theme.id);}
  expect(themeLabel('57')).toBe('주목받는 콜라보 상품');expect(themeLabel('198')).toBe('포켓몬');
  const result=buildDraftCsv(input('57'),[]);expect(field(result,'テーマ')).toBe('57');expect(zipText(result)).not.toContain('주목받는 콜라보 상품');
 });
 it('사용자가 제공한 ID표의 51개 일본어 이름과 출처를 보존',()=>{
  expect(buymaThemes).toHaveLength(51);expect(new Set(buymaThemes.map(t=>t.id)).size).toBe(51);
  expect(buymaThemes.find(t=>t.id==='0')?.name).toBe('指定なし');expect(buymaThemes.find(t=>t.id==='57')?.name).toBe('注目のコラボアイテム！');expect(buymaThemes.find(t=>t.id==='184')?.name).toBe('韓国ファッション');expect(buymaThemes.find(t=>t.id==='198')?.name).toBe('Pokemon(ポケモン)');
  expect(buymaThemeSource).toMatchObject({source:'BUYMA ID表 / buyma_id_list.zip / themes.csv',importedAt:'2026-11-08',extractedAt:'2026-11-20',sha256:'50de120114752133006d622da9cf9ef4effcf0b2c20d3fbc0d8e123436a7dbe8'});
 });
 it('ID, 일본어·영문 이름, 한국어 별칭으로 찾음',()=>{
  for(const query of ['198','ポケモン','POKEMON','포켓몬'])expect(searchBuymaThemes(query).map(t=>t.id)).toContain('198');
  expect(searchBuymaThemes('콜라보').map(t=>t.id)).toContain('57');expect(searchBuymaThemes('한국패션').map(t=>t.id)).toContain('184');expect(searchBuymaThemes('')).toEqual(buymaThemes);expect(searchBuymaThemes('없는테마')).toEqual([]);
 });
 it('구버전 미지정·빈값·0은 유효하고 표에 없는 값은 거부',()=>{
  for(const id of [undefined,'','0','57','198'])expect(isBuymaThemeId(id)).toBe(true);
  for(const id of [null,198,'0198','198.0',' 198 ','999999','=198','198_57'])expect(isBuymaThemeId(id)).toBe(false);
  expect(themeLabel()).toBe('지정 없음');expect(themeLabel('')).toBe('지정 없음');expect(themeLabel('999999')).toBe('알 수 없는 테마');
 });
 it.each([undefined,'','0','57','198'])('개별 CSV의 テーマ 값을 보존: %s',id=>{
  const r=buildDraftCsv(input(id),[]);expect(r.errors).toEqual([]);expect(field(r,'テーマ')).toBe(id??'');expect(field(r,'単価')).toBe('30000');expect(field(r,'商品イメージ1')).toBe(FIXED_NOTICE_IMAGE_URL);expect(r.items.rows[0]).toHaveLength(r.items.headers.length);expect(zipText(r)).toContain('"テーマ","買付先名1","買付先URL1","商品イメージ1"');
 });
 it('공개 출품에도 테마를 넣고 오류 목록을 지운 결과도 ZIP 직전 재검증',()=>{
  const d=input('198');d.settings.listingMode='publish';const r=buildDraftCsv(d,[]);expect(r.errors).toEqual([]);expect(field(r,'コントロール')).toBe('公開');expect(zipText(r)).toContain('"198"');
  for(const mode of ['draft','publish'] as const){const bad=input('999999');bad.settings.listingMode=mode;const result=buildDraftCsv(bad,[]);expect(result.errors.join()).toContain('테마');result.errors=[];expect(()=>csvZip(result)).toThrow('테마');}
 });
 it('테마 항목이 없던 구버전 결과는 임의로 채우지 않고 내려받음',()=>{
  const r=buildDraftCsv(input(),[]),index=r.items.headers.indexOf('テーマ');r.items.headers=r.items.headers.filter((_,i)=>i!==index);r.items.rows=r.items.rows.map(row=>row.filter((_,i)=>i!==index));expect(zipText(r)).not.toContain('"テーマ"');
 });
 it('테마와 사진 수가 다른 상품·구버전 상품을 한 ZIP에 정확히 정렬',()=>{
  const drafts=[input('57','PF-A'),input('198','PF-B'),input(undefined,'PF-C')];drafts[0].imageUrls=['https://images.example.com/first.jpg','https://images.example.com/second.png'];drafts[1].settings.listingMode='publish';
  const entries=drafts.map((draft,i)=>entryFor(draft,String(i))),r=buildBatchCsv(entries,[]);expect(r.errors).toEqual([]);expect(r.items.rows.every(row=>row.length===r.items.headers.length)).toBe(true);
  expect(r.items.rows.map((_,i)=>field(r,'テーマ',i))).toEqual(['57','198','']);expect(r.items.rows.map((_,i)=>field(r,'コントロール',i))).toEqual(['下書き','公開','下書き']);
  expect(field(r,'商品イメージ1',0)).toBe('https://images.example.com/first.jpg');expect(field(r,'商品イメージ3',0)).toBe(FIXED_NOTICE_IMAGE_URL);expect(field(r,'商品イメージ1',2)).toBe(FIXED_NOTICE_IMAGE_URL);expect(field(r,'商品イメージ2',2)).toBe('');expect(zipText(r)).toContain('"57","","","https://images.example.com/first.jpg"');
 });
});
