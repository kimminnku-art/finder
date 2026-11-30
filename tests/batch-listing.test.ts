import {productSaleSettings,scopedSaleSettings,taxPreferenceKey} from '../src/core/customs-settings';
import {describe,it,expect} from 'vitest';
import {unzipSync,strFromU8} from 'fflate';
import {BATCH_STORAGE_KEY,readBatch,saveBatch,upsertBatch,restoreBatchEditor,batchProductId,buildBatchCsv,batchEntryResult,batchEntryPrice,batchQueue,type BatchWorkspace,type BatchEntry} from '../src/core/batch-listing';
import {listingPricingDefaults} from '../src/core/listing-pricing';
import {csvZip,DEFAULT_DELIVERY_METHOD_ID,type DraftCsvInput} from '../src/core/buyma-csv';
import type {BuymaBrand} from '../src/core/buyma-catalog';
import type {StorageAdapter} from '../src/core/storage';
import {listingStorageKey,registrationStorageKey,registrationPrices,editRegistrationPrices} from '../src/core/registration';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
import {emptyProduct} from '../src/core/types';

const brands:BuymaBrand[]=[['105','adidas(アディダス)',false]];
function workspace(id=1):BatchWorkspace{return {version:1,product:{...emptyProduct(),url:`https://www.buyma.com/item/${id}/?cp=35`,brand:'adidas',name:'Sample '+id,model:'MODEL-'+id,color:'Black',sizes:['L','S','M']},candidate:null,url:`https://www.buyma.com/item/${id}/`,kurl:'',rows:['L','S','M'].map(size=>({size,amount:100000,kind:'instant-buy',source:'manual',sourceUrl:'',observedAt:null,note:''})),selected:'M',settings:defaults,packing:packingDefaults('의류'),extra:0,fast:false,feeMode:'auto',official:null,internationalShipping:shippingDefaults,saleSettings:{...saleDefaults,mode:'price'},salePrices:{S:21000,M:22000,L:23000},fx:{krwPer100Jpy:900,date:'2026-11-06',requestedDate:'2026-11-07',checkedAt:'2026-11-08',source:'test',sourceUrl:'',note:'',method:'manual'}};}
function draft(id=1):DraftCsvInput{return {title:`adidas 商品 ${id}`,description:'日本語の商品説明。\n"仕様",確認済み',sizes:[{size:'M',sale:22000,referenceSizeId:'3'},{size:'S',sale:21000,referenceSizeId:'2'}],settings:{managementNumber:'PF-TEST-'+id,brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}};}
function memory(){const data=new Map<string,string>();const storage:StorageAdapter={read<T>(key:string,fallback:T):T{return data.has(key)?JSON.parse(data.get(key)!):fallback;},write(key,value){data.set(key,JSON.stringify(value));return true;},remove(key){data.delete(key);}};return {storage,data};}
function batch(count=5){let entries:BatchEntry[]=[];for(let i=1;i<=count;i++)entries=upsertBatch(entries,workspace(i),draft(i));return entries;}
const five=()=>batch(5);

