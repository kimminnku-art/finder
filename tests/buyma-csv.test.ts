import {purchaseDeadline,FIXED_NOTICE_IMAGE_URL} from '../src/core/buyma-defaults';
import {describe,it,expect} from 'vitest';
import {FIXED_PURCHASE_NOTICE} from '../src/core/buyma-description';
import {unzipSync,strFromU8} from 'fflate';
import {buildDraftCsv,csvZip,csvText,newManagementNumber,csvFilename,csvListingMode,DEFAULT_DELIVERY_METHOD_ID,type DraftCsvInput} from '../src/core/buyma-csv';
import {buymaCodes,koreaArea,koreaCities,loadBuymaBrands,searchBuymaBrands,suggestedBuymaBrands,suggestedColorId,type BuymaBrand} from '../src/core/buyma-catalog';
import {emptyProduct} from '../src/core/types';
import {buymaCategories,buymaReferenceSizes,recommendedReferenceSize} from '../src/core/buyma-category';
const brands:BuymaBrand[]=[['105','adidas(アディダス)',false],['18636','Thug Club(サグクラブ)',false],['999','Restricted',true]];
const input:DraftCsvInput={title:'adidas × Thug Club パーカー',description:'日本語の商品説明。\n素材と仕様を記載。',sizes:[{size:'M +2000YEN',sale:140013},{size:'XXS',sale:157474},{size:'XS',sale:123513},{size:'S',sale:160774}],settings:{managementNumber:'PF-TEST-001',brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'001'}};
const build=(change:Partial<DraftCsvInput>={},settings:Partial<DraftCsvInput['settings']>={})=>buildDraftCsv({...input,...change,settings:{...input.settings,...settings}},brands);
const object=(headers:readonly string[],row:string[])=>Object.fromEntries(headers.map((h,i)=>[h,row[i]]));
describe('BUYMA 신규 초안 CSV',()=>{
 it.each(['draft','publish','auto'] as const)('품절 포함 21개를 생성과 최종 ZIP에서 차단하고 20개는 허용: %s',listingMode=>{
  const sizes:DraftCsvInput['sizes']=Array.from({length:21},(_,i)=>({size:String(22+i/2),sale:i===20?0:97800,referenceSizeId:'3',availability:i===20?'out-of-stock':'available'}));
  const overflow=build({sizes,basePriceJpy:97800},{listingMode});
  expect(overflow.errors.join(' ')).toContain('21/20개 · 1개 초과');expect(()=>csvZip(overflow)).toThrow('21/20개');
  expect(()=>csvZip({...overflow,errors:[]})).toThrow('21/20개');
  const allowed=build({sizes:sizes.slice(1),basePriceJpy:97800},{listingMode});
  expect(allowed.errors).toEqual([]);expect(allowed.colorsizes.rows).toHaveLength(20);
  expect(allowed.colorsizes.rows.at(-1)?.[8]).toBe('0');expect(unzipSync(csvZip(allowed))['colorsizes.csv']).toBeDefined();
 });
 it.each(['draft','publish','auto'] as const)('구매처 URL을 실제 ZIP의 공식 컬럼에 넣고 상품 사진 위치·모드는 유지: %s',listingMode=>{
  const r=build({basePriceJpy:200000,purchaseUrl:'https://www.kream.co.kr/products/704806?base_product_id=689228#photo'},{listingMode});
  expect(r.errors).toEqual([]);const row=object(r.items.headers,r.items.rows[0]);
  expect(row['買付先名1']).toBe('KREAM');expect(row['買付先URL1']).toBe('https://kream.co.kr/products/704806');expect(row['商品イメージ1']).toBe(FIXED_NOTICE_IMAGE_URL);
  expect(row['コントロール']).toBe(listingMode==='draft'?'下書き':'公開');
  const text=strFromU8(unzipSync(csvZip(r))['items.csv']);expect(text).toContain('"買付先名1","買付先URL1","商品イメージ1"');expect(text).toContain('"KREAM","https://kream.co.kr/products/704806","'+FIXED_NOTICE_IMAGE_URL+'"');
 });
 it.each(['javascript:alert(1)','https://www.buyma.com/item/123/','https://kream.co.kr.evil.test/products/1','https://user:secret@kream.co.kr/products/1','https://kream.co.kr/social/posts/1','https://kream.co.kr/products/1\n'])('확인되지 않은 구매처 URL은 CSV 생성 차단: %s',purchaseUrl=>{
  const r=build({purchaseUrl});expect(r.errors.join()).toContain('구매처 URL');expect(()=>csvZip(r)).toThrow('구매처 URL');
 });
 it('구매입찰 사이즈는 삭제하지 않고 ZIP에도 재고 없음 0으로 내보낸다',()=>{
  const sizes:DraftCsvInput['sizes']=[{size:'XS +9000円',sale:0,availability:'out-of-stock'},{size:'S',sale:50000},{size:'M',sale:60000}];
  for(const listingMode of ['draft','publish','auto'] as const){
   const r=build({sizes,basePriceJpy:50000,pricingOptions:{roundTo:100,waiveSmallExtra:true,autoInquiry:false,overrides:{XS:'manual'},manualExtras:{XS:99999}}},{listingMode});
   expect(r.errors).toEqual([]);expect(r.colorsizes.rows.map(row=>[row[3],row[8]])).toEqual([['XS','0'],['S','1'],['M +10000円','1']]);
   expect(r.items.rows[0][r.items.headers.indexOf('配送方法')]).not.toContain('99999');
   const zip=unzipSync(csvZip(r)),text=strFromU8(zip['colorsizes.csv']);expect(text).toContain('"XS","","1","ブラック","2","0","",""');
  }
 });
 it('품절의 과거 가격은 최저가와 추가요금 계산에서 제외한다',()=>{
  const r=build({sizes:[{size:'XS',sale:100,availability:'out-of-stock'},{size:'S',sale:50000}]});expect(r.errors).toEqual([]);expect(r.minPrice).toBe(50000);expect(r.colorsizes.rows[0][8]).toBe('0');
 });
 it('전부 품절이면 유효한 기본가로 초안을 만들고 재고 없음 행을 보존한다',()=>{
  const r=build({sizes:[{size:'S',sale:0,availability:'out-of-stock'}],basePriceJpy:50000},{listingMode:'auto'});expect(r.errors).toEqual([]);expect(r.items.rows[0][2]).toBe('下書き');expect(r.colorsizes.rows[0][8]).toBe('0');expect(r.warnings.join()).toContain('모든 사이즈');
 });
 it('원본 상품 ID 없이 두 CSV를 관리번호로 연결하고 고정 값과 최저 판매가를 사용',()=>{
  const r=build();expect(r.errors).toEqual([]);expect(r.warnings).toEqual([]);expect(r.minPrice).toBe(123513);
  expect(object(r.items.headers,r.items.rows[0])).toEqual({'商品ID':'','商品管理番号':'PF-TEST-001','コントロール':'下書き','商品名':input.title,'ブランド':'105','ブランド名':'','カテゴリ':'3301','単価':'123513','買付可数量':'10','商品コメント':input.description,'色サイズ補足':FIXED_PURCHASE_NOTICE,'買付エリア':'2002003','買付都市':'000','発送エリア':'2002003','発送都市':'001','関税込み':'1','購入期限':purchaseDeadline(),'配送方法':DEFAULT_DELIVERY_METHOD_ID,'参考価格/通常出品価格':'0','テーマ':'','買付先名1':'','買付先URL1':'','商品イメージ1':FIXED_NOTICE_IMAGE_URL});
  expect(r.colorsizes.rows.map(row=>object(r.colorsizes.headers,row))).toEqual(['XXS','XS','S','M'].map((size,i)=>({'商品ID':'','商品管理番号':'PF-TEST-001','並び順':String(i+1),'サイズ名称':size,'サイズ単位':'','検索用サイズ':['1','1','2','3'][i],'色名称':'ブラック','色系統':'2','在庫ステータス':'1','手元に在庫あり数量':'','色サイズリプレイス':''})));
 });
 it('선택해 전달한 사이즈만 쓰고 제외된 최저 가격을 단가에 사용하지 않음',()=>{const r=build({sizes:input.sizes.filter(s=>s.size!=='XS')});expect(r.minPrice).toBe(140013);expect(r.colorsizes.rows.map(r=>r[3])).toEqual(['XXS','S','M']);});
 it('숫자 사이즈를 오름차순 정렬하고 잘못된 가격·중복 이름은 내보내기 차단',()=>{
  expect(build({sizes:[{size:'260',sale:100},{size:'245',sale:200},{size:'250',sale:150}]}).colorsizes.rows.map(r=>r[3])).toEqual(['245','250','260']);
  for(const sale of [0,-1,NaN,Infinity,12.5])expect(build({sizes:[{size:'S',sale}]}).errors.length).toBeGreaterThan(0);
  expect(build({sizes:[{size:'M',sale:1},{size:'m +2000YEN',sale:2}]}).errors.join()).toContain('중복');expect(()=>csvZip(build({sizes:[]}))).toThrow();
 });
 it('UTF-8 BOM과 일본어·줄바꿈·따옴표를 보존하고 ZIP 최상위에 정확한 파일명 두 개 생성',()=>{
  const description='日本語,説明\n"引用"\n한국어도 보존',r=build({description});const zip=unzipSync(csvZip(r));expect(Object.keys(zip)).toEqual(['items.csv','colorsizes.csv']);
  expect([...zip['items.csv'].slice(0,3)]).toEqual([239,187,191]);const decoded=strFromU8(zip['items.csv']);expect(decoded).toContain('"日本語,説明\r\n""引用""\r\n한국어도 보존"');expect(decoded).not.toContain('�');expect(decoded).toContain('"下書き"');expect(csvText(r.items,false)).toContain('"000"');
 });
 it('일반 브랜드 ID·지역과 도시·색 코드를 공식 표와 검증',()=>{
  expect(build({}, {brandId:'77777777'}).errors.join()).toContain('브랜드');expect(build({}, {colorId:'777'}).errors.join()).toContain('색 계통');expect(build({}, {purchaseCity:'888'}).errors.join()).toContain('지역·도시');
  expect(build({}, {shippingArea:'1000001',shippingCity:'000'}).errors.join()).toContain('일본 외');expect(build({}, {colorId:'0'}).errors.join()).toContain('色指定なし');expect(build({}, {colorId:'0',colorName:'色指定なし'}).errors).toEqual([]);
 });
 it('초안은 상품명·설명·브랜드를 미완성으로 둘 수 있지만 안내하고, 직접 입력·제한 브랜드를 구분',()=>{
  const r=build({title:'',description:''},{brandId:''});expect(r.errors).toEqual([]);expect(r.warnings).toHaveLength(3);
  expect(build({}, {brandId:'0',brandName:''}).errors.join()).toContain('브랜드명');const custom=build({}, {brandId:'0',brandName:'New Brand'});expect(custom.items.rows[0][5]).toBe('New Brand');expect(build({}, {brandId:'999'}).warnings.join()).toContain('출품 제한');
 });
 it('설명 길이와 색 이름 제한·수식 위험 입력을 검증하고 파일명·관리번호를 안전하게 생성',()=>{
  expect(build({description:'あ'.repeat(1501)}).errors.join()).toContain('3,000');expect(build({}, {colorName:'あ'.repeat(14)}).errors.join()).toContain('전각');expect(build({title:'=HYPERLINK("x")'}).errors.join()).toContain('수식');
  expect(newManagementNumber(1000,'12345678-1234')).toBe('PF-RS-12345678');expect(csvFilename('../test')).toBe('BUYMA-draft-___test.zip');expect(build({}, {managementNumber:'../bad'}).errors.join()).toContain('상품관리번호');
 });
});

