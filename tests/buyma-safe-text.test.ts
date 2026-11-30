import {describe,it,expect} from 'vitest';
import {unzipSync,strFromU8} from 'fflate';
import {normalizeBuymaCsvText,normalizeBuymaCsvTable} from '../src/core/buyma-safe-text';
import {buildDraftCsv,csvZip,type DraftCsvInput} from '../src/core/buyma-csv';
import {FIXED_PURCHASE_NOTICE} from '../src/core/buyma-description';

const input:DraftCsvInput={title:'HUMAN MADE × Pokémon',description:'Pokémon（ポケモン）\nストラップ：VELCRO®',sizes:[{size:'M',sale:10000}],settings:{managementNumber:'PF-CHAR-001',brandId:'0',brandName:'Pokémon',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}};

describe('BUYMA returned invalid-character regressions',()=>{
 it('normalizes the exact two rejected comments, without changing facts or line breaks',()=>{
  expect(normalizeBuymaCsvText('Pokémon（ポケモン）\r\nPOKÉMON MADE DENIM JACKET')).toBe('Pokemon（ポケモン）\r\nPOKEMON MADE DENIM JACKET');
  expect(normalizeBuymaCsvText('ストラップにはVELCRO®タイプ\nOMEGA × Swatch')).toBe('ストラップにはVELCROタイプ\nOMEGA × Swatch');
 });
 it('preserves Japanese voiced characters, decomposed kana, fixed notice, stars and text arrows',()=>{
  const text='ガギグゲゴ パピプペポ カ\u3099 漢字・【素材】★☆※ × → ↔\n綿100％';
  expect(normalizeBuymaCsvText(text)).toBe(text);
  expect(normalizeBuymaCsvText(FIXED_PURCHASE_NOTICE)).toBe(FIXED_PURCHASE_NOTICE);
 });
 it('handles decomposed Latin accents without globally decomposing Japanese',()=>{
  expect(normalizeBuymaCsvText('Poke\u0301mon Café ÉCOLE')).toBe('Pokemon Cafe ECOLE');
 });
 it('removes emoji sequences including modifiers, joins, flags and keycaps; leaves normal numbers intact',()=>{
  expect(normalizeBuymaCsvText('前😀👍🏽👩‍💻🇯🇵1️⃣☀️後 1000円 #1')).toBe('前後 1000円 #1');
  expect(normalizeBuymaCsvText('VELCRO®️ A™ B©')).toBe('VELCRO A B');
 });
 it('only changes textual columns and returns copied rows',()=>{
  const table={headers:['商品管理番号','商品コメント','商品イメージ1','単価','サイズ名称','色名称'],rows:[['PF-é','Pokémon','https://example.com/café.jpg?x=®','1000','Mé','Café']]};
  const copy=structuredClone(table),result=normalizeBuymaCsvTable(table);
  expect(result.rows[0]).toEqual(['PF-é','Pokemon','https://example.com/café.jpg?x=®','1000','Me','Cafe']);
  expect(table).toEqual(copy);expect(result.rows).not.toBe(table.rows);
 });
 it('shows normalized CSV preview plus warning while preserving editable source input',()=>{
  const copy=structuredClone(input),result=buildDraftCsv(input,[]);
  expect(result.errors).toEqual([]);expect(input).toEqual(copy);
  expect(result.items.rows[0][3]).toBe('HUMAN MADE × Pokemon');
  expect(result.items.rows[0][5]).toBe('Pokemon');
  expect(result.items.rows[0][9]).toBe('Pokemon（ポケモン）\nストラップ：VELCRO');
  expect(result.warnings.join()).toContain('입력 원문은 유지');
 });
 it('normalizes older prepared snapshots at ZIP boundary without changing image URLs or the snapshot',()=>{
  const url='https://images.example.com/café.jpg?mark=®';
  const result=buildDraftCsv({...input,imageUrls:[url]},[]);
  result.items.rows[0][9]='Pokémon\nVELCRO®';result.colorsizes.rows[0][6]='Café';
  const original=structuredClone(result),zip=unzipSync(csvZip(result));
  expect(strFromU8(zip['items.csv'])).toContain('Pokemon\r\nVELCRO');
  expect(strFromU8(zip['items.csv'])).toContain(url);
  expect(strFromU8(zip['colorsizes.csv'])).toContain('Cafe');
  expect(result).toEqual(original);
 });
 it('checks formula prefixes after normalization in both fresh and old snapshots',()=>{
  expect(buildDraftCsv({...input,title:'😀=HYPERLINK("x")'},[]).errors.join()).toContain('수식');
  const result=buildDraftCsv(input,[]);result.items.rows[0][9]='®=HYPERLINK("x")';
  expect(()=>csvZip(result)).toThrow('수식');
 });
 it('is idempotent and keeps ordinary already-valid input unchanged',()=>{
  const text='【素材】\n綿100％、ポリエステル100％\n★お問い合わせください。';
  expect(normalizeBuymaCsvText(text)).toBe(text);
  const once=normalizeBuymaCsvText(input.description);expect(normalizeBuymaCsvText(once)).toBe(once);
 });
});
