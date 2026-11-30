import {isBuymaThemeId} from './buyma-themes';
import {normalizePurchaseUrl,validShopPurchaseUrl} from './purchase-source';
import {isSupplierOffer,type SupplierOffer} from '../supplier-offer-inbox';
import {zipSync,strToU8} from 'fflate';
import {normalizeSizeName,sortSizeItems} from './size-rows';
import {buymaCodes,colorFamilies,type BuymaBrand} from './buyma-catalog';
import {buymaCategories,buymaReferenceSizes,recommendedReferenceSize} from './buyma-category';
import {FIXED_PURCHASE_NOTICE,buymaTextLength,PRODUCT_COMMENT_LIMIT} from './buyma-description';
import {purchaseDeadline,FIXED_NOTICE_IMAGE_URL} from './buyma-defaults';
import {listingBasePrice,listingOffers,lowestAnalysisPrice,isListingPricingOptions,offerSizeKey,discountConsultationLabel,discountConsultationEligible,type ListingPricingOptions} from './listing-pricing';
import {BUYMA_CSV_TEXT_COLUMNS,normalizeBuymaCsvText,normalizeBuymaCsvTable} from './buyma-safe-text';

export const BUYMA_CSV_MANUAL='https://buyersinfo.buyma.com/?page_id=78343';
export {DEFAULT_DELIVERY_METHOD_ID} from './buyma-delivery';
import {DEFAULT_DELIVERY_METHOD_ID,resolveBuymaDelivery} from './buyma-delivery';
export type CsvListingMode='draft'|'publish';
export const draftItemHeaders=['商品ID','商品管理番号','コントロール','商品名','ブランド','ブランド名','カテゴリ','単価','買付可数量','商品コメント','買付エリア','買付都市','発送エリア','発送都市','関税込み','色サイズ補足','購入期限','配送方法','参考価格/通常出品価格','テーマ','買付先名1','買付先URL1','商品イメージ1'] as const;
export const draftSizeHeaders=['商品ID','商品管理番号','並び順','サイズ名称','サイズ単位','検索用サイズ','色名称','色系統','在庫ステータス','手元に在庫あり数量','色サイズリプレイス'] as const;
export type CsvSizePrice={size:string;sale:number;referenceSizeId?:string;availability?:'available'|'out-of-stock';discountEligible?:boolean};
export type DraftCsvSettings={managementNumber:string;brandId:string;brandName:string;categoryId:string;colorName:string;colorId:string;purchaseArea:string;purchaseCity:string;shippingArea:string;shippingCity:string;listingMode?:CsvListingMode|'auto';themeId?:string};
export function csvListingMode(settings:Pick<DraftCsvSettings,'listingMode'>):CsvListingMode{return settings.listingMode==='publish'?'publish':'draft';}
export type DraftCsvInput={title:string;description:string;splitCommentManual?:boolean;sizes:CsvSizePrice[];excludedStockSizes?:string[];settings:DraftCsvSettings;basePriceJpy?:number|null;pricingOptions?:ListingPricingOptions;imageUrls?:string[];purchaseUrl?:string;supplierPurchase?:SupplierOffer};
export const BUYMA_SIZE_LIMIT=20;
export function buymaSizeLimitError(count:number):string{
 return count>BUYMA_SIZE_LIMIT?`등록 사이즈 ${count}/${BUYMA_SIZE_LIMIT}개 · ${count-BUYMA_SIZE_LIMIT}개 초과. 재고 없는 사이즈도 포함됩니다. 등록 준비에서 출품할 사이즈를 줄여 주세요.`:'';
}
export function draftUnitPrice(input:Pick<DraftCsvInput,'sizes'|'basePriceJpy'|'pricingOptions'>):number|null{
 if(input.basePriceJpy!==undefined)return listingBasePrice(input.basePriceJpy,input.pricingOptions);
 return lowestAnalysisPrice(input.sizes.filter(row=>row.availability!=='out-of-stock').map(row=>row.sale));
}
export function resolveCsvListing(input:Pick<DraftCsvInput,'settings'|'sizes'|'basePriceJpy'|'pricingOptions'>){
 const sizes=sortSizeItems(input.sizes.map(row=>({...row,size:offerSizeKey(normalizeBuymaCsvText(row.size))})),row=>row.size);
 const available=sizes.filter(row=>row.availability!=='out-of-stock');
 const pricing=listingOffers(available,input.basePriceJpy,input.pricingOptions),delivery=resolveBuymaDelivery(pricing.offers,pricing.ready);
 const reasons:string[]=[];
 if(!pricing.ready)reasons.push('상품 기본가와 사이즈별 판매가를 확인한 뒤 출품하세요.');
 if(sizes.length&&!available.length)reasons.push('모든 사이즈가 재고 없음이므로 초안으로 저장합니다.');
 if(delivery.missingAmounts.length)reasons.push('배송방법이 없는 추가요금 '+delivery.missingAmounts.map(amount=>'¥'+amount.toLocaleString('ja-JP')).join(', ')+'은 BUYMA 초안에서 수정하세요.');
 if(delivery.overflowAmounts.length)reasons.push('배송방법이 무료 기본 배송 포함 '+delivery.requiredCount+'개여서 10개 한도를 넘습니다. CSV에는 10개만 포함하며 나머지 추가요금은 BUYMA 초안에서 수정하세요.');
 const requested=input.settings.listingMode,mode:CsvListingMode=requested==='draft'||requested===undefined||!delivery.ready?'draft':requested==='auto'||requested==='publish'?'publish':'draft';
 return {mode,delivery,reasons};
}
export type CsvTable={headers:readonly string[];rows:string[][]};
export type DraftCsvResult={items:CsvTable;colorsizes:CsvTable;minPrice:number|null;errors:string[];warnings:string[]};