describe('상품별 초안과 바로 출품',()=>{
 it('기존 설정은 초안이고 명시한 상품만 공개로 내보내며 두 방식에 공통 배송을 넣음',()=>{
  expect(csvListingMode({})).toBe('draft');expect(csvListingMode({listingMode:'draft'})).toBe('draft');expect(csvListingMode({listingMode:'publish'})).toBe('publish');
  for(const listingMode of [undefined,'draft','publish'] as const){
   const r=build({basePriceJpy:200000}, {listingMode}),item=object(r.items.headers,r.items.rows[0]);
   expect(r.errors).toEqual([]);expect(item['コントロール']).toBe(listingMode==='publish'?'公開':'下書き');expect(item['配送方法']).toBe('1089875');expect(item['参考価格/通常出品価格']).toBe('0');expect(item['商品イメージ1']).toBe(FIXED_NOTICE_IMAGE_URL);
   expect(strFromU8(unzipSync(csvZip(r))['items.csv'])).toContain(listingMode==='publish'?'"公開"':'"下書き"');
  }
  expect(csvFilename('PF-TEST','publish')).toBe('BUYMA-publish-PF-TEST.zip');expect(csvFilename('PF-TEST')).toBe('BUYMA-draft-PF-TEST.zip');
 });
 it('공개는 상품명·설명·대표 브랜드 누락 시 막고 초안은 기존처럼 허용',()=>{
  const changes={title:'',description:''},draft=build(changes,{brandId:''}),publish=build({...changes,basePriceJpy:200000},{brandId:'',listingMode:'publish'});
  expect(draft.errors).toEqual([]);expect(publish.errors.join()).toContain('상품명');expect(publish.errors.join()).toContain('상품 설명');expect(publish.errors.join()).toContain('대표 브랜드');expect(()=>csvZip(publish)).toThrow();
  expect(build({}, {brandId:'0',brandName:'Custom Brand',listingMode:'publish'}).errors).toEqual([]);
 });
 it('손상되거나 알 수 없는 출품 방식은 공개로 해석하지 않고 다운로드도 차단',()=>{
  const settings={listingMode:'公開'} as unknown as Pick<DraftCsvInput['settings'],'listingMode'>;
  expect(csvListingMode(settings)).toBe('draft');const r=build({},settings);expect(r.items.rows[0][2]).toBe('下書き');expect(()=>csvZip(r)).toThrow('출품 방식');
 });
 it('구버전 결과에 배송·참고가격 설정을 보완하되 이미지 순서와 원본은 보존',()=>{
  const r=build({imageUrls:['https://example.com/first.jpg','https://example.com/second.png']});
  const retained=r.items.headers.map((name,i)=>({name,i})).filter(({name})=>!['配送方法','参考価格/通常出品価格'].includes(name));
  r.items={headers:retained.map(x=>x.name),rows:r.items.rows.map(row=>retained.map(x=>row[x.i]))};const before=JSON.stringify(r),text=strFromU8(unzipSync(csvZip(r))['items.csv']);
  expect(text).toContain('"配送方法","参考価格/通常出品価格","商品イメージ1"');expect(text).toContain(`"1089875","0","https://example.com/first.jpg","https://example.com/second.png","${FIXED_NOTICE_IMAGE_URL}"`);expect(JSON.stringify(r)).toBe(before);
 });
 it('준비된 결과가 잘못 변경되어도 공개 필수값은 ZIP 직전에 다시 확인',()=>{
  const r=build({basePriceJpy:200000}, {listingMode:'publish'});r.items.rows[0][r.items.headers.indexOf('商品名')]='';expect(()=>csvZip(r)).toThrow('상품명');
  const badSize=build({basePriceJpy:200000}, {listingMode:'publish'});badSize.colorsizes.rows[0][badSize.colorsizes.headers.indexOf('検索用サイズ')]='';expect(()=>csvZip(badSize)).toThrow('일본 기준');
  const badMode=build();badMode.items.rows[0][2]='停止';expect(()=>csvZip(badMode)).toThrow('출품 방식');
 });
});
describe('사용자가 제공한 공식 코드표',()=>{
 it('서울을 임의 기본값으로 정하지 않고 한국의 000 코드와 서울 001을 보존',()=>{expect(koreaArea).toBe('2002003');expect(koreaCities.map(c=>c.city)).toEqual(['000','001']);expect(buymaCodes.colors).toHaveLength(17);});
 it('전체 브랜드를 읽고 한국어 검색 별칭·일본어·ID로 검색하며 콜라보를 모두 후보로 제시',async()=>{
  const all=await loadBuymaBrands();expect(all).toHaveLength(24524);expect(searchBuymaBrands(all,'아디다스')[0]?.[0]).toBe('105');expect(searchBuymaBrands(all,'サグクラブ')[0]?.[0]).toBe('18636');expect(searchBuymaBrands(all,'1854')[0]?.[1]).toContain('New Balance');
  const product={...emptyProduct(),brand:'adidas × Thug Club'};expect(suggestedBuymaBrands(product,all).map(b=>b[0])).toEqual(['105','18636']);
 });
 it('단일 색만 추천하고 복합색·미확인 색은 사용자 선택을 기다림',()=>{expect(suggestedColorId('Black')).toBe('2');expect(suggestedColorId('Dark Grey')).toBe('3');expect(suggestedColorId('black / white')).toBe('');expect(suggestedColorId('Mystery')).toBe('');});
 it('카테고리가 누락된 구버전 설정은 수량을 삭제하는 대신 내보내기를 차단',()=>{
  for(const categoryId of ['',undefined,'999999']){const result=build({}, {categoryId:categoryId as string});expect(result.errors.join()).toContain('카테고리');expect(()=>csvZip(result)).toThrow();expect(object(result.items.headers,result.items.rows[0])['買付可数量']).toBe('10');}
 });
 it('오류 상품의 모든 사이즈를 일본 기준 코드와 연결하면서 구매 가능 상태를 유지',()=>{
  const result=build({sizes:['XXS','XS','S','M','L','XL','XXL','XXXL'].map(size=>({size,sale:126409}))});expect(result.errors).toEqual([]);
  expect(result.colorsizes.rows.map(row=>row[5])).toEqual(['1','1','2','3','4','5','5','5']);expect(result.colorsizes.rows.every(row=>row[8]==='1'&&row[9]===''&&row[10]==='')).toBe(true);
 });
 it('숫자 의류 사이즈를 ID로 오해하지 않고 수동 선택과 카테고리별 유효성을 검증',()=>{
  expect(recommendedReferenceSize('3301','1')).toBe('');expect(build({sizes:[{size:'1',sale:100}]}).errors.join()).toContain('일본 기준');
  expect(build({sizes:[{size:'1',sale:100,referenceSizeId:'3'}]}).errors).toEqual([]);
  expect(build({sizes:[{size:'1',sale:100,referenceSizeId:'245'}]}).errors.join()).toContain('코드표');
  expect(recommendedReferenceSize('3321','245')).toBe('245');expect(recommendedReferenceSize('3321','24.5cm')).toBe('245');expect(recommendedReferenceSize('3321','US 7')).toBe('');
  expect(buymaCategories.find(c=>c.id==='3301')?.name).toBe('ジャケットその他');expect(buymaReferenceSizes('3341')).toEqual([]);
  expect(build({sizes:[{size:'ONE SIZE',sale:100}]},{categoryId:'3341'}).errors).toEqual([]);
 });
});


