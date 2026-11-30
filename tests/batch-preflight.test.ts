import {describe,expect,it} from 'vitest';
import {batchEntryResult,type BatchEntry} from '../src/core/batch-listing';
import {inspectBatchListings} from '../src/core/batch-preflight';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
import {emptyProduct} from '../src/core/types';
import {listingPricingDefaults} from '../src/core/listing-pricing';

const brands=[['105','adidas',false]] as const;
function product(id='1'):BatchEntry{
 const url='https://www.buyma.com/item/'+id+'/';
 const sizes=['S','M'];
 return {
  id,addedAt:'now',updatedAt:'now',included:false,queue:'unpriced',
  draft:{title:'アディダス ジャケット',description:'ブラックのジャケットです。',sizes:sizes.map((size,i)=>({size,sale:35000,referenceSizeId:String(i+2)})),
   basePriceJpy:35000,pricingOptions:listingPricingDefaults(),
   settings:{managementNumber:'PF-'+id,brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000',listingMode:'auto'}},
  workspace:{version:1,product:{...emptyProduct(),url,name:'アディダス ジャケット',sizes},candidate:null,url,kurl:'',rows:sizes.map(size=>({size,amount:50000,kind:'instant-buy',source:'manual',sourceUrl:'',observedAt:null,note:''})),selected:'S',settings:defaults,packing:packingDefaults('의류'),extra:0,fast:false,feeMode:'auto',official:null,internationalShipping:shippingDefaults,saleSettings:saleDefaults,salePrices:{},fx:{krwPer100Jpy:900,date:'2026-11-26',requestedDate:'2026-11-26',checkedAt:'now',source:'test',sourceUrl:'',note:'',method:'manual'}},
 };
}
function inspect(entry:BatchEntry,photoCount?:number){return inspectBatchListings([entry],brands,{[entry.id]:photoCount})[0].issues;}

describe('미계산·일괄 출품 사전 검사',()=>{
 it('미선택·미계산 상품도 원래 순서로 검사하며 기존 표의 검증 결과를 재사용한다',()=>{
  const entries=[product('2'),product('1')],before=structuredClone(entries);
  const results=entries.map(entry=>batchEntryResult(entry,brands));
  const reports=inspectBatchListings(entries,brands,{},results);
  expect(reports.map(row=>row.entry.id)).toEqual(['2','1']);
  expect(reports.map(row=>row.issues)).toEqual([[],[]]);
  expect(entries).toEqual(before);
 });
 it('필수 입력 누락을 차단 오류로 분류하고 같은 필드의 초안 경고를 반복하지 않는다',()=>{
  const entry=product();
  entry.draft.title='';entry.draft.description='';entry.draft.settings.brandId='';entry.draft.basePriceJpy=null;
  const issues=inspect(entry);
  for(const target of ['title','body','brand','price'])expect(issues.some(issue=>issue.severity==='error'&&issue.target===target)).toBe(true);
  expect(issues.filter(issue=>issue.severity==='warning'&&['title','body','brand'].includes(issue.target))).toHaveLength(0);
 });
 it('품절 복원분까지 포함한 20개 한도와 일본 기준 사이즈 오류를 구분한다',()=>{
  const entry=product();
  entry.draft.sizes[0].referenceSizeId='99999';
  for(let i=1;i<=19;i++)entry.workspace.rows.push({...entry.workspace.rows[1],size:'복원'+i,availability:'out-of-stock',amount:null});
  const issues=inspect(entry);
  expect(issues).toContainEqual(expect.objectContaining({target:'sizes',severity:'error',message:expect.stringContaining('21/20')}));
  const reference=issues.find(issue=>issue.target==='reference-sizes');
  expect(reference?.sizes).toContain('S');expect(reference?.sizes).not.toContain('M');
  expect(issues.some(issue=>issue.message.includes('즉시 구매가'))).toBe(false);
 });
 it('사진 조회 대기·실패·선택 없음과 실제 한도 초과를 구별한다',()=>{
  const entry=product(),photo=(n?:number)=>inspect(entry,n).filter(issue=>issue.target==='photos');
  expect(photo()).toEqual([]);expect(photo(19)).toEqual([]);
  expect(photo(-1)).toEqual([expect.objectContaining({severity:'warning',message:expect.stringContaining('읽지 못했')})]);
  expect(photo(0)).toEqual([expect.objectContaining({severity:'warning',message:expect.stringContaining('공통 안내')})]);
  expect(photo(20)).toEqual([expect.objectContaining({severity:'error',message:expect.stringContaining('19장')})]);
 });
 it('실제 구매 가능 사이즈에만 원가·이익을 검사하며 적자와 최소 이익 미달을 나눈다',()=>{
  const entry=product();
  entry.workspace.rows[0].amount=900000;
  entry.workspace.saleSettings={...saleDefaults,minProfitKrw:500000};
  entry.workspace.rows.push({...entry.workspace.rows[1],size:'L',amount:null,availability:'out-of-stock'});
  entry.draft.sizes.push({size:'XL',sale:35000,referenceSizeId:'4'});
  const issues=inspect(entry);
  expect(issues).toContainEqual(expect.objectContaining({target:'price',severity:'warning',sizes:['S'],message:expect.stringContaining('적자')}));
  expect(issues).toContainEqual(expect.objectContaining({target:'price',severity:'warning',sizes:['M'],message:expect.stringContaining('500,000원')}));
  expect(issues).toContainEqual(expect.objectContaining({target:'sizes',severity:'warning',sizes:['XL'],message:expect.stringContaining('즉시 구매가')}));
 });
 it('배송방법 없는 추가금과 문의 포함 절반 기준을 해당 사이즈에 표시한다',()=>{
  const entry=product();
  entry.draft.sizes[1].sale=58000;
  const issues=inspect(entry);
  for(const phrase of ['배송방법이 없는','실제 추가요금 대상','문의 표시']){
   expect(issues).toContainEqual(expect.objectContaining({target:'sizes',severity:'warning',sizes:['M'],message:expect.stringContaining(phrase)}));
  }
 });
 it('같이 내보내면 중복되는 관리번호는 모든 해당 상품을 표시한다',()=>{
  const entries=[product('1'),product('2'),product('3')];
  entries[1].draft.settings.managementNumber=' PF-1 ';
  const rows=inspectBatchListings(entries,brands);
  expect(rows.map(row=>row.issues.some(issue=>issue.target==='management'&&issue.severity==='error'))).toEqual([true,true,false]);
 });
 it('재고가 없는 사이즈까지 더해 20개를 넘으면 차단하고 긴 색명과 테마를 각각 수정할 곳에 연결한다',()=>{
  const entry=product();
  entry.draft.sizes=Array.from({length:20},(_,i)=>({size:String(i+1),sale:35000,referenceSizeId:'2'}));
  entry.workspace.rows.push({...entry.workspace.rows[0],size:'품절 옵션',availability:'out-of-stock',amount:null});
  Object.assign(entry.draft.settings,{colorName:'ブラック'.repeat(4),themeId:'wrong'});
  const issues=inspect(entry);
  expect(issues).toContainEqual(expect.objectContaining({severity:'error',target:'sizes',message:expect.stringContaining('21/20')}));
  expect(issues).toContainEqual(expect.objectContaining({severity:'error',target:'color',message:expect.stringContaining('전각 13자')}));
  expect(issues).toContainEqual(expect.objectContaining({severity:'error',target:'theme'}));
 });
 it('구매가가 있는 사이즈의 환율 미확인은 적자나 원가 누락으로 표시하지 않는다',()=>{
  const entry=product();entry.workspace.fx=null;
  const issues=inspect(entry);
  expect(issues).toEqual([expect.objectContaining({severity:'warning',target:'price',message:expect.stringContaining('환율'),sizes:['S','M']})]);
 });
});