describe('일괄 출품 저장과 수정',()=>{
 it('기존 목록은 CSV 단가로 나누며 수량·순서·관리번호를 유지하고 미계산 선택을 해제',()=>{
  const {storage}=memory(),entries=batch(5);
  entries.forEach(entry=>delete entry.queue);
  entries[1].draft.basePriceJpy=null;
  entries[2].draft.basePriceJpy=49;entries[2].draft.pricingOptions=listingPricingDefaults();
  entries[3].workspace.rows.forEach(row=>row.availability='out-of-stock');
  entries[4].draft.basePriceJpy=51;entries[4].draft.pricingOptions=listingPricingDefaults();entries[4].included=false;
  storage.write(BATCH_STORAGE_KEY,{version:1,entries});
  const loaded=readBatch(storage).entries;
  expect(loaded.map(batchQueue)).toEqual(['listing','unpriced','unpriced','unpriced','listing']);
  expect(loaded.map(e=>batchEntryPrice(e.draft))).toEqual([21000,null,null,null,100]);
  expect(loaded.map(e=>batchEntryPrice(e.draft))).toEqual(loaded.map(e=>batchEntryResult(e,brands).minPrice));
  expect(loaded.map(e=>e.included)).toEqual([true,false,false,false,false]);
  expect(loaded.map(e=>[e.id,e.draft.settings.managementNumber])).toEqual(entries.map(e=>[e.id,e.draft.settings.managementNumber]));
  saveBatch(storage,loaded);expect(readBatch(storage).entries).toEqual(loaded);
 });
 it('미계산으로 들어간 상품은 가격 확정과 재접속 후에도 같은 곳에 남고 수동 체크만 유지',()=>{
  const {storage}=memory(),entries=upsertBatch([],workspace(),{...draft(),basePriceJpy:null});
  expect(entries[0]).toMatchObject({queue:'unpriced',included:false});
  const edited=upsertBatch(entries,workspace(),{...draft(),basePriceJpy:30000});
  expect(edited[0]).toMatchObject({queue:'unpriced',included:false});
  edited[0].included=true;saveBatch(storage,edited);
  expect(readBatch(storage).entries[0]).toMatchObject({queue:'unpriced',included:true});
  const ordinary=upsertBatch([],workspace(),{...draft(),basePriceJpy:30000});
  ordinary[0].draft.basePriceJpy=null;
  const moved=saveBatch(storage,ordinary);
  expect(moved[0]).toMatchObject({queue:'unpriced',included:false});
  expect(readBatch(storage).entries).toEqual(moved);
 });
 it('상품 세율을 복원하고, 다른 상품에 적용하지 않으며, 판매가와 세율 변경을 세후 이익에 반영한다',()=>{
  const w=workspace(),d={...draft(),basePriceJpy:40000},other=workspace(2);
  const {storage}=memory();
  storage.write(taxPreferenceKey(w.product),{customsMode:'auto',customsRatePercent:0,taxJpy:0});
  w.saleSettings=scopedSaleSettings(w.product,w.saleSettings,storage);
  expect(w.saleSettings.customsRatePercent).toBe(0);
  expect(scopedSaleSettings(other.product,w.saleSettings,storage).customsRatePercent).toBeNull();
  const entry=upsertBatch([],w,d)[0];
  const original=batchEntryResult(entry,brands).profitRange!;
  const higher=batchEntryResult({...entry,draft:{...entry.draft,basePriceJpy:50000}},brands).profitRange!;
  expect(original.count).toBe(2);expect(higher.min).toBeGreaterThan(original.min);
  const beforeTax={...w,saleSettings:{...w.saleSettings,customsRatePercent:10}};
  const moreTax=batchEntryResult({...entry,workspace:beforeTax},brands).profitRange!;
  expect(moreTax.min).toBeLessThan(original.min);
  expect(batchEntryResult({...entry,workspace:{...w,fx:null}},brands).profitRange).toBeNull();
  expect(productSaleSettings(w.product,w.candidate,w.saleSettings).customsProfile).toBeDefined();
 });
 it('구버전 일괄 상품도 현재 KREAM 연결에서 구매처를 채우며 서로 섞지 않는다',()=>{
  const entries=five();entries[0].workspace.kurl='https://kream.co.kr/products/299448?base_product_id=299448';entries[1].workspace.candidate={...emptyProduct(),url:'https://kream.co.kr/products/436581'};
  entries[0].draft.purchaseUrl='https://kream.co.kr/products/1';
  const {storage}=memory();saveBatch(storage,entries);const restored=readBatch(storage).entries,r=buildBatchCsv(restored,brands),url=r.items.headers.indexOf('買付先URL1'),name=r.items.headers.indexOf('買付先名1');
  expect(r.errors).toEqual([]);expect(r.items.rows.map(row=>row[url])).toEqual(['https://kream.co.kr/products/299448','https://kream.co.kr/products/436581','','','']);expect(r.items.rows.map(row=>row[name])).toEqual(['KREAM','KREAM','','','']);
  expect(entries[0].draft.purchaseUrl).toBe('https://kream.co.kr/products/1');expect(strFromU8(unzipSync(csvZip(r))['items.csv'])).toContain('https://kream.co.kr/products/299448');
 });
 it('잘못 연결된 URL을 후보 상품 주소로 대체하지 않고 수정 안내',()=>{
  const entries=five();entries[0].workspace.kurl='https://evil.test/products/1';entries[0].workspace.candidate={...emptyProduct(),url:'https://kream.co.kr/products/436581'};
  expect(buildBatchCsv(entries,brands).errors.join()).toContain('구매처 URL');
 });
 it('상품별 테마·미지정·구버전을 저장 복원하고 잘못된 자료형은 거부',()=>{
  const {storage}=memory(),entries=five();entries[1].draft.settings.themeId='57';entries[2].draft.settings.themeId='198';entries[3].draft.settings.themeId='0';entries[4].draft.settings.themeId='';saveBatch(storage,entries);
  const restored=readBatch(storage);expect(restored.error).toBe('');expect(restored.entries.map(e=>e.draft.settings.themeId)).toEqual([undefined,'57','198','0','']);
  for(const entry of restored.entries){restoreBatchEditor(storage,entry);const key='pf.csv.v1:'+listingStorageKey(entry.workspace.product);expect(storage.read<{themeId?:string}>(key,{}).themeId).toBe(entry.draft.settings.themeId);}
  entries[1].draft.settings.themeId='999999';saveBatch(storage,entries);expect(readBatch(storage).entries[1].draft.settings.themeId).toBe('999999');expect(buildBatchCsv(entries,brands).errors.join()).toContain('테마');
  (entries[1].draft.settings as unknown as {themeId:number}).themeId=198;expect(()=>saveBatch(storage,entries)).toThrow('형식');storage.write(BATCH_STORAGE_KEY,{version:1,entries});expect(readBatch(storage).error).toContain('중단');
 });
 it('상품별 출품 방식을 저장·복원하고 없는 기존 값은 유지하며 잘못된 값은 거부',()=>{
  const {storage}=memory(),entries=five();entries[1].draft.settings.listingMode='publish';entries[2].draft.settings.listingMode='draft';entries[3].draft.settings.listingMode='auto';saveBatch(storage,entries);
  const restored=readBatch(storage);expect(restored.error).toBe('');expect(restored.entries[0].draft.settings.listingMode).toBeUndefined();expect(restored.entries[1].draft.settings.listingMode).toBe('publish');expect(restored.entries[3].draft.settings.listingMode).toBe('auto');
  const csvKey='pf.csv.v1:'+listingStorageKey(entries[1].workspace.product);restoreBatchEditor(storage,restored.entries[1]);expect(storage.read<{listingMode?:string}>(csvKey,{}).listingMode).toBe('publish');
  (entries[1].draft.settings as unknown as {listingMode:string}).listingMode='公開';expect(()=>saveBatch(storage,entries)).toThrow('형식');storage.write(BATCH_STORAGE_KEY,{version:1,entries});expect(readBatch(storage).error).toContain('중단');
 });
 it('등록 준비에서 수정한 판매가를 저장·복원하고 일괄 CSV 단가에 반영',()=>{
  const {storage}=memory(),w=workspace(),next=editRegistrationPrices(w.rows,{costs:w.settings,premium:false,fast:false,extra:0,shippingKrw:16950,rate:900,settings:w.saleSettings,prices:w.salePrices},{S:31000,M:33000});
  w.saleSettings=next.settings;w.salePrices=next.prices;
  const d={...draft(),sizes:draft().sizes.map(r=>({...r,sale:next.prices[r.size]!}))};saveBatch(storage,upsertBatch([],w,d));
  const entries=readBatch(storage).entries,restored=restoreBatchEditor(storage,entries[0]);expect(restored.salePrices).toEqual({S:31000,M:33000,L:23000});expect(restored.saleSettings.mode).toBe('price');
  const result=buildBatchCsv(entries,brands);expect(result.errors).toEqual([]);expect(result.items.rows[0][7]).toBe('31000');expect(strFromU8(unzipSync(csvZip(result))['items.csv'])).toContain('"31000"');
 });
 it('최대 100개를 저장하고 101개째를 거부하며 가득 찬 목록에서도 같은 상품을 갱신',()=>{
  const entries=batch(100);expect(()=>upsertBatch(entries,workspace(101),draft(101))).toThrow('최대 100개');
  const w=workspace(2);w.product.url='https://buyma.com/item/2/';const updated=upsertBatch(entries,w,{...draft(2),title:'수정한 상품명'},'2026-11-08T12:00:00Z');
  expect(updated).toHaveLength(100);expect(updated[1].draft.title).toBe('수정한 상품명');expect(updated[1].addedAt).toBe(entries[1].addedAt);expect(updated[1].updatedAt).toBe('2026-11-08T12:00:00Z');expect(entries[1].draft.title).not.toBe('수정한 상품명');
 });
 it('현재 분석 내용을 나중에 바꿔도 이미 담은 상품의 원가와 등록문은 유지',()=>{
  const w=workspace(),d=draft(),entries=upsertBatch([],w,d);w.rows[0].amount=999999;w.product.name='changed';d.sizes[0].sale=99;
  expect(entries[0].workspace.rows[0].amount).toBe(100000);expect(entries[0].workspace.product.name).toBe('Sample 1');expect(entries[0].draft.sizes[0].sale).toBe(22000);
 });
 it('브라우저 재접속 시 가격·선택·CSV 설정과 모든 상품을 복원하고 저장 실패를 알림',()=>{
  const {storage}=memory(),entries=five();entries[2].included=false;saveBatch(storage,entries);const restored=readBatch(storage);expect(restored.error).toBe('');expect(restored.entries).toEqual(entries);
  expect(()=>saveBatch({...storage,write:()=>false},entries)).toThrow('저장하지 못했습니다');expect(readBatch(storage).entries).toEqual(entries);
 });
 it('손상된 저장 데이터는 덮어쓰지 않고 오류로 구분',()=>{
  const {storage}=memory();for(const value of [{version:2,entries:[]},{version:1,entries:[{}]},{version:1,entries:[...five(),five()[0]]}]){storage.write(BATCH_STORAGE_KEY,value);expect(readBatch(storage).error).toContain('중단');expect(readBatch(storage).entries).toEqual([]);}
 });
 it('다른 상품의 작업실에서 돌아와도 선택 사이즈·일본 기준 사이즈·제목·설명을 복원',()=>{
  const {storage}=memory(),entry=upsertBatch([],workspace(),draft())[0],key=listingStorageKey(entry.workspace.product),csvKey='pf.csv.v1:'+key;
  storage.write(key,{title:'new',body:'new',bodyBasis:'공식 설명',sources:[1]});const restored=restoreBatchEditor(storage,entry);
  expect(storage.read(key,{})).toEqual({title:entry.draft.title,body:entry.draft.description,bodyBasis:'공식 설명',sources:[1]});expect(storage.read(csvKey,{})).toEqual(entry.draft.settings);expect(storage.read(csvKey+':sizes',{})).toEqual({'3301|M':'3','3301|S':'2'});expect(storage.read(registrationStorageKey(entry.workspace.product),[])).toEqual(['L']);
  expect(restored).toEqual(entry.workspace);restored.rows[0].amount=1;expect(entry.workspace.rows[0].amount).toBe(100000);
  const prices=registrationPrices(restored.rows,{costs:restored.settings,premium:false,fast:false,extra:0,shippingKrw:11350,rate:900,settings:restored.saleSettings,prices:restored.salePrices});expect(prices.find(r=>r.size==='S')?.sale?.sale).toBe(21000);
 });
 it('수정 복원 중 저장 실패 시 기존 편집 데이터를 복구',()=>{
  const {storage}=memory(),entry=five()[0],key=listingStorageKey(entry.workspace.product);storage.write(key,{title:'현재 편집'});let writes=0;const failing={...storage,write:(k:string,v:unknown)=>++writes===2?false:storage.write(k,v)};
  expect(()=>restoreBatchEditor(failing,entry)).toThrow('복원하지 못했습니다');expect(storage.read(key,{})).toEqual({title:'현재 편집'});
 });
 it('조회 URL의 추적 매개변수는 중복 판단에서 제외하고 서로 다른 BUYMA 상품은 구분',()=>{expect(batchProductId(workspace().product)).toBe('buyma:1');expect(batchProductId(workspace(2).product)).toBe('buyma:2');});
});
describe('다섯 상품 통합 ZIP',()=>{
 it('기존 저장 상품의 새 요금을 최신 배송 ID로 내보내고 직접 고른 초안을 유지',()=>{
  const entries=five().slice(0,3),extras=[11000,85000,15000];
  entries.forEach((entry,i)=>{entry.draft.basePriceJpy=20000;entry.draft.settings.listingMode=i===2?'draft':'auto';entry.draft.sizes=[{size:'S',sale:20000},{size:'M',sale:20000+extras[i]}];});
  const {storage}=memory();saveBatch(storage,entries);const restored=readBatch(storage).entries,before=JSON.stringify(restored),r=buildBatchCsv(restored,brands);
  expect(r.errors).toEqual([]);expect(r.items.rows.map(row=>row[r.items.headers.indexOf('配送方法')])).toEqual(['1089875_1106734','1089875_1107449','1089875_1106916']);
  expect(r.items.rows.map(row=>row[2])).toEqual(['公開','公開','下書き']);expect(JSON.stringify(restored)).toBe(before);
 });
 it('자동 출품 상품별로 배송 충족 여부를 계산하고 혼합 ZIP에 분리 보존',()=>{
  const entries=five().slice(0,3);for(const entry of entries){entry.draft.settings.listingMode='auto';entry.draft.basePriceJpy=20000;}
  entries[0].draft.sizes=[{size:'S',sale:20000},{size:'M',sale:23000}];
  entries[1].draft.sizes=[{size:'S',sale:20000},{size:'M',sale:43000}];
  entries[2].draft.settings.listingMode='draft';entries[2].draft.sizes=[{size:'S',sale:20000},{size:'M',sale:25000}];
  const {storage}=memory();saveBatch(storage,entries);const restored=readBatch(storage);expect(restored.error).toBe('');
  const result=buildBatchCsv(restored.entries,brands),deliveryIndex=result.items.headers.indexOf('配送方法');
  expect(result.errors).toEqual([]);expect(result.items.rows.map(row=>row[2])).toEqual(['公開','下書き','下書き']);
  expect(result.items.rows.map(row=>row[deliveryIndex])).toEqual(['1089875_1104500','1089875','1089875_1090380']);
  expect(result.warnings.join()).toContain('2번 · adidas 商品 2: 배송방법이 없는 추가요금 ¥23,000');
  const text=strFromU8(unzipSync(csvZip(result))['items.csv']);expect(text.match(/"公開"/g)).toHaveLength(1);expect(text.match(/"下書き"/g)).toHaveLength(2);
 });

 it('초안·공개 혼합 ZIP에서도 상품별 상태·공통 배송·서로 다른 이미지 열 수를 유지',()=>{
  const entries=five();entries[1].draft.settings.listingMode='publish';entries[1].draft.basePriceJpy=23000;entries[1].draft.imageUrls=['https://example.com/front.jpg','https://example.com/back.png'];entries[2].draft.imageUrls=['https://example.com/third.jpg'];
  const result=buildBatchCsv(entries,brands);expect(result.errors).toEqual([]);expect(result.items.rows.map(r=>r[2])).toEqual(['下書き','公開','下書き','下書き','下書き']);
  const at=(row:string[],name:string)=>row[result.items.headers.indexOf(name)];
  expect(result.items.rows.every(row=>at(row,'配送方法')===DEFAULT_DELIVERY_METHOD_ID&&at(row,'参考価格/通常出品価格')==='0'&&row.length===result.items.headers.length)).toBe(true);
  expect(at(result.items.rows[1],'商品イメージ1')).toBe('https://example.com/front.jpg');expect(at(result.items.rows[1],'商品イメージ2')).toBe('https://example.com/back.png');expect(at(result.items.rows[0],'商品イメージ2')).toBe('');
  const csv=strFromU8(unzipSync(csvZip(result))['items.csv']);expect(csv.match(/"公開"/g)).toHaveLength(1);expect(csv.match(/"下書き"/g)).toHaveLength(4);expect(csv.match(/"1089875"/g)).toHaveLength(5);
 });
 it('items 5행과 colorsizes 10행을 각 상품 관리번호로 연결하고 사이즈 정렬을 상품마다 다시 시작',()=>{
  const result=buildBatchCsv(five(),brands);expect(result.errors).toEqual([]);expect(result.items.rows).toHaveLength(5);expect(result.colorsizes.rows).toHaveLength(10);
  for(const [i,item] of result.items.rows.entries()){const sizes=result.colorsizes.rows.filter(r=>r[1]===item[1]);expect(item[1]).toBe('PF-TEST-'+(i+1));expect(item[0]).toBe('');expect(item[2]).toBe('下書き');expect(item[7]).toBe('21000');expect(item[8]).toBe('10');expect(item[14]).toBe('1');expect(sizes.map(r=>r[2])).toEqual(['1','2']);expect(sizes.map(r=>r[3])).toEqual(['S','M']);expect(sizes.every(r=>r[0]===''&&r[8]==='1')).toBe(true);}
  const files=unzipSync(csvZip(result));expect(Object.keys(files)).toEqual(['items.csv','colorsizes.csv']);for(const bytes of Object.values(files))expect([...bytes.slice(0,3)]).toEqual([239,187,191]);expect(strFromU8(files['items.csv'])).toContain('"日本語の商品説明。\r\n""仕様"",確認済み"');
 });
 it('선택을 해제한 상품과 그 사이즈는 모두 제외하고 하나도 선택하지 않으면 차단',()=>{
  const entries=five();entries[1].included=false;const result=buildBatchCsv(entries,brands);expect(result.items.rows).toHaveLength(4);expect(result.colorsizes.rows).toHaveLength(8);expect(result.colorsizes.rows.some(r=>r[1]==='PF-TEST-2')).toBe(false);expect(()=>csvZip(buildBatchCsv(entries.map(e=>({...e,included:false})),brands))).toThrow('선택');
 });
 it('미완성도 목록에는 보관할 수 있지만 완료 전 내보내기는 차단하고 다른 완료 상품은 내보내기 가능',()=>{
  const entries=five();entries[0].draft.description='';entries[0].draft.settings.categoryId='';const {storage}=memory();saveBatch(storage,entries);expect(batchEntryResult(entries[0],brands).errors.join()).toContain('설명');expect(()=>csvZip(buildBatchCsv(entries,brands))).toThrow('카테고리');entries[0].included=false;expect(buildBatchCsv(entries,brands).errors).toEqual([]);
 });
 it('관리번호 중복 시 다른 상품의 사이즈가 잘못 합쳐지지 않도록 ZIP 생성 차단',()=>{const entries=five();entries[1].draft.settings.managementNumber=entries[0].draft.settings.managementNumber;expect(()=>csvZip(buildBatchCsv(entries,brands))).toThrow('중복');});
});


