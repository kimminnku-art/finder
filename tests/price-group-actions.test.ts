import {describe,it,expect} from 'vitest';
import {copyGroupOptions,rememberGroupSizes,moveGroupSizes,treatGroupSizes} from '../src/core/price-group-actions';
import {listingPricingDefaults,type ListingPricingOptions} from '../src/core/listing-pricing';
import type {PriceGroup} from '../src/core/price-groups';

const options=():ListingPricingOptions=>({...listingPricingDefaults(),overrides:{LEGACY:'manual'},manualExtras:{LEGACY:1234},discountOverrides:{LEGACY:'show'}});
const pending=():ListingPricingOptions=>({...listingPricingDefaults(),overrides:{U:'manual'},manualExtras:{U:5000},discountOverrides:{U:'hide'}});
function fixture():PriceGroup[]{return [
 {id:'a',label:'A',sizes:['S','M'],basePriceJpy:20000,pricingOptions:{...listingPricingDefaults(),overrides:{S:'manual',M:'waive'},manualExtras:{S:1500},discountOverrides:{S:'hide',M:'show'}}},
 {id:'b',label:'B',sizes:['L'],basePriceJpy:40000,pricingOptions:{...listingPricingDefaults(),overrides:{L:'manual'},manualExtras:{L:0},discountOverrides:{L:'show'}}},
 {id:'c',label:'C',sizes:['XL'],basePriceJpy:60000,pricingOptions:{...listingPricingDefaults(),roundTo:1,autoInquiry:false,waiveSmallExtra:false,overrides:{XL:'inquiry'},discountOverrides:{XL:'auto'}}},
 ];}
function freeze<T>(value:T):T{if(value&&typeof value==='object'){Object.freeze(value);for(const nested of Object.values(value))freeze(nested);}return value;}