export function csvText(table:CsvTable,bom=true){
 const quote=(value:string)=>'"'+value.replace(/\r\n?|\n/g,'\r\n').replace(/"/g,'""')+'"';
 return (bom?'\uFEFF':'')+[...([table.headers,...table.rows])].map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
}
// The publishing adapter must verify anonymous image access before passing URLs here.
export const BUYMA_PRODUCT_IMAGE_LIMIT=19; // BUYMA permits 20 slots; reserve one for the fixed notice.
export function isPublicCsvImageUrl(value:unknown):value is string{
 if(typeof value!=='string'||!value||value!==value.trim()||/[\s\u0000-\u001f\u007f]/.test(value))return false;
 try{
  const u=new URL(value),host=u.hostname.toLowerCase();
  if(u.protocol!=='https:'||u.username||u.password||u.hash||(u.port&&u.port!=='443'))return false;
  if(!host.includes('.')||host.endsWith('.localhost')||host.endsWith('.local')||host.endsWith('.internal')||/^[\d.]+$/.test(host)||host.includes(':'))return false;
  if(['product-finder.example.chatgpt.site','image-studio.example.chatgpt.site'].includes(host))return false;
  if(!/\.(?:jpe?g|png|gif)$/i.test(u.pathname)||/\/(?:signin|login|callback|authorize)(?:[/.]|$)/i.test(u.pathname))return false;
  if([...u.searchParams.keys()].some(k=>/(?:token|auth|credential|password|secret|signature|^(?:key|sig)$)/i.test(k)))return false;
  return true;
 }catch{return false;}
}
export function csvImageUrls(imageUrls:unknown=undefined):string[]{
 if(imageUrls!==undefined&&(!Array.isArray(imageUrls)||imageUrls.some(url=>!isPublicCsvImageUrl(url))))throw Error('상품 사진은 로그인 없이 열리는 HTTPS JPG·PNG·GIF 주소가 필요합니다. 편집본의 원본 주소나 임시 Blob 주소는 사용할 수 없습니다.');
 const productUrls=((imageUrls as string[]|undefined)??[]).filter(url=>url!==FIXED_NOTICE_IMAGE_URL);
 if(productUrls.length>BUYMA_PRODUCT_IMAGE_LIMIT)throw Error('상품 사진은 최대 19장입니다. 공통 안내 이미지 1장을 포함해 BUYMA의 20장 한도에 맞춰 주세요.');
 return [...productUrls,FIXED_NOTICE_IMAGE_URL];
}
export function itemHeadersForImages(count:number):string[]{return [...draftItemHeaders,...Array.from({length:Math.max(0,count-1)},(_,i)=>'商品イメージ'+(i+2))];}
function validateListingRows(items:CsvTable,colorsizes:CsvTable){
 const get=(table:CsvTable,row:string[],name:string)=>(row[table.headers.indexOf(name)]||'').trim();
 for(const row of items.rows){
  const id=get(items,row,'商品管理番号'),rows=colorsizes.rows.filter(r=>get(colorsizes,r,'商品管理番号')===id);
  const sizeLimitError=buymaSizeLimitError(rows.length);
  if(sizeLimitError)throw Error(id+' · '+sizeLimitError);
  const control=get(items,row,'コントロール');
  if(!['下書き','公開'].includes(control))throw Error('출품 방식이 올바르지 않습니다. 초안 또는 바로 출품을 다시 선택하세요.');
  if(!isBuymaThemeId(get(items,row,'テーマ')))throw Error('공식 테마 ID표에서 테마를 다시 선택하세요.');
  const purchaseUrl=get(items,row,'買付先URL1'),purchaseName=get(items,row,'買付先名1');
  if(purchaseName&&purchaseName!=='KREAM'){
   if(!validShopPurchaseUrl(purchaseUrl))throw Error('구매처 URL을 확인하세요.');
  }else normalizePurchaseUrl(purchaseUrl);
  if(control!=='公開')continue;
  for(const [name,label] of [['商品管理番号','상품관리번호'],['商品名','상품명'],['ブランド','브랜드'],['カテゴリ','카테고리'],['単価','판매가'],['買付可数量','구매 가능 수량'],['商品コメント','상품 설명'],['買付エリア','구매 지역'],['買付都市','구매 도시'],['発送エリア','발송 지역'],['発送都市','발송 도시'],['購入期限','구매기한'],['配送方法','배송방법'],['参考価格/通常出品価格','참고가격 설정'],['商品イメージ1','이미지']])if(!get(items,row,name))throw Error(`바로 출품하려면 ${label}을 입력하세요.`);
  if(get(items,row,'ブランド')==='0'&&!get(items,row,'ブランド名'))throw Error('바로 출품하려면 직접 입력 브랜드명을 확인하세요.');
  for(const name of ['単価','買付可数量']){const n=Number(get(items,row,name));if(!Number.isSafeInteger(n)||n<=0)throw Error('바로 출품하려면 판매가와 구매 가능 수량은 0보다 큰 정수여야 합니다.');}
  const methods=get(items,row,'配送方法').split('_');
  if(methods.length>10||methods.some(id=>!/^\d+$/.test(id)))throw Error('배송방법 ID는 숫자이며 여러 개는 밑줄로 구분하여 최대 10개까지 입력할 수 있습니다.');
  if(!rows.length||rows.some(size=>!get(colorsizes,size,'検索用サイズ')))throw Error('바로 출품하려면 사이즈별 일본 기준 사이즈를 확인하세요.');
 }
}
export function csvZip(result:DraftCsvResult,now:Date=new Date()){
 if(result.errors.length)throw new Error(result.errors[0]);
 // Refresh at download time, including a tab left open overnight and old batch entries.
 const deadlineIndex=result.items.headers.indexOf('購入期限'),deadline=purchaseDeadline(now);
 if(deadlineIndex<0)throw new Error('구매기한 항목이 없습니다. 화면을 새로고침한 뒤 다시 다운로드하세요.');
 const imageColumns=result.items.headers.flatMap((name,index)=>{const match=/^商品イメージ(\d+)$/.exec(name);return match?[{number:Number(match[1]),index}]:[];}).sort((a,b)=>a.number-b.number);
 if(imageColumns.some((col,i)=>col.number!==i+1||col.number>20))throw Error('상품 이미지 항목은 1~20 순서로 빠짐없이 구성해야 합니다.');
 const imageIndices=new Set(imageColumns.map(col=>col.index));
 const imageRows=result.items.rows.map(row=>{
  const urls=imageColumns.map(col=>row[col.index]||'');
  let last=urls.length-1;while(last>=0&&!urls[last])last--;
  if(urls.slice(0,last+1).some(url=>!url))throw Error('상품 이미지 주소 사이에 빈칸이 있습니다. 사진 순서를 확인하세요.');
  return csvImageUrls(urls.filter(Boolean));
 });
 const count=Math.max(1,...imageRows.map(row=>row.length));
 // Add newly required common fields to prepared results from older tabs without mutating them.
 const defaults=[['配送方法',DEFAULT_DELIVERY_METHOD_ID],['参考価格/通常出品価格','0']] as const;
 const missing=defaults.filter(([name])=>!result.items.headers.includes(name));
 const headers=[...result.items.headers.filter((_,i)=>!imageIndices.has(i)),...missing.map(([name])=>name),...Array.from({length:count},(_,i)=>'商品イメージ'+(i+1))];
 const items={headers,rows:result.items.rows.map((row,index)=>{
  const values=result.items.headers.flatMap((name,i)=>imageIndices.has(i)?[]:[i===deadlineIndex?deadline:row[i]||defaults.find(([key])=>key===name)?.[1]||'']);
  return [...values,...missing.map(([,value])=>value),...imageRows[index],...Array(count-imageRows[index].length).fill('')];
 })};
 const safeItems=normalizeBuymaCsvTable(items),safeSizes=normalizeBuymaCsvTable(result.colorsizes);
 validateListingRows(safeItems,safeSizes);
 for(const table of [safeItems,safeSizes])for(const row of table.rows)for(let index=0;index<row.length;index++)if(BUYMA_CSV_TEXT_COLUMNS.has(table.headers[index])&&/^[\s\uFEFF]*[=+@-]/.test(row[index]))throw Error('CSV 문자 정리 후 수식으로 해석될 수 있는 값이 있습니다. 상품명·설명·색상·사이즈를 확인하세요.');
 return zipSync({'items.csv':strToU8(csvText(safeItems)),'colorsizes.csv':strToU8(csvText(safeSizes))},{level:0});
}
export function newManagementNumber(now=Date.now(),random:string=crypto.randomUUID()){return 'PF-'+now.toString(36).toUpperCase()+'-'+random.replace(/-/g,'').slice(0,8).toUpperCase();}
export function csvFilename(managementNumber:string,mode:CsvListingMode='draft'){return `BUYMA-${mode==='publish'?'publish':'draft'}-`+managementNumber.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,60)+'.zip';}
export function buildDraftCsv(input:DraftCsvInput,brands:readonly BuymaBrand[]):DraftCsvResult{
 const normalizedFields:string[]=[];
 const safe=(label:string,value:string)=>{const normalized=normalizeBuymaCsvText(value);if(normalized!==value)normalizedFields.push(label);return normalized;};
 input={...input,title:safe('상품명',input.title),description:safe('상품 설명',input.description),settings:{...input.settings,brandName:safe('브랜드명',input.settings.brandName),colorName:safe('색 명칭',input.settings.colorName)},sizes:input.sizes.map(row=>({...row,size:safe('사이즈명',row.size)}))};
 const s=input.settings,errors:string[]=[],warnings:string[]=normalizedFields.length?[`CSV의 ${[...new Set(normalizedFields)].join('·')}에서 악센트 영문을 일반 영문으로 바꾸고 상표 기호·이모지를 정리했습니다. 입력 원문은 유지됩니다. 다운로드 전 CSV 미리보기를 확인하세요.`]:[],management=s.managementNumber.trim(),notice=FIXED_PURCHASE_NOTICE;
 const resolved=resolveCsvListing(input),publish=resolved.mode==='publish';
 let purchaseUrl='',purchaseName='';
 if(input.supplierPurchase!==undefined){
  if(isSupplierOffer(input.supplierPurchase)&&input.supplierPurchase.inStock&&validShopPurchaseUrl(input.supplierPurchase.url)){
   purchaseUrl=input.supplierPurchase.url;
   const name=normalizeBuymaCsvText(input.supplierPurchase.shopName).trim();
   purchaseName=name&&name!=='KREAM'&&!/^[=+@-]/.test(name)?name:new URL(purchaseUrl).hostname;
  }else errors.push('적용한 구매처 가격과 상품 주소를 다시 확인하세요.');
 }else try{purchaseUrl=normalizePurchaseUrl(input.purchaseUrl);purchaseName=purchaseUrl?'KREAM':'';}catch(error){errors.push((error as Error).message);}
 if(input.pricingOptions!==undefined&&!isListingPricingOptions(input.pricingOptions))errors.push('추가요금 설정을 확인하세요. 수동 추가요금은 0 이상 정수 엔화로 입력하세요.');
 if(!isBuymaThemeId(s.themeId))errors.push('공식 테마 ID표에서 테마를 다시 선택하세요.');
 if(s.listingMode==='auto'||s.listingMode==='publish')warnings.push(...resolved.reasons);
 else if(input.basePriceJpy!==undefined)warnings.push(...resolved.reasons);
 if(s.listingMode!==undefined&&s.listingMode!=='draft'&&s.listingMode!=='publish'&&s.listingMode!=='auto')errors.push('출품 방식이 올바르지 않습니다. 초안 또는 바로 출품을 다시 선택하세요.');
 let images=[FIXED_NOTICE_IMAGE_URL];try{images=csvImageUrls(input.imageUrls);}catch(error){errors.push((error as Error).message);}
 const code=(value:string)=>value.trim();
 if(!management||!/^[-_a-zA-Z0-9]+$/.test(management)||management.length>50)errors.push('상품관리번호는 영문·숫자·하이픈·밑줄로 1~50자 이내로 입력하세요.');
 const sizes=sortSizeItems(input.sizes.map(row=>({...row,size:offerSizeKey(row.size)})),row=>row.size);
 const sizeLimitError=buymaSizeLimitError(sizes.length);
 if(sizeLimitError)errors.push(sizeLimitError);
 const hasBasePrice=input.basePriceJpy!==undefined;
 const available=sizes.filter(row=>row.availability!=='out-of-stock'),pricing=listingOffers(available,input.basePriceJpy,input.pricingOptions);
 const offers=new Map(available.map((row,i)=>[row.size,pricing.offers[i]]));
 if(hasBasePrice&&pricing.basePriceJpy===null)errors.push('등록 준비의 상품 기본 판매가를 확인하세요. 반올림 후에도 1엔 이상인 정수가 필요합니다.');
 const category=buymaCategories.find(c=>c.id===code(s.categoryId||'')),referenceSizes=buymaReferenceSizes(category?.id||'');
 if(!category)errors.push('색·사이즈와 구매 가능 수량을 등록하려면 BUYMA 카테고리를 선택하세요.');
 if(category?.restricted)warnings.push('선택한 카테고리는 코드표에 출품 제한이 표시되어 있습니다. BUYMA에서 확인하세요.');
 // Older saved batches contain an explicit empty ID for accessories and bags.
 const reference=(row:CsvSizePrice)=>category&&!referenceSizes.length?(row.referenceSizeId?.trim()||'0'):(row.referenceSizeId??recommendedReferenceSize(category?.id||'',row.size));
 if(category&&sizes.some(row=>referenceSizes.length?!referenceSizes.some(o=>o.id===reference(row)):reference(row)!=='0'))errors.push('사이즈별 일본 기준 사이즈를 선택한 카테고리의 코드표에 맞게 확인하세요.');
 if(!sizes.length)errors.push('위 표에서 판매가가 계산된 사이즈를 하나 이상 선택하세요.');
 if(sizes.some(row=>!row.size||(row.availability!=='out-of-stock'&&(!Number.isSafeInteger(row.sale)||row.sale<=0)&&!(hasBasePrice&&offers.get(row.size)?.rule==='manual'&&offers.get(row.size)?.totalJpy!==null))))errors.push('사이즈명과 분석 판매가 또는 수동 추가요금을 확인하세요.');
 if(sizes.some(row=>row.availability!==undefined&&!['available','out-of-stock'].includes(row.availability)))errors.push('사이즈별 재고 상태를 확인하세요.');
 if(pricing.offers.some(row=>row.rule==='manual'&&row.totalJpy===null))errors.push('수동 추가요금과 상품 기본가를 확인하세요. 추가요금은 0 이상 정수 엔화로 입력하세요.');
 if(new Set(sizes.map(row=>normalizeSizeName(row.size))).size!==sizes.length)errors.push('추가요금 문구를 제외한 사이즈명이 중복됩니다. 원가 표에서 이름을 수정하세요.');
 for(const [label,value] of [['브랜드',s.brandId],['색 계통',s.colorId],['구매 지역',s.purchaseArea],['구매 도시',s.purchaseCity],['발송 지역',s.shippingArea],['발송 도시',s.shippingCity]])if(value&&!/^\d+$/.test(code(value)))errors.push(label+' 코드는 숫자로 입력하세요.');
 if(!code(s.colorName))errors.push('색 명칭을 입력하세요. 색을 지정하지 않으면 ‘色指定なし’를 입력하세요.');
 if([...s.colorName].reduce((sum,ch)=>sum+(ch.codePointAt(0)!>255?2:1),0)>26)errors.push('색 명칭은 전각 13자·반각 26자 이내로 줄이세요.');
 if(!code(s.colorId))errors.push('색 계통을 선택하세요.');
 else if(!colorFamilies.some(c=>c.id===code(s.colorId)))errors.push('공식 코드표에 없는 색 계통입니다. 다시 선택하세요.');
 if(code(s.colorName)==='色指定なし'&&code(s.colorId)!=='0')errors.push('색 지정 없음은 색 계통도 지정 없음(0)으로 선택하세요.');
 if(code(s.colorId)==='0'&&code(s.colorName)!=='色指定なし')errors.push('색 계통 지정 없음(0)을 사용할 때는 색 명칭을 色指定なし로 입력하세요.');
 if(!code(s.brandId))(publish?errors:warnings).push(publish?'바로 출품하려면 대표 브랜드를 선택하세요.':'브랜드가 비어 있어 BUYMA 초안에서 선택해야 합니다.');
 const brand=brands.find(b=>b[0]===code(s.brandId));
 if(code(s.brandId)&&code(s.brandId)!=='0'&&!brand)errors.push('공식 코드표에서 브랜드를 다시 선택하세요.');
 if(brand?.[2])warnings.push('선택한 브랜드는 코드표에 출품 제한이 표시되어 있습니다. BUYMA에서 출품 가능 여부를 확인하세요.');
 if(code(s.brandId)==='0'&&!code(s.brandName))errors.push('브랜드 코드 0을 사용할 때는 브랜드명을 입력하세요.');
 if(!input.title.trim())(publish?errors:warnings).push(publish?'바로 출품하려면 일본어 상품명을 입력하세요.':'상품명이 비어 있어 BUYMA 초안에서 입력해야 합니다.');
 if(!input.description.trim())(publish?errors:warnings).push(publish?'바로 출품하려면 일본어 상품 설명을 입력하세요.':'상품 코멘트에 넣을 상품 설명이 비어 있습니다.');
 if(buymaTextLength(input.description.trim())>PRODUCT_COMMENT_LIMIT)errors.push('상품 설명(商品コメント)은 반각 3,000자 이내로 줄이세요. 일본어 전각 문자는 2자로 계산합니다.');
 if(!code(s.purchaseArea)||!code(s.purchaseCity))errors.push('구매 지역과 도시를 선택하세요.');
 if(!code(s.shippingArea)||!code(s.shippingCity))errors.push('관세 선불에 사용할 해외 발송 지역과 도시를 선택하세요.');
 for(const [label,area,city] of [['구매',s.purchaseArea,s.purchaseCity],['발송',s.shippingArea,s.shippingCity]]){
  const place=buymaCodes.areas.find(a=>a.area===code(area)&&a.city===code(city));
  if(area&&city&&!place)errors.push(label+' 지역·도시 조합이 공식 코드표와 다릅니다.');
  if(label==='발송'&&place?.group==='日本')errors.push('관세 선불은 일본 외 지역에서 발송할 때 사용할 수 있습니다.');
 }
 for(const [label,value] of [['상품명',input.title],['상품 설명',input.description],['구매 전 주의사항',notice],['브랜드명',s.brandName],['색 명칭',s.colorName],...sizes.map(row=>['사이즈명',row.size])])if(/^[\s\uFEFF]*[=+@-]/.test(value))errors.push(label+'의 첫 문자가 수식으로 인식될 수 있습니다. 일반 문자로 시작하도록 수정하세요.');
 const minPrice=draftUnitPrice(input);
 if(hasBasePrice&&available.length&&!pricing.ready&&!errors.some(e=>e.includes('판매가')))errors.push('반올림한 사이즈 판매가를 확인하세요. 0엔 이하 가격은 사용할 수 없습니다.');

 if(input.pricingOptions&&pricing.inquiryCount>0)warnings.push(`문의 표시 ${pricing.inquiryCount}개는 가격 확정 전 상태입니다. CSV의 구매 가능 상태는 유지되므로 BUYMA에서 가격·구매 가능 여부를 확인하세요.`);
 if(input.pricingOptions&&pricing.halfOrMore)warnings.push(`실제 추가요금 대상 ${pricing.actualExtraCount}/${pricing.total}개(문의 포함)로 절반 이상입니다. 문의 문구로 제한이 해소되지는 않습니다. 기본가·추가금 면제·포함 사이즈를 조정하거나 가격별로 나누어 출품하세요.`);
 const items:CsvTable={headers:itemHeadersForImages(images.length),rows:[['',management,publish?'公開':'下書き',input.title.trim(),code(s.brandId),code(s.brandId)==='0'?s.brandName.trim():'',code(s.categoryId||''),minPrice===null?'':String(minPrice),'10',input.description.trim(),code(s.purchaseArea),code(s.purchaseCity),code(s.shippingArea),code(s.shippingCity),'1',notice.trim(),purchaseDeadline(),resolved.delivery.ids.join('_'),'0',typeof s.themeId==='string'?s.themeId:'',purchaseName,purchaseUrl,...images]]};
 const colorsizes:CsvTable={headers:draftSizeHeaders,rows:sizes.map((row,i)=>['',management,String(i+1),discountConsultationLabel(hasBasePrice&&row.availability!=='out-of-stock'?offers.get(row.size)!.label:offerSizeKey(row.size),discountConsultationEligible(row.size,row.discountEligible===true,row.availability==='out-of-stock',input.pricingOptions)),'',reference(row),s.colorName.trim(),code(s.colorId),row.availability==='out-of-stock'?'0':'1','',''])};
 return {items,colorsizes,minPrice,errors:[...new Set(errors)],warnings};
}