describe('기준 사이즈가 없는 상품의 검색용 사이즈 코드',()=>{
 it('크롬하츠 목걸이 오류처럼 빈 코드로 저장된 상품도 0으로 내보내며 기존 입력을 보존',()=>{
  for(const referenceSizeId of [undefined,'',' ','0']){
   const size={size:'ONE SIZE',sale:73340,referenceSizeId};
   const result=build({sizes:[size]},{categoryId:'3360'});
   expect(result.errors).toEqual([]);expect(result.colorsizes.rows[0][3]).toBe('ONE SIZE');expect(result.colorsizes.rows[0][5]).toBe('0');expect(result.colorsizes.rows[0][8]).toBe('1');expect(size.referenceSizeId).toBe(referenceSizeId);
   const csv=strFromU8(unzipSync(csvZip(result))['colorsizes.csv']);expect(csv).toContain('"ONE SIZE","","0"');
  }
 });
 it('기준 사이즈가 없는 유효 카테고리에만 0을 추천하고 잘못된 코드는 차단',()=>{
  for(const categoryId of ['3360','3341','3363'])expect(recommendedReferenceSize(categoryId,'ONE SIZE')).toBe('0');
  for(const categoryId of ['','999999'])expect(recommendedReferenceSize(categoryId,'ONE SIZE')).toBe('');
  expect(build({sizes:[{size:'ONE SIZE',sale:100,referenceSizeId:'3'}]},{categoryId:'3360'}).errors.join()).toContain('코드표');
  expect(build({sizes:[{size:'1',sale:100,referenceSizeId:''}]}).errors.join()).toContain('코드표');
 });
});