describe('여러 사이즈 묶음 작업',()=>{
 it('서로 다른 출처와 미지정의 추가금·할인 선택을 한 번에 옮기며 대상의 기본가·공통 옵션을 유지한다',()=>{
  const groups=freeze(fixture()),fallback=freeze(options()),unassigned=freeze(pending()),before=JSON.stringify({groups,fallback,unassigned});
  const next=moveGroupSizes(groups,['S','L','U'],'c',fallback,unassigned);
  expect(next.groups.map(g=>g.sizes)).toEqual([['M'],[],['XL','S','L','U']]);
  expect(next.groups[2]).toMatchObject({basePriceJpy:60000,pricingOptions:{roundTo:1,autoInquiry:false,waiveSmallExtra:false,overrides:{XL:'inquiry',S:'manual',L:'manual',U:'manual'},manualExtras:{S:1500,L:0,U:5000},discountOverrides:{XL:'auto',S:'hide',L:'show',U:'hide'}}});
  expect(next.groups[0].pricingOptions).toMatchObject({overrides:{M:'waive'},manualExtras:{},discountOverrides:{M:'show'}});
  expect(next.groups[1].pricingOptions).toMatchObject({overrides:{},manualExtras:{},discountOverrides:{}});
  expect(next.unassigned).toMatchObject({overrides:{},manualExtras:{},discountOverrides:{}});
  expect(JSON.stringify({groups,fallback,unassigned})).toBe(before);
 });
 it('없는 대상은 전체 이동을 실패시키고 호출자의 원본과 미지정 설정을 변경하지 않는다',()=>{
  const groups=freeze(fixture()),unassigned=freeze(pending()),before=JSON.stringify({groups,unassigned});
  expect(()=>moveGroupSizes(groups,['S','L','U'],'missing',freeze(options()),unassigned)).toThrow('이동할 묶음');
  expect(JSON.stringify({groups,unassigned})).toBe(before);
 });
 it('중복 선택은 한 번만 이동하고 같은 묶음 항목은 이동하지 않으며 빈 선택도 원본을 보존한다',()=>{
  const groups=fixture(),next=moveGroupSizes(groups,['S','S','L','XL','XL'],'c',options(),pending());
  expect(next.groups[2].sizes).toEqual(['XL','S','L']);expect(next.groups.flatMap(g=>g.sizes)).toHaveLength(4);
  expect(moveGroupSizes(groups,[],'c',options(),pending()).groups).toBe(groups);
  expect(moveGroupSizes(groups,['XL'],'c',options(),pending()).groups).toBe(groups);
 });
 it('여러 묶음에서 미지정으로 보낸 뒤 다른 묶음으로 왕복해도 수동 0엔과 할인 선택을 보존한다',()=>{
  const groups=fixture(),removed=moveGroupSizes(groups,['S','L'],'',options(),pending());
  expect(removed.unassigned).toMatchObject({overrides:{U:'manual',S:'manual',L:'manual'},manualExtras:{U:5000,S:1500,L:0},discountOverrides:{U:'hide',S:'hide',L:'show'}});
  expect(removed.groups.map(g=>g.sizes)).toEqual([['M'],[],['XL']]);
  const returned=moveGroupSizes(removed.groups,['S','L'],'c',options(),removed.unassigned);
  expect(returned.groups[2].pricingOptions).toMatchObject({manualExtras:{S:1500,L:0},discountOverrides:{XL:'auto',S:'hide',L:'show'}});
  expect(returned.unassigned).toMatchObject(pending());
 });
 it('기존 옵션 없는 묶음은 상품 설정을 상속하며 보관했던 명시적 자동은 과거 설정을 지운다',()=>{
  const fallback=options(),legacy:PriceGroup={id:'old',label:'기존',sizes:['LEGACY'],basePriceJpy:25000};
  const next=moveGroupSizes([legacy,...fixture()],['LEGACY'],'c',fallback,pending());
  expect(next.groups[3].pricingOptions).toMatchObject({overrides:{XL:'inquiry',LEGACY:'manual'},manualExtras:{LEGACY:1234},discountOverrides:{XL:'auto',LEGACY:'show'}});
  const auto:PriceGroup={...legacy,pricingOptions:{...listingPricingDefaults(),overrides:{},discountOverrides:{}}};
  const cached=rememberGroupSizes(auto,['LEGACY'],fallback,{...pending(),overrides:{LEGACY:'manual'},manualExtras:{LEGACY:9999},discountOverrides:{LEGACY:'show'}});
  expect(cached).toMatchObject({overrides:{LEGACY:'auto'},manualExtras:{},discountOverrides:{LEGACY:'auto'}});
  const back=moveGroupSizes(fixture(),['LEGACY'],'c',fallback,cached);
  expect(back.groups[2].pricingOptions).toMatchObject({overrides:{XL:'inquiry',LEGACY:'auto'},discountOverrides:{XL:'auto',LEGACY:'auto'}});
  expect(back.groups[2].pricingOptions?.manualExtras?.LEGACY).toBeUndefined();
 });
 it('할인 상담 일괄 변경은 여러 묶음·미지정의 추가금과 다른 사이즈·전역 옵션을 건드리지 않는다',()=>{
  const groups=freeze(fixture()),fallback=freeze(options()),unassigned=freeze(pending());
  const changed=treatGroupSizes(groups,['S','L','U'],fallback,unassigned,{discount:'show'});
  expect(changed.groups[0].pricingOptions).toMatchObject({overrides:{S:'manual',M:'waive'},manualExtras:{S:1500},discountOverrides:{S:'show',M:'show'}});
  expect(changed.groups[1].pricingOptions).toMatchObject({overrides:{L:'manual'},manualExtras:{L:0},discountOverrides:{L:'show'}});
  expect(changed.groups[2]).toBe(groups[2]);expect(changed.unassigned).toMatchObject({overrides:{U:'manual'},manualExtras:{U:5000},discountOverrides:{U:'show'}});
  expect(groups[0].pricingOptions?.discountOverrides?.S).toBe('hide');expect(unassigned.discountOverrides?.U).toBe('hide');expect(fallback).toEqual(options());
 });
 it('추가금 일괄 변경은 할인 선택을 유지하며 면제·자동 복귀는 수동 금액만 제거한다',()=>{
  const first=treatGroupSizes(fixture(),['M','L','U'],options(),pending(),{charge:'manual',amount:0});
  expect(first.groups[0].pricingOptions).toMatchObject({overrides:{S:'manual',M:'manual'},manualExtras:{S:1500,M:0},discountOverrides:{S:'hide',M:'show'}});
  expect(first.unassigned).toMatchObject({manualExtras:{U:0},discountOverrides:{U:'hide'}});
  const waived=treatGroupSizes(first.groups,['M','U'],options(),first.unassigned,{charge:'waive'});
  expect(waived.groups[0].pricingOptions).toMatchObject({overrides:{S:'manual',M:'waive'},manualExtras:{S:1500},discountOverrides:{S:'hide',M:'show'}});
  const automatic=treatGroupSizes(waived.groups,['L'],options(),waived.unassigned,{charge:'auto'});
  expect(automatic.groups[1].pricingOptions).toMatchObject({overrides:{L:'auto'},manualExtras:{},discountOverrides:{L:'show'}});
 });
 it('선택하지 않은 미지정 값은 보존하고 복사한 중첩 설정을 편집해도 원본은 바뀌지 않는다',()=>{
  const source=freeze(pending()),copied=copyGroupOptions(source);copied.overrides.U='waive';copied.manualExtras!.U=99;copied.discountOverrides!.U='show';
  expect(source).toEqual(pending());
  const groups=fixture(),next=treatGroupSizes(groups,['S'],options(),source,{discount:'auto'});
  expect(next.unassigned).toEqual(source);expect(next.unassigned).not.toBe(source);
  expect(rememberGroupSizes(groups[0],['S'],options(),source)).toMatchObject({manualExtras:{U:5000,S:1500},discountOverrides:{U:'hide',S:'hide'}});
 });
});