it('구버전 일괄 목록의 액세서리 빈 사이즈 코드만 내보낼 때 0으로 보완',()=>{
 const entries=five(),entry=entries[0];entry.draft.settings.categoryId='3360';entry.draft.sizes=[{size:'ONE SIZE',sale:73340,referenceSizeId:''}];
 const result=buildBatchCsv(entries,brands);expect(result.errors).toEqual([]);expect(result.items.rows).toHaveLength(5);expect(result.colorsizes.rows[0][5]).toBe('0');expect(entry.draft.sizes[0].referenceSizeId).toBe('');expect(result.colorsizes.rows.slice(1).every(r=>['2','3'].includes(r[5]))).toBe(true);
});

it('100개 저장 복원과 통합 ZIP의 상품·사이즈 연결, 101개 저장·복원·출력 차단',()=>{
 const {storage}=memory(),entries=batch(100);saveBatch(storage,entries);
 const restored=readBatch(storage);expect(restored.error).toBe('');expect(restored.entries).toEqual(entries);
 const result=buildBatchCsv(restored.entries,brands);expect(result.errors).toEqual([]);
 expect(result.items.rows).toHaveLength(100);expect(result.colorsizes.rows).toHaveLength(200);
 expect(new Set(result.items.rows.map(row=>row[1])).size).toBe(100);
 for(const item of result.items.rows){const rows=result.colorsizes.rows.filter(row=>row[1]===item[1]);expect(rows.map(row=>row[3])).toEqual(['S','M']);expect(rows.map(row=>row[2])).toEqual(['1','2']);}
 const files=unzipSync(csvZip(result));expect(Object.keys(files)).toEqual(['items.csv','colorsizes.csv']);expect(strFromU8(files['items.csv'])).toContain('PF-TEST-100');expect(strFromU8(files['colorsizes.csv'])).toContain('PF-TEST-100');
 const overflow=[...entries,...upsertBatch([],workspace(101),draft(101))];
 expect(()=>saveBatch(storage,overflow)).toThrow();expect(readBatch(storage).entries).toEqual(entries);
 expect(()=>csvZip(buildBatchCsv(overflow,brands))).toThrow('최대 100개');
 storage.write(BATCH_STORAGE_KEY,{version:1,entries:overflow});expect(readBatch(storage).error).toContain('중단');
});

 it('기존 20개 저장 목록을 그대로 읽고 100개까지 추가',()=>{const {storage}=memory(),old=batch(20);saveBatch(storage,old);let entries=readBatch(storage).entries;expect(entries).toEqual(old);for(let i=21;i<=100;i++)entries=upsertBatch(entries,workspace(i),draft(i));saveBatch(storage,entries);expect(readBatch(storage).entries).toHaveLength(100);expect(entries.slice(0,20)).toEqual(old);});


