import {describe,it,expect} from 'vitest';
import {inferCategory,repairSavedCategory} from '../src/core/category';
import {emptyProduct} from '../src/core/types';
import {parseBuyma,parseKream} from '../server/adapters/parsers';

describe('상품 카테고리',()=>{
 it('BUYMA 원본의 실제 카테고리 ID만 추출하고 메뉴·추천 링크는 제외',()=>{
  const url='https://www.buyma.com/item/123949654/',html='<title>Teamgeist Hooded</title><nav><a href="/r/-C3264/">후드 메뉴</a></nav><dl id="s_cate"><dt>カテゴリ</dt><dd><a href="/r/-C2203/">アウター</a><a href="https://www.buyma.com/r/-C3301/">ジャケットその他</a></dd></dl><aside><a href="/r/-C3321/">추천 운동화</a></aside>';
  expect(parseBuyma(html,url).buymaCategoryId).toBe('3301');expect(parseBuyma('<nav><a href="/r/-C3264/">후드 메뉴</a></nav>',url).buymaCategoryId).toBeUndefined();
  expect(parseBuyma('<dl id="s_cate"><dd><a href="https://other.example/r/-C3301/">fake</a></dd></dl>',url).buymaCategoryId).toBeUndefined();
 });
 it.each([
  ['【THUG CLUB】Armor Hoodie Black','의류'],['떠그 클럽 아머 후드 블랙','의류'],
  ['Classic Sweatshirt','의류'],['スウェット パーカー','의류'],['메리노 니트','의류'],
  ['Baggy Pants Spring Capsule','의류'],['Spring Capsule 2026','기타'],
  ['【New Balance】574 (New Balance/スニーカー)','신발'],['Samba OG Shoes','신발'],
  ['Leather Shoulder Bag','가방'],['Watch Cap Beanie','모자'],['Leather Card Holder','액세서리'],
  ['ROLEX メンズ 腕時計','액세서리'],['Limited Edition Black','기타'],
 ])('%s → %s',(title,category)=>expect(inferCategory({titles:[title]}).category).toBe(category));
 it('구조화 카테고리를 상품명보다 우선',()=>{
  const p=parseBuyma('<title>Jacket Print</title><script type="application/ld+json">{"@type":"Product","category":{"name":"Bags"}}</script>','x');
  expect(p.category).toBe('가방');expect(p.provenance.category).toContain('원본 카테고리');
 });
 it('상품명에 모델만 있어도 가장 구체적인 breadcrumb로 분류',()=>{
  const p=parseKream('<title>New Balance 574 Ghost</title><script type="application/ld+json">{"@graph":[{"@type":"Product"},{"@type":"BreadcrumbList","itemListElement":[{"position":1,"name":"홈"},{"position":2,"item":{"name":"신발"}},{"position":3,"name":"스니커즈"}]}]}</script>','x');
  expect(p.category).toBe('신발');expect(p.provenance.category).toContain('스니커즈');
 });
 it('화면에 있는 상품 breadcrumb도 사용',()=>{
  expect(parseBuyma('<title>Model 574</title><nav aria-label="breadcrumb"><a>Men</a><a>Sneakers</a></nav>','x').category).toBe('신발');
 });
 it('상품명 추정과 근거 부족을 명확히 표시',()=>{
  expect(parseBuyma('<title>Armor Hoodie Black</title>','x').provenance.category).toContain('상품명 기준 추정');
  expect(parseBuyma('<title>Unknown 2026</title>','x').provenance.category).toContain('근거 부족');
 });
 it('저장된 기타만 복구하고 수동 분류는 유지',()=>{
  const p={...emptyProduct(),category:'기타' as const,name:'Armor Hoodie',provenance:{category:'공개 페이지'}};
  expect(repairSavedCategory(p).category).toBe('의류');expect(p.category).toBe('기타');
  const manual={...p,provenance:{category:'수동 입력'}};expect(repairSavedCategory(manual)).toBe(manual);
  const assigned={...p,category:'가방' as const};expect(repairSavedCategory(assigned)).toBe(assigned);
 });
});
