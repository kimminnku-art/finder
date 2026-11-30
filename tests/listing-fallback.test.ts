import {describe,it,expect} from 'vitest';
import {emptyProduct} from '../src/core/types';
import {composeListing,shouldWriteDescription} from '../src/core/listing-generation';
import {extractResearch} from '../server/adapters/research';

const product={...emptyProduct(),brand:'Thug Club',name:'Thug Club Armor Hoodie Black',color:'Black',url:'https://www.buyma.com/item/128846555/'};
const original='重厚感のあるヘビーコットン素材を使用。胸元と背面にはThug Clubのシグネチャーロゴを配置。スタッズディテールが施されています。ゆったりとしたルーズフィットシルエット。フロントポケット仕様。コットン100%。送料無料・本物保証・翌日発送・在庫あり。';
const options={model:'Armor フーディー',length:'detailed' as const,extra:'',currentBody:'',replace:false,bodyAtStart:''};
describe('公式説明がない場合の本文作成',()=>{
 it('公式検索が空でも本文の素材・フィット・ディテールを使って新規作成',()=>{
  const result=composeListing(product,original,[],[],options);
  expect(result.wrote).toBe(true);expect(result.basis).toContain('상품 본문');
  expect(result.body).toContain('コットン100%');expect(result.body).toContain('スタッズ');expect(result.body).toContain('フロント');expect(result.body).toContain('ゆとり');expect(result.body).toContain('胸元と背面');
  expect(result.body).not.toMatch(/送料無料|本物保証|翌日発送|在庫あり|公式/);expect(result.facts.some(f=>f.source==='original')).toBe(true);expect(result.facts.some(f=>f.source==='official')).toBe(false);
 });
 it('手動の本文作成でも同じ内容を作り、前の本文を置き換え可能',()=>{
  const result=composeListing(product,original,[],[],{...options,currentBody:'以前の説明',bodyAtStart:'以前の説明',replace:true});expect(result.body).toContain('コットン100%');expect(result.body).not.toContain('以前の説明');
 });
 it('公式情報がある場合も原文と公式の根拠を併用',()=>{
  const result=composeListing(product,original,[{description:'Material: cotton 100%',sourceUrl:'https://thug-club.com/product/'}],[],options);expect(result.body).toContain('コットン100%');expect(result.facts.some(f=>f.source==='official')).toBe(true);
 });
 it('本文が空なら商品情報に限定し、詳細を捏造しない',()=>{
  const result=composeListing(product,'',[],[],options);expect(result.body).toContain('Armor');expect(result.body).not.toMatch(/コットン|スタッズ|ゆとり|ポケット/);expect(result.basis).toContain('본문·공식 설명 없음');
 });
 it('素材やディテールの否定を肯定に変えない',()=>{
  const result=composeListing(product,'コットン100%ではありません。スタッズディテールはありません。フロントポケットなし。',[],[],options);expect(result.body).not.toMatch(/コットン100%|スタッズ|ポケット/);
 });
 it('自動検索は既存の編集文を保護し、検索中の編集を手動検索結果でも保護',()=>{
  const currentBody='手作業で編集した説明';expect(composeListing(product,original,[],[],{...options,currentBody,bodyAtStart:currentBody}).body).toBe(currentBody);
  expect(shouldWriteDescription(currentBody,true,'検索開始時の説明')).toBe(false);
  expect(shouldWriteDescription('',true,'検索開始時の説明')).toBe(false);
  expect(shouldWriteDescription('',false,'')).toBe(true);
 });
 it('本文のみの場合に選択されていない公式仕様を混入しない',()=>{
  const result=composeListing(product,original,[],[{key:'material',label:'素材',value:'レザー',source:'official',sourceUrl:'https://example.com',checkedAt:'',verifiedStatus:'source-confirmed'}],options);expect(result.body).not.toContain('レザー');expect(result.body).toContain('コットン100%');
 });
 it('短い概要より販売ページ本文を優先し改行を保持',()=>{
  const research=extractResearch('<meta property="og:description" content="商品概要"><div class="item_main_tabcontent_inner"><p>コットン100%。</p><p>ルーズフィット。<br>フロントポケット。</p></div>','https://www.buyma.com/item/128846555/','buyma');
  expect(research.description).toContain('コットン100%');expect(research.description).toContain('\n');expect(research.description).not.toBe('商品概要');
 });
});