it('구매입찰 상태를 저장 복원하고 과거 출품 데이터도 BUYMA 재고 없음으로 보정',()=>{
 const {storage}=memory(),w=workspace(),d=draft();
 w.rows=w.rows.map(row=>row.size==='S'?{...row,amount:null,availability:'out-of-stock'}:row);
 const entries=upsertBatch([],w,d);saveBatch(storage,entries);
 const restored=readBatch(storage);expect(restored.error).toBe('');
 expect(restored.entries[0].workspace.rows.find(r=>r.size==='S')?.availability).toBe('out-of-stock');
 const oldResult=buildBatchCsv(restored.entries,brands);expect(oldResult.errors).toEqual([]);expect(oldResult.colorsizes.rows.find(r=>r[3]==='S')?.[8]).toBe('0');
 d.sizes=d.sizes.filter(r=>r.size!=='S');
 const updated=upsertBatch(restored.entries,w,d);
 const result=buildBatchCsv(updated,brands);expect(result.errors).toEqual([]);expect(result.colorsizes.rows.find(r=>r[3]==='S')?.[8]).toBe('0');
 expect(updated[0].draft.sizes.find(r=>r.size==='S')?.availability).toBe('out-of-stock');
 const legacy=structuredClone(updated);legacy[0].draft.sizes=legacy[0].draft.sizes.filter(r=>r.size!=='S');storage.write(BATCH_STORAGE_KEY,{version:1,entries:legacy});
 expect(readBatch(storage).entries[0].draft.sizes.find(r=>r.size==='S')?.availability).toBe('out-of-stock');
 expect(buildBatchCsv(legacy,brands).colorsizes.rows.find(r=>r[3]==='S')?.[8]).toBe('0');
 restoreBatchEditor(storage,legacy[0]);expect(storage.read('pf.registration-price.v1:'+encodeURIComponent(w.product.url+'|'+w.product.model),null)).toBe(22000);
 expect(storage.read<string[]>(registrationStorageKey(w.product),[])).not.toContain('S');
});

