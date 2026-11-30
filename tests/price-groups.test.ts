import {describe,it,expect} from 'vitest';
import {recommendPriceGroups,movePriceGroupSize,reconcilePriceGroups,validatePriceGroups,priceGroupDrafts,priceGroupOptions,validPriceGroups,type PriceGroup} from '../src/core/price-groups';
import {listingPricingDefaults} from '../src/core/listing-pricing';
import {defaults} from '../src/core/calculations';
import {saleDefaults} from '../src/core/sales';
import type {RegistrationCosts} from '../src/core/registration';
import type {Price} from '../src/core/types';
import {buildDraftCsv,resolveCsvListing,type DraftCsvInput} from '../src/core/buyma-csv';
const row=(size:string,stock=false):Price=>({size,amount:100000,kind:'instant-buy',source:'manual',sourceUrl:'',observedAt:null,note:'',...(stock?{availability:'out-of-stock' as const}:{})});
const costs=(prices:Record<string,number|null>):RegistrationCosts=>({costs:defaults,premium:false,fast:false,extra:0,shippingKrw:10000,rate:900,settings:{...saleDefaults,mode:'price'},prices});
const options=listingPricingDefaults();
const fixture=()=>{const names=['XS','S','M','L','XL','XXL'],values=[40000,42000,44000,60000,62000,90000],rows=names.map(name=>row(name)),p=costs(Object.fromEntries(names.map((name,index)=>[name,values[index]])));let n=0;return {rows,p,groups:recommendPriceGroups(rows,p,options,[],()=>`g${++n}`)};};
const draft=(rows:Price[],p:RegistrationCosts):DraftCsvInput=>({title:'商品名',description:'説明',sizes:rows.map(row=>({size:row.size,sale:p.prices[row.size]??0,referenceSizeId:'R-'+row.size,...(row.availability==='out-of-stock'?{availability:'out-of-stock' as const}:{})})),basePriceJpy:40000,pricingOptions:options,settings:{managementNumber:'SOURCE',brandId:'1',brandName:'Brand',categoryId:'1',colorName:'黒',colorId:'1',purchaseArea:'KR',purchaseCity:'000',shippingArea:'KR',shippingCity:'000',listingMode:'auto'}});
describe('가격대별 묶음 편집',()=>{
 it('가격 간격으로 추천하며 묶음마다 기존 절반미만 계산을 사용한다',()=>{
  const {groups,rows,p}=fixture();expect(groups.map(g=>g.sizes)).toEqual([['XS','S','M'],['L','XL'],['XXL']]);
  expect(groups.map(g=>g.basePriceJpy)).toEqual([40000,60000,90000]);
  expect(validatePriceGroups(groups,rows,p,options).errors).toEqual([]);
 });
 it('가격차이가 문턱과 같을 때는 분리하지 않고 넘어갈 때만 나눈다',()=>{
  let n=0;const rows=[row('1'),row('2'),row('3')],p=costs({'1':10000,'2':15000,'3':20001});
  expect(recommendPriceGroups(rows,p,options,[],()=>String(++n)).map(g=>g.sizes)).toEqual([['1','2'],['3']]);
 });
 it('품절은 첫 그룹에 보존하고 제외/미확인 가격은 추천에서 구분한다',()=>{
  const rows=[row('S'),row('M',true),row('L'),row('XL')],p=costs({S:40000,M:999999,L:60000,XL:null});
  const groups=recommendPriceGroups(rows,p,options,['L'],()=> 'g');expect(groups[0].sizes).toEqual(['S','M']);
  const check=validatePriceGroups(groups,rows,p,options,['L']);expect(check.unassigned.map(row=>row.size)).toEqual(['XL']);
  expect(check.errors.join(' ')).toContain('XL');
 });
 it('명시적으로 체크 해제한 품절 사이즈는 추천·저장한 묶음에 포함하지 않는다',()=>{
  const rows=[row('S'),row('M',true),row('L',true)],p=costs({S:40000});
  const excluded=['M'],groups=recommendPriceGroups(rows,p,options,excluded,()=> 'g');
  expect(groups.map(g=>g.sizes)).toEqual([['S','L']]);
  expect(priceGroupDrafts(groups,rows,p,options,excluded,draft(rows,p))[0].draft.sizes.map(s=>s.size)).toEqual(['S','L']);
 });
 it('사이즈 이동 시 기존 그룹에서 제거하며 중복이나 원본 변경이 없다',()=>{
  const {groups}=fixture(),before=JSON.stringify(groups),moved=movePriceGroupSize(groups,'M','g2');
  expect(moved[0].sizes).toEqual(['XS','S']);expect(moved[1].sizes).toEqual(['L','XL','M']);expect(JSON.stringify(groups)).toBe(before);
  expect(movePriceGroupSize(moved,'M','').flatMap(g=>g.sizes)).not.toContain('M');
  expect(()=>movePriceGroupSize(groups,'M','bad')).toThrow('묶음');
 });
 it('현재 선택 변경은 수동 기본가를 유지하고 새 사이즈를 임의 배정하지 않는다',()=>{
  const {groups}=fixture();groups[0].basePriceJpy=45678;
  const next=reconcilePriceGroups(groups,['XS','S','NEW']);expect(next[0].basePriceJpy).toBe(45678);expect(next.flatMap(g=>g.sizes)).toEqual(['XS','S']);expect(groups[0].sizes).toContain('M');
 });
 it('중복·누락·빈묶음·무효기본가·품절전용을 거부한다',()=>{
  const {rows,p,groups}=fixture();const bad=[...groups,{id:'g4',label:'추가',basePriceJpy:0,sizes:['S','UNKNOWN']},{id:'g5',label:'빈',basePriceJpy:null,sizes:[]}];
  const errors=validatePriceGroups(bad,rows,p,options).errors.join(' ');expect(errors).toContain('중복');expect(errors).toContain('현재 선택');expect(errors).toContain('기본가');expect(errors).toContain('빈 묶음');
  expect(validatePriceGroups([{id:'g',label:'품절',sizes:['S'],basePriceJpy:10000}],[row('S',true)],costs({S:null}),options).errors.join(' ')).toContain('구매 가능한');
 });
 it('CSV를 정확히 분할하고 참조사이즈·설명·규칙을 보존하며 초과추가금 묶음만 초안으로 만든다',()=>{
  const {rows,p,groups}=fixture(),original=draft(rows,p);groups[0].basePriceJpy=10000;
  const result=priceGroupDrafts(groups,rows,p,options,[],original);
  expect(result[0].draft.settings.listingMode).toBe('draft');expect(result[1].draft.settings.listingMode).toBe('auto');
  expect(result.map(g=>g.draft.sizes.map(row=>row.size))).toEqual([['XS','S','M'],['L','XL'],['XXL']]);
  expect(result[0].draft.sizes[0].referenceSizeId).toBe('R-XS');expect(result[0].draft.description).toBe('説明');
  expect(original.settings.listingMode).toBe('auto');expect(original.sizes).toHaveLength(6);
 });
 it('수동 추가금 입력은 분석가가 없어도 배정 후 허용하지만 가격이 모두 없으면 추천하지 않는다',()=>{
  const rows=[row('S')],p=costs({S:null}),rules={...options,overrides:{S:'manual' as const},manualExtras:{S:0}},groups:PriceGroup[]=[{id:'g',label:'수동',sizes:['S'],basePriceJpy:10000}];
  expect(recommendPriceGroups(rows,p,rules)).toEqual([]);expect(validatePriceGroups(groups,rows,p,rules).errors).toEqual([]);expect(validatePriceGroups(groups,rows,p,options).errors.join(' ')).toContain('분석 판매가');
 });
 it('변경된 CSV 사이즈와 잘못된 저장 자료를 조용히 받아들이지 않는다',()=>{
  const {rows,p,groups}=fixture(),input=draft(rows,p);input.sizes.pop();expect(()=>priceGroupDrafts(groups,rows,p,options,[],input)).toThrow('CSV 사이즈');
  expect(validPriceGroups(groups)).toBe(true);expect(validPriceGroups([{...groups[0],basePriceJpy:NaN}])).toBe(false);expect(validPriceGroups([groups[0],groups[0]])).toBe(false);
 });
 it('구형 묶음은 기존 규칙을 상속하고 저장한 묶음 설정은 독립적으로 복원한다',()=>{
  const legacy:PriceGroup={id:'legacy',label:'기존',sizes:['S'],basePriceJpy:10000};
  const inherited={...options,overrides:{S:'manual' as const,L:'waive' as const},manualExtras:{S:1500,L:0}};
  expect(priceGroupOptions(legacy,inherited)).toMatchObject({overrides:{S:'manual'},manualExtras:{S:1500}});
  const saved={...legacy,pricingOptions:priceGroupOptions(legacy,inherited)};
  const restored=JSON.parse(JSON.stringify([saved]));expect(validPriceGroups(restored)).toBe(true);
  expect(priceGroupOptions(restored[0],options).manualExtras).toEqual({S:1500});
  const edited=priceGroupOptions(saved,options);edited.manualExtras!.S=9000;
  expect(saved.pricingOptions.manualExtras!.S).toBe(1500);expect(inherited.manualExtras.S).toBe(1500);
  expect(validPriceGroups([{...saved,pricingOptions:{...saved.pricingOptions,manualExtras:{S:-1}}}])).toBe(false);
 });
 it('묶음 사이 이동에 수동 금액을 동반하고 대상 묶음의 공통 규칙과 다른 사이즈는 보존한다',()=>{
  const {groups}=fixture();groups[0].pricingOptions={...options,overrides:{M:'manual'},manualExtras:{M:1500}};
  groups[1].pricingOptions={...options,roundTo:1,waiveSmallExtra:false,overrides:{L:'manual'},manualExtras:{L:0}};
  const before=JSON.stringify(groups),moved=movePriceGroupSize(groups,'M','g2',options);
  expect(moved[0].pricingOptions?.overrides).toEqual({});expect(moved[0].pricingOptions?.manualExtras).toEqual({});
  expect(moved[1].pricingOptions).toMatchObject({roundTo:1,waiveSmallExtra:false,overrides:{L:'manual',M:'manual'},manualExtras:{L:0,M:1500}});
  expect(JSON.stringify(groups)).toBe(before);expect(movePriceGroupSize(moved,'M','g2',options)).toBe(moved);
  const removed=movePriceGroupSize(moved,'M','',options);expect(removed.flatMap(group=>group.sizes)).not.toContain('M');expect(removed[1].pricingOptions?.manualExtras).toEqual({L:0});
 });
 it('미지정 임시보관 설정으로 다시 배정하고 사라진 사이즈 설정은 정리한다',()=>{
  const {groups}=fixture(),without=movePriceGroupSize(groups,'M','',options);
  const pending={...options,overrides:{M:'manual' as const},manualExtras:{M:0}};
  const assigned=movePriceGroupSize(without,'M','g2',pending);
  expect(assigned[1].pricingOptions?.overrides.M).toBe('manual');expect(assigned[1].pricingOptions?.manualExtras?.M).toBe(0);
  const next=reconcilePriceGroups(assigned,['XS','S','L','XL','XXL']);
  expect(next[1].pricingOptions?.overrides.M).toBeUndefined();expect(next[1].pricingOptions?.manualExtras?.M).toBeUndefined();
 });
 it('묶음별 수동 추가금은 CSV 사이즈명·배송 ID에 그대로 반영하고 품절은 0을 유지한다',()=>{
  const {groups,rows,p}=fixture();rows.push(row('XXXL',true));groups[0].sizes.push('XXXL');
  groups[0].pricingOptions={...options,overrides:{XS:'manual',S:'manual',M:'manual'},manualExtras:{XS:1500,S:0,M:0}};
  groups[1].pricingOptions={...options,overrides:{L:'manual',XL:'manual'},manualExtras:{L:4000,XL:0}};
  const input=draft(rows,p);input.settings={...input.settings,brandId:'105',brandName:'',categoryId:'3301',colorId:'2',purchaseArea:'2002003',shippingArea:'2002003'};
  input.sizes=input.sizes.map(({referenceSizeId,...size})=>size);
  const output=priceGroupDrafts(groups,rows,p,options,[],input),csv=output.map(group=>buildDraftCsv(group.draft,[['105','adidas',false]]));
  expect(csv.map(value=>value.errors)).toEqual([[],[],[]]);
  expect(csv[0].colorsizes.rows.map(row=>row[3])).toEqual(['XS +1500円 割引相談可','S 割引相談可','M 割引相談可','XXXL']);
  expect(csv[0].colorsizes.rows.at(-1)?.[8]).toBe('0');expect(csv[1].colorsizes.rows.map(row=>row[3])).toEqual(['L +4000円 割引相談可','XL 割引相談可']);
  expect(resolveCsvListing(output[0].draft).delivery.ids).toContain('1090381');expect(resolveCsvListing(output[1].draft).delivery.ids).toContain('1105433');
  expect(output[1].draft.settings.listingMode).toBe('draft');
  expect(output[0].draft.pricingOptions?.manualExtras).toEqual({XS:1500,S:0,M:0});expect(output[2].draft.pricingOptions?.manualExtras).toBeUndefined();
  expect(input.pricingOptions).toEqual(options);
 });
 it('묶음 자체의 수동 금액으로 미확인 분석가를 보완하고 없는 배송금액은 초안으로 처리한다',()=>{
  const rows=[row('S')],p=costs({S:null}),groups:PriceGroup[]=[{id:'custom',label:'수동',sizes:['S'],basePriceJpy:12345,pricingOptions:{...options,roundTo:1,overrides:{S:'manual'},manualExtras:{S:3333}}}];
  expect(validatePriceGroups(groups,rows,p,options).errors).toEqual([]);
  const output=priceGroupDrafts(groups,rows,p,options,[],draft(rows,p))[0].draft,resolved=resolveCsvListing(output);
  expect(output.basePriceJpy).toBe(12345);expect(resolved.delivery.missingAmounts).toContain(3333);expect(resolved.mode).toBe('draft');
 });
});
