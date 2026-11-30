import {describe,it,expect} from 'vitest';
import {strFromU8,unzipSync} from 'fflate';
import {BUYMA_DELIVERY_METHODS,resolveBuymaDelivery} from '../src/core/buyma-delivery';
import {resolveCsvListing,buildDraftCsv,csvZip,type DraftCsvInput} from '../src/core/buyma-csv';
import {listingPricingDefaults} from '../src/core/listing-pricing';
import type {BuymaBrand} from '../src/core/buyma-catalog';
const brands:BuymaBrand[]=[['105','adidas',false]];
const input=(extras=[0,3000,3000]):DraftCsvInput=>({title:'adidas ジャケット',description:'日本語の商品説明。',basePriceJpy:20000,pricingOptions:{...listingPricingDefaults(),autoInquiry:false,waiveSmallExtra:false},sizes:extras.map((extra,i)=>({size:'Size '+i,sale:20000+extra,referenceSizeId:'3'})),settings:{managementNumber:'PF-DELIVERY',brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000',listingMode:'auto'}});
const field=(r:ReturnType<typeof buildDraftCsv>,name:string)=>r.items.rows[0][r.items.headers.indexOf(name)];
describe('사용자 배송방법 연결',()=>{
 it('제공한 36개 ID를 보존하고 추적 가능한 35개 요금을 자동 연결',()=>{
  expect(Object.fromEntries(BUYMA_DELIVERY_METHODS.filter(row=>row.autoSelect!==false).map(row=>[row.amountJpy,row.id]))).toEqual({0:'1089875',1500:'1090381',3000:'1104500',3500:'1090375',4000:'1105433',5000:'1090380',6000:'1105445',7000:'1090376',8000:'1106419',9000:'1104513',10000:'1104514',12000:'1106421',13000:'1105446',14000:'1106417',16000:'1106422',17000:'1106415',18000:'1106632',20000:'1106423',22000:'1105242',29000:'1106418',30000:'1104605',38000:'1106420',39000:'1106212',60000:'1104606',75000:'1106214',80000:'1104607',11000:'1106734',15000:'1106916',19000:'1106917',21000:'1106944',24000:'1107020',25000:'1107328',37000:'1107456',55000:'1107326',85000:'1107449'});
 });
 it('추적 없는 무료 방법을 기본 배송이나 CSV에 자동으로 넣지 않음',()=>{
  expect(BUYMA_DELIVERY_METHODS).toHaveLength(36);expect(new Set(BUYMA_DELIVERY_METHODS.map(row=>row.id)).size).toBe(36);
  expect(BUYMA_DELIVERY_METHODS.find(row=>row.id==='1075120')).toMatchObject({amountJpy:0,autoSelect:false});
  expect(resolveCsvListing(input([0])).delivery.ids).toEqual(['1089875']);
 });
 it.each([[11000,'1106734'],[15000,'1106916'],[19000,'1106917'],[21000,'1106944'],[24000,'1107020'],[25000,'1107328'],[37000,'1107456'],[55000,'1107326'],[85000,'1107449']] as const)('새 추가금 %i엔을 %s로 연결하고 수동 초안은 보존',(amount,id)=>{
  const d=input([0,0,amount]);const r=buildDraftCsv(d,brands);
  expect(r.errors).toEqual([]);expect(field(r,'配送方法')).toBe('1089875_'+id);expect(field(r,'コントロール')).toBe('公開');
  expect(strFromU8(unzipSync(csvZip(r))['items.csv'])).toContain('"1089875_'+id+'"');
  d.settings.listingMode='draft';expect(field(buildDraftCsv(d,brands),'コントロール')).toBe('下書き');
 });
 it('실제 필요한 요금만 무료 기본과 중복 없이 오름차순 연결하고 공개 ZIP에 포함',()=>{
  const d=input([4000,0,3000,4000]),before=structuredClone(d),resolved=resolveCsvListing(d),r=buildDraftCsv(d,brands);
  expect(resolved.mode).toBe('publish');expect(resolved.delivery.ids).toEqual(['1089875','1104500','1105433']);expect(resolved.delivery.requiredCount).toBe(3);
  expect(r.errors).toEqual([]);expect(field(r,'配送方法')).toBe('1089875_1104500_1105433');expect(field(r,'コントロール')).toBe('公開');
  expect(strFromU8(unzipSync(csvZip(r))['items.csv'])).toContain('"1089875_1104500_1105433"');expect(d).toEqual(before);
 });
 it('없는 금액은 인접한 배송비로 대체하지 않고 선택된 공개도 초안 처리',()=>{
  for(const listingMode of ['auto','publish','draft'] as const){
   const d=input([0,23000,5000,26000]);d.settings.listingMode=listingMode;const resolved=resolveCsvListing(d),r=buildDraftCsv(d,brands);
   expect(resolved.mode).toBe('draft');expect(resolved.delivery.missingAmounts).toEqual([23000,26000]);expect(resolved.delivery.ids).toEqual(['1089875','1090380']);
   expect(field(r,'コントロール')).toBe('下書き');expect(r.errors).toEqual([]);expect(r.warnings.join()).toContain('¥23,000');expect(r.warnings.join()).toContain('¥26,000');expect(()=>csvZip(r)).not.toThrow();
   expect(r.colorsizes.rows.map(row=>row[3])).toContain('Size 1 +23000円');
  }
 });
 it('반올림·소액면제·개별면제·문의 규칙 결과를 그대로 사용',()=>{
  const d=input([0,1499,2499,3500,11000]);d.pricingOptions={...listingPricingDefaults(),overrides:{'Size 4':'waive','Size 3':'inquiry'}};
  const r=resolveCsvListing(d);expect(r.delivery.ids).toEqual(['1089875','1105433']);expect(r.delivery.missingAmounts).toEqual([]);expect(r.delivery.inquiryCount).toBe(1);expect(r.mode).toBe('publish');
  const csv=buildDraftCsv(d,brands);expect(csv.colorsizes.rows.map(row=>row[3])).toEqual(['Size 0','Size 1','Size 2','Size 3 お問い合わせ','Size 4']);expect(csv.warnings.join()).toContain('문의 표시');
 });
 it('문의 사이즈에 필요한 배송금액도 누락되면 초안으로 유지',()=>{
  const d=input([0,23000]);d.pricingOptions!.overrides={'Size 1':'inquiry'};expect(resolveCsvListing(d).mode).toBe('draft');expect(resolveCsvListing(d).delivery.missingAmounts).toEqual([23000]);
 });
 it('기존 반올림 없는 저장자료의 1500·3500엔도 정확하게 대응',()=>{
  const d=input([0,1500,3500]);delete d.pricingOptions;expect(resolveCsvListing(d).delivery.ids).toEqual(['1089875','1090381','1090375']);expect(resolveCsvListing(d).mode).toBe('publish');
 });
 it('한도 10개까지 허용하고 초과면 유효한 10개만 넣어 초안 수정 안내',()=>{
  const amounts=BUYMA_DELIVERY_METHODS.slice(0,11).map(row=>row.amountJpy),d=input(amounts);delete d.pricingOptions;
  const resolved=resolveCsvListing(d),csv=buildDraftCsv(d,brands);expect(resolved.delivery.requiredCount).toBe(11);expect(resolved.delivery.ids).toHaveLength(10);expect(resolved.delivery.overflowAmounts).toEqual([10000]);expect(resolved.mode).toBe('draft');expect(field(csv,'配送方法').split('_')).toHaveLength(10);expect(csv.warnings.join()).toContain('10개 한도');expect(()=>csvZip(csv)).not.toThrow();
  d.sizes.pop();expect(resolveCsvListing(d).mode).toBe('publish');expect(resolveCsvListing(d).delivery.ids).toHaveLength(10);
 });
 it('추가금 없는 자동은 공개, 수동 초안·구버전 미지정은 초안 유지',()=>{
  const d=input([0,0]);expect(resolveCsvListing(d).mode).toBe('publish');expect(resolveCsvListing(d).delivery.ids).toEqual(['1089875']);
  d.settings.listingMode='draft';expect(resolveCsvListing(d).mode).toBe('draft');delete d.settings.listingMode;expect(resolveCsvListing(d).mode).toBe('draft');
 });
 it('자동 출품도 기존 공개 필수값 검증을 유지하고 불완전 기본가는 초안',()=>{
  const d=input([0]);d.title='';expect(buildDraftCsv(d,brands).errors.join()).toContain('상품명');
  for(const base of [null,undefined,0,NaN]){const x=input([0]);x.basePriceJpy=base;expect(resolveCsvListing(x).mode).toBe('draft');expect(resolveCsvListing(x).delivery.ready).toBe(false);}
  const empty=input([]);expect(resolveCsvListing(empty).mode).toBe('draft');
 });
 it('한도 산정은 사이즈 수가 아닌 중복 없는 배송방법 수',()=>{
  const r=resolveBuymaDelivery(Array.from({length:30},(_,i)=>({sourceLabel:String(i),extraJpy:3000,inquiry:false})),true);expect(r.ids).toEqual(['1089875','1104500']);expect(r.requiredCount).toBe(2);expect(r.ready).toBe(true);
 });
});