it('품절 명시 제외를 저장·재개하고 기본가 수정 뒤에도 보존',()=>{
 const {storage}=memory(),w=workspace(),d=draft();
 w.rows=w.rows.map(row=>row.size==='S'?{...row,size:'S +2000円',amount:null,availability:'out-of-stock'}:row);
 d.sizes=d.sizes.filter(row=>row.size!=='S');d.excludedStockSizes=['S'];
 const entries=upsertBatch([],w,d);saveBatch(storage,entries);
 const restored=readBatch(storage).entries;expect(restored[0].workspace.rows).toHaveLength(3);
 restoreBatchEditor(storage,restored[0]);
 expect(storage.read<string[]>(registrationStorageKey(w.product),[])).toContain('S +2000円');
 restored[0].draft.basePriceJpy=25000;saveBatch(storage,restored);
 const result=buildBatchCsv(readBatch(storage).entries,brands);
 expect(result.errors).toEqual([]);expect(result.colorsizes.rows.map(row=>row[3].replace(/ 割引相談可$/, ''))).toEqual(['M']);
});

it('일괄 ZIP의 사이즈 제한은 체크한 개별 상품마다 검사한다',()=>{
 const entries=batch(3);
 entries.forEach((entry,i)=>{
  entry.draft.sizes=Array.from({length:i===2?21:20},(_,j)=>({size:String(22+j/2),sale:97800,referenceSizeId:'3'}));
 });
 const blocked=buildBatchCsv(entries,brands);expect(blocked.errors.join(' ')).toContain('3번 · adidas 商品 3');
 expect(()=>csvZip(blocked)).toThrow('21/20개');
 entries[2].included=false;
 const ready=buildBatchCsv(entries,brands);expect(ready.errors).toEqual([]);expect(ready.colorsizes.rows).toHaveLength(40);
 expect(strFromU8(unzipSync(csvZip(ready))['colorsizes.csv'])).not.toContain('PF-TEST-3');
});

it('부분 선택해도 오류는 전체 목록 순번과 상품명으로 식별',()=>{const entries=five();entries.forEach(e=>e.included=false);entries[3].included=true;entries[3].draft.description='';const result=buildBatchCsv(entries,brands);expect(result.errors.join()).toContain('4번 · adidas 商品 4: 일본어 상품 설명');expect(result.errors.join()).not.toContain('1번');});
