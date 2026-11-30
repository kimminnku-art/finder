import {BATCH_LIMIT,type BatchSaveAction} from '../core/batch-listing';
import {BuymaThemePicker} from './BuymaThemePicker';
import {FixedExportDefaults} from './FixedExportDefaults';
import {purchaseDeadline} from '../core/buyma-defaults';
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {prepareCsvPhotoExports,csvPhotoProgressText} from '../core/csv-photo-export';
import {browserStorage} from '../core/storage';
import {listingStorageKey,registrationSizeLabel} from '../core/registration';
import {buildDraftCsv,buymaSizeLimitError,csvFilename,csvZip,newManagementNumber,BUYMA_CSV_MANUAL,resolveCsvListing,DEFAULT_DELIVERY_METHOD_ID,type CsvSizePrice,type DraftCsvSettings,type DraftCsvInput} from '../core/buyma-csv';
import {buymaCodes,koreaArea,koreaCities,colorFamilies,loadBuymaBrands,searchBuymaBrands,suggestedBuymaBrands,suggestedColorId,type BuymaBrand} from '../core/buyma-catalog';
import {brandLabel,productBrands} from '../core/brands';
import {buymaCategories,buymaCategoryLabel,buymaReferenceSizes,csvCategoryMatches,recommendedReferenceSize} from '../core/buyma-category';
import type {Product} from '../core/types';
import {offerSizeKey,type ListingPricingOptions} from '../core/listing-pricing';

type Props={supplierPurchase?:DraftCsvInput['supplierPurchase'];product:Product;purchaseUrl?:string;title:string;description:string;exportDescription?:string;sizes:CsvSizePrice[];excludedStockSizes?:string[];onEditSizes?:()=>void;basePriceJpy:number|null;pricingOptions:ListingPricingOptions;onBatchAdd:(draft:DraftCsvInput,action?:BatchSaveAction)=>void;inBatch:boolean;batchTab?:string;renderPriceGroups?:(draft:DraftCsvInput)=>ReactNode;onDraftChange?:(draft:DraftCsvInput)=>void};
const cityLabel=(city:{city:string;name:string})=>city.city==='000'?'한국 (도시 미지정)':city.name==='ソウル'?'서울':city.name;
export function BuymaCsvExport({product,purchaseUrl,supplierPurchase,title,description,exportDescription=description,sizes,excludedStockSizes,onEditSizes,basePriceJpy,pricingOptions,onBatchAdd,inBatch,batchTab,renderPriceGroups,onDraftChange}:Props){
 const storageKey='pf.csv.v1:'+listingStorageKey(product);
 const [exporting,setExporting]=useState(false),exportRequest=useRef<AbortController|null>(null),activeExportKey=useRef(storageKey);
 activeExportKey.current=storageKey;
 useEffect(()=>{setExporting(false);return()=>{exportRequest.current?.abort();exportRequest.current=null;};},[storageKey]);
 const [settings,setSettings]=useState<DraftCsvSettings>(()=>{
  const saved=browserStorage.read<unknown>(storageKey,{}),defaults:DraftCsvSettings={managementNumber:newManagementNumber(),brandId:'',brandName:brandLabel(product),categoryId:product.buymaCategoryId||'',themeId:'0',colorName:product.color,colorId:suggestedColorId(product.color),purchaseArea:koreaArea,purchaseCity:'000',shippingArea:koreaArea,shippingCity:'000'};
  if(saved&&typeof saved==='object'&&!Array.isArray(saved))for(const key of Object.keys(defaults) as (keyof Omit<DraftCsvSettings,'listingMode'>)[])if(typeof (saved as Record<string,unknown>)[key]==='string')defaults[key]=(saved as Record<string,string>)[key];
  return {...defaults,purchaseArea:koreaArea,shippingArea:koreaArea,listingMode:saved&&typeof saved==='object'&&'listingMode' in saved&&(saved.listingMode==='publish'||saved.listingMode==='draft')?saved.listingMode:'auto'};
 });
 const [brands,setBrands]=useState<BuymaBrand[]|null>(null),[loadError,setLoadError]=useState(''),[loadAttempt,setLoadAttempt]=useState(0),[query,setQuery]=useState(''),[status,setStatus]=useState(''),[saveError,setSaveError]=useState('');
 const [categoryQuery,setCategoryQuery]=useState(''),[categoryStatus,setCategoryStatus]=useState(''),[categoryAttempt,setCategoryAttempt]=useState(0);
 const [sizeOverrides,setSizeOverrides]=useState<Record<string,string>>(()=>{const saved=browserStorage.read<unknown>(storageKey+':sizes',{});return saved&&typeof saved==='object'&&!Array.isArray(saved)?Object.fromEntries(Object.entries(saved).filter(([,v])=>typeof v==='string')):{};});
 useEffect(()=>{
  if(settings.categoryId)return;
  if(product.buymaCategoryId&&buymaCategories.some(c=>c.id===product.buymaCategoryId)){setSettings(old=>old.categoryId?old:{...old,categoryId:product.buymaCategoryId!});return;}
  if(!/^https:\/\/(?:www\.)?buyma\.com\/item\/\d+\/?(?:\?.*)?$/.test(product.url))return;
  let active=true;const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),25000);setCategoryStatus('원본 상품에서 카테고리 확인 중…');
  void fetch('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:product.url}),signal:controller.signal}).then(r=>r.json()).then(data=>{
   if(!active)return;const id=data?.ok&&data.product?.buymaCategoryId;
   if(!id||!buymaCategories.some(c=>c.id===id))throw new Error('missing');
   setSettings(old=>old.categoryId?old:{...old,categoryId:id});setCategoryStatus('원본 상품의 BUYMA 카테고리를 가져왔습니다.');
  }).catch(()=>{if(active)setCategoryStatus('원본 카테고리를 확인하지 못했습니다. 아래에서 직접 선택하세요.');}).finally(()=>clearTimeout(timeout));
  return()=>{active=false;controller.abort();clearTimeout(timeout);};
 },[product.url,product.buymaCategoryId,categoryAttempt]);
 useEffect(()=>{let active=true;setLoadError('');void loadBuymaBrands().then(value=>{if(!active)return;setBrands(value);const suggestions=suggestedBuymaBrands(product,value);if(suggestions.length===1)setSettings(old=>old.brandId?old:{...old,brandId:suggestions[0][0]});}).catch(()=>{if(active)setLoadError('브랜드 코드표를 불러오지 못했습니다. 다시 시도하세요.');});return()=>{active=false;};},[product,loadAttempt]);
 useEffect(()=>{const saved=browserStorage.write(storageKey,settings),savedSizes=browserStorage.write(storageKey+':sizes',sizeOverrides);setSaveError(saved&&savedSizes?'':'CSV 설정을 저장하지 못했습니다. 이 화면을 떠나기 전에 파일을 내려받으세요.');},[storageKey,settings,sizeOverrides]);
 const referenceSizes=buymaReferenceSizes(settings.categoryId);
 const exportSizes=sizes.map(row=>({...row,size:registrationSizeLabel(row.size),referenceSizeId:sizeOverrides[settings.categoryId+'|'+registrationSizeLabel(row.size)]??recommendedReferenceSize(settings.categoryId,row.size)}));
 const draft:DraftCsvInput={title,description,sizes:exportSizes,settings,basePriceJpy,pricingOptions,purchaseUrl,supplierPurchase,excludedStockSizes};
 const draftSnapshot=JSON.stringify(draft);
 const sizeLimitError=buymaSizeLimitError(exportSizes.length);
 useEffect(()=>{onDraftChange?.(JSON.parse(draftSnapshot));},[draftSnapshot,onDraftChange]);
 const resolution=resolveCsvListing(draft),mode=resolution.mode,modeLabel=mode==='publish'?'바로 출품':'초안';
 const exportDraft={...draft,description:exportDescription};
 const result=buildDraftCsv(exportDraft,brands||[]);
 const categoryMatches=csvCategoryMatches(categoryQuery),selectedCategory=buymaCategories.find(c=>c.id===settings.categoryId);
 const categoryOptions=selectedCategory&&!categoryMatches.includes(selectedCategory)?[selectedCategory,...categoryMatches]:categoryMatches;
 const suggestions=useMemo(()=>brands?suggestedBuymaBrands(product,brands):[],[product,brands]);
 const matches=useMemo(()=>brands?searchBuymaBrands(brands,query):[],[brands,query]);
 const selectedBrand=brands?.find(b=>b[0]===settings.brandId);
 function edit<K extends keyof DraftCsvSettings>(key:K,value:DraftCsvSettings[K]){setSettings(old=>({...old,[key]:value}));setStatus('');}
 function selectBrand(brand:BuymaBrand){edit('brandId',brand[0]);setQuery('');}
 async function download(){
  if(!brands||result.errors.length||exportRequest.current)return;
  const controller=new AbortController(),requestKey=storageKey;exportRequest.current=controller;setExporting(true);setStatus('등록 준비에서 선택한 사진을 확인하고 있습니다…');
  const snapshot=structuredClone({product,draft:exportDraft});
  try{
   const photos=await prepareCsvPhotoExports([{managementNumber:snapshot.draft.settings.managementNumber,product:snapshot.product,label:snapshot.draft.title||snapshot.product.name}],{signal:controller.signal,onProgress:progress=>{if(exportRequest.current===controller&&activeExportKey.current===requestKey)setStatus(csvPhotoProgressText(progress));}});
   if(controller.signal.aborted||exportRequest.current!==controller||activeExportKey.current!==requestKey)return;
   const prepared=buildDraftCsv({...snapshot.draft,imageUrls:photos.imageUrlsByManagementNumber.get(snapshot.draft.settings.managementNumber.trim())||[]},brands);
   const bytes=csvZip(prepared),blob=new Blob([new Uint8Array(bytes)],{type:'application/zip'}),url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download=csvFilename(snapshot.draft.settings.managementNumber,resolveCsvListing(snapshot.draft).mode);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
   setStatus((photos.total?photos.total+'장 상품 사진과 안내 이미지를 포함했습니다. ':'선택한 상품 사진이 없어 안내 이미지만 포함했습니다. ')+(photos.reused?'변경 없는 '+photos.reused+'장 주소를 재사용했습니다. ':'')+(resolveCsvListing(snapshot.draft).mode==='publish'?'ZIP을 그대로 업로드하면 초안을 거치지 않고 공개 출품됩니다. BUYMA 처리 결과에서 확인하세요.':'ZIP은 압축을 풀지 않고 그대로 올리세요. BUYMA 처리 결과에서 초안 등록 여부를 확인하세요.'));
  }catch(error){if(!controller.signal.aborted&&exportRequest.current===controller&&activeExportKey.current===requestKey)setStatus((error as Error).message||'사진과 ZIP을 준비하지 못했습니다. 다시 시도하세요.');}
  finally{if(exportRequest.current===controller){exportRequest.current=null;setExporting(false);}}
 }
 return <><fieldset disabled={exporting} style={{border:0,padding:0,margin:0,minWidth:0}}>{renderPriceGroups?.(draft)}</fieldset><section id="registration-csv" className="registration-section csv-section" aria-labelledby="csv-heading"><fieldset disabled={exporting} aria-label="BUYMA CSV 내보내기 설정" style={{border:0,padding:0,margin:0,minWidth:0}}>
  <div className="registration-section-head"><div><span className="registration-step">5</span><h2 id="csv-heading">개별 출품 · BUYMA CSV</h2><span className="csv-draft-badge">{mode==='publish'?'바로 출품 · 公開':'초안 · 下書き'}</span></div></div>
  <p className="registration-hint">상품 설명은 商品コメント에, 고정 구매 전 주의사항은 色サイズ補足에 넣습니다. 위 상품명·선택한 사이즈와 함께 파일로 만듭니다. 등록 준비에서 체크한 사진은 현재 순서대로 공개 이미지 주소로 저장해 CSV에 넣습니다. 아래에서 이 상품의 출품 방식을 선택하세요. 파일 다운로드만으로 BUYMA에 전송되지는 않습니다.</p>
  <fieldset className="csv-details csv-mode"><legend>이 상품의 출품 방식</legend><div className="csv-grid">
   <label className="field"><span><input type="radio" name="csv-listing-mode" checked={settings.listingMode==='auto'} onChange={()=>edit('listingMode','auto')}/> 배송방법에 따라 자동 선택</span><small>모든 추가금의 배송방법이 있으면 바로 출품, 없으면 초안으로 준비합니다.</small></label>
   <label className="field"><span><input type="radio" name="csv-listing-mode" checked={settings.listingMode==='draft'} onChange={()=>edit('listingMode','draft')}/> 초안으로 저장</span><small>BUYMA에 업로드한 뒤 초안에서 내용을 확인합니다.</small></label>
   <label className="field"><span><input type="radio" name="csv-listing-mode" checked={settings.listingMode==='publish'} onChange={()=>edit('listingMode','publish')}/> 바로 출품</span><small>배송방법이 모두 연결되면 공개됩니다. 없는 금액이나 10개 초과가 있으면 초안으로 준비합니다.</small></label>
  </div><p className="registration-hint">상품별로 저장됩니다. 일괄 출품에서도 같은 기준으로 계산합니다. 기존에 직접 선택한 초안·바로 출품 설정은 유지됩니다.</p></fieldset>
  <div className="csv-details" aria-label="공통 배송방법"><b>배송방법 · 사가와익스프레스(글로벌)</b><p>한국에서 발송 · 추적 있음 · 배송비 ¥0 · 주문 완료 후 6~14일</p><p>배송방법 ID <strong>{DEFAULT_DELIVERY_METHOD_ID}</strong> · 초안과 바로 출품에 공통 적용</p><p><b>현재 파일: {modeLabel}</b> · 배송방법 {resolution.delivery.ids.length}개 자동 포함</p><ul>{resolution.delivery.methods.map(method=><li key={method.id}>¥{method.amountJpy.toLocaleString('ja-JP')} · ID {method.id}{method.sizes.length?' · '+method.sizes.join(', '):' · 기본 배송'}</li>)}</ul>{resolution.reasons.length>0&&<p role="status" className="profit-warning">{resolution.reasons.join(' ')}</p>}<small>제공한 배송비와 정확히 일치하는 ID만 넣습니다. 없는 금액을 다른 요금으로 바꾸지 않습니다. 기본 배송을 포함해 상품당 최대 10개입니다.</small></div>
  <div className="csv-summary"><div><small>상품 단가 · 옵션 적용 후 기본가</small><strong>{result.minPrice===null?'판매가 입력 필요':'¥'+result.minPrice.toLocaleString('ja-JP')}</strong></div><div><small>구매 가능 수량</small><b>10개</b></div><div><small>재고 상태</small><b>구매 가능 {exportSizes.filter(row=>row.availability!=='out-of-stock').length}개 · 재고 없음 {exportSizes.filter(row=>row.availability==='out-of-stock').length}개</b></div><div><small>관세</small><b>포함 · 선불</b></div></div>
  <p className="registration-hint"><b>구매기한 90일 고정</b> · 오늘 다운로드 시 {purchaseDeadline()}까지. 파일을 받을 때마다 일본 날짜 기준 90일 뒤로 자동 설정됩니다.</p>
  <FixedExportDefaults/>
  <div id="registration-category" className="csv-category">
   <label className="field"><span>BUYMA 카테고리 · 색·사이즈 등록에 필요</span><input aria-label="CSV 카테고리 검색" value={categoryQuery} onChange={e=>setCategoryQuery(e.target.value)} placeholder="카테고리명 또는 ID 검색 · 예: 후드, 자켓, 3301"/></label>
   <label className="field"><span className="sr-only">CSV 카테고리</span><select aria-label="CSV 카테고리" value={settings.categoryId} onChange={e=>{edit('categoryId',e.target.value);setCategoryStatus('직접 선택한 카테고리입니다.');}}><option value="">카테고리를 선택하세요</option>{categoryOptions.map(c=><option key={c.id} value={c.id}>{c.path} / {c.name} ({c.id})</option>)}</select></label>
   {selectedCategory&&<p className="registration-hint">{buymaCategoryLabel(settings.categoryId)}</p>}
   {categoryStatus&&<p className="registration-hint" role="status">{categoryStatus}</p>}
   {!settings.categoryId&&/^https:\/\/(?:www\.)?buyma\.com\//.test(product.url)&&<button className="text-button" onClick={()=>setCategoryAttempt(n=>n+1)}>원본 카테고리 다시 확인</button>}
  </div>
  <BuymaThemePicker value={settings.themeId} onChange={id=>edit('themeId',id)}/>
  <div id="registration-brand" className="csv-brand-field">
   <label className="field"><span>대표 브랜드 검색</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="영문·일본어 브랜드명 또는 ID 검색" autoComplete="off" aria-label="CSV 브랜드 검색" disabled={!brands}/></label>
   <p className="csv-current-brand">선택: <b>{selectedBrand?.[1]||(settings.brandId==='0'?'브랜드 목록에 없음':(mode==='publish'?'미선택 · 바로 출품에 필수':'미선택 · BUYMA 초안에서 선택 가능'))}</b>{selectedBrand&&<small> ID {selectedBrand[0]}</small>} {settings.brandId&&<button className="text-button" onClick={()=>edit('brandId','')}>선택 해제</button>}</p>
   {!brands&&!loadError&&<p role="status" className="registration-hint">공식 브랜드 코드표 불러오는 중…</p>}
   {loadError&&<p role="alert" className="error-text">{loadError} <button onClick={()=>setLoadAttempt(n=>n+1)}>다시 불러오기</button></p>}
   {!!suggestions.length&&!query&&<div className="csv-brand-options" aria-label="상품 브랜드 후보">{suggestions.map(b=><button key={b[0]} className={b[0]===settings.brandId?'csv-selected':''} onClick={()=>selectBrand(b)}>{b[1]}{b[2]?' · 출품 제한 표시':''}</button>)}</div>}
   {query&&brands&&<div className="csv-brand-results" aria-label="브랜드 검색 결과">{matches.length?matches.map(b=><button key={b[0]} onClick={()=>selectBrand(b)}><span>{b[1]}{b[2]?' · 출품 제한 표시':''}</span><small>{b[0]}</small></button>):<p>일치하는 브랜드가 없습니다. 영문 이름으로 검색해 보세요.</p>}{matches.length===40&&<p>최대 40개를 표시합니다. 검색어를 더 입력하면 좁힐 수 있습니다.</p>}</div>}
   {productBrands(product).length>1&&<p className="registration-hint">콜라보 브랜드: {brandLabel(product)}. CSV 브랜드 항목에는 대표 브랜드 하나를 선택하세요. 다른 참여 브랜드는 상품명·설명에 유지하세요.</p>}
   <button className="text-button" onClick={()=>edit('brandId','0')}>목록에 없는 브랜드 직접 입력</button>
   {settings.brandId==='0'&&<label className="field"><span>직접 입력할 브랜드명</span><input aria-label="CSV 직접 입력 브랜드명" value={settings.brandName} onChange={e=>edit('brandName',e.target.value)}/></label>}
  </div>
  <div className="csv-grid">
   <label id="registration-color" className="field"><span>색 명칭 · 상품의 색</span><input aria-label="CSV 색 명칭" value={settings.colorName} onChange={e=>edit('colorName',e.target.value)} placeholder="예: ブラック"/></label>
   <label className="field"><span>색 계통</span><select aria-label="CSV 색 계통" value={settings.colorId} onChange={e=>{edit('colorId',e.target.value);if(e.target.value==='0')edit('colorName','色指定なし');}}><option value="">직접 선택하세요</option>{colorFamilies.map(c=><option key={c.id} value={c.id}>{c.labelKo}</option>)}</select></label>
   <label className="field"><span>구매 지역 · 도시</span><select aria-label="CSV 구매 도시" value={settings.purchaseCity} onChange={e=>edit('purchaseCity',e.target.value)}>{koreaCities.map(c=><option key={c.city} value={c.city}>{cityLabel(c)}</option>)}</select></label>
   <label className="field"><span>발송 지역 · 도시</span><select aria-label="CSV 발송 도시" value={settings.shippingCity} onChange={e=>edit('shippingCity',e.target.value)}>{koreaCities.map(c=><option key={c.city} value={c.city}>{cityLabel(c)}</option>)}</select></label>
  </div>
  <p className="registration-hint">색 계통은 상품 색으로 추천한 값입니다. 다운로드 전에 확인하세요. 구매·발송 국가는 한국으로 설정됩니다.</p>
  <details className="csv-details" open={referenceSizes.length>0&&exportSizes.some(row=>!row.referenceSizeId)?true:undefined}><summary>CSV 내용 미리보기 · {result.colorsizes.rows.length}개 사이즈</summary>
   <label id="registration-management" className="field"><span>상품관리번호 · 두 CSV를 연결하는 고유 번호</span><input aria-label="CSV 상품관리번호" value={settings.managementNumber} onChange={e=>edit('managementNumber',e.target.value)} maxLength={50}/></label>
   <p className="registration-hint">같은 상품의 파일을 다시 받을 때 이 번호를 유지합니다. 기존 BUYMA 상품 ID는 넣지 않으며, 신규 출품용으로만 생성합니다.</p>
   <p className="registration-hint">일본 기준 사이즈는 카테고리별 공식 코드표로 추천합니다. 실제 사이즈표와 비교해 수정할 수 있습니다. 숫자만 있는 의류 사이즈는 직접 선택하세요. 기준 사이즈가 없는 액세서리·가방 등은 검색용 사이즈 코드 0(지정 없음)을 자동 입력합니다.</p>
   <div id="registration-reference-sizes" className="registration-table-wrap"><table aria-label="CSV 사이즈 미리보기"><thead><tr><th>순서</th><th>사이즈</th><th>일본 기준 사이즈</th><th>색 명칭</th><th>재고</th></tr></thead><tbody>{result.colorsizes.rows.map((row,i)=><tr key={i}><td>{row[2]}</td><td>{row[3]}</td><td>{referenceSizes.length?<select aria-label={row[3]+' CSV 일본 기준 사이즈'} value={row[5]} onChange={e=>{setSizeOverrides(old=>({...old,[settings.categoryId+'|'+offerSizeKey(row[3])]:e.target.value}));setStatus('');}}><option value="">선택 필요</option>{referenceSizes.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>:<span>지정 없음 (코드 0 · 자동)</span>}</td><td>{row[6]}</td><td>{row[8]==='0'?'재고 없음 (0)':'구매 가능 (1)'}</td></tr>)}</tbody></table></div>
  </details>
  <p className="registration-hint">CSV에는 반올림·면제를 적용한 기본가와 추가금·문의 사이즈명이 들어갑니다. 문의는 가격 확정 전 표시이며 실제 추가요금 대상 수에서 빠지지 않습니다. 연결된 추가요금 배송방법은 자동 포함합니다. 추가요금 태그·문의 사이즈의 구매 가능 상태는 BUYMA에서 확인하세요.</p>
  {result.errors.length>0&&<ul className="csv-messages error-text" aria-label="CSV 입력 확인">{result.errors.map(message=><li key={message}>{message}</li>)}</ul>}
  {result.warnings.length>0&&<ul className="csv-messages" aria-label="CSV 출품 참고">{result.warnings.map(message=><li key={message}>{message}</li>)}</ul>}
  {saveError&&<p className="error-text" role="alert">{saveError}</p>}
  <form id="batch-add-form" className="csv-batch-add" onSubmit={e=>{e.preventDefault();try{const submitter=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;const action=submitter?.value;onBatchAdd(draft,action==='stay'||action==='next'||action==='previous'?action:undefined);}catch(error){setStatus((error as Error).message);}}}><button type="submit">{inBatch?(batchTab??'일괄 출품')+' 내용 업데이트':'출품 목록에 담기'}</button><p>최대 {BATCH_LIMIT}개까지 모을 수 있습니다. 기본가가 미계산인 상품은 ‘미계산 상품’ 탭에 담깁니다.</p></form>
  <div className="csv-download"><button className="primary" onClick={download} disabled={exporting||!brands||!!result.errors.length}>{exporting?'사진 포함 ZIP 준비 중…':modeLabel+' CSV ZIP 다운로드'}</button>{sizeLimitError?<div className="csv-size-limit-reason"><strong>사이즈 한도 초과 · ZIP 다운로드 불가</strong>{onEditSizes&&<button type="button" className="text-button" onClick={onEditSizes}>사이즈 수정</button>}</div>:<span>items.csv + colorsizes.csv · UTF-8</span>}</div>
  <p className="registration-hint"><b>압축을 풀지 않고 ZIP 그대로 업로드하세요.</b> 상품 정보와 색·사이즈 정보가 함께 처리되어야 합니다.</p>
  {status&&<p className="registration-hint" role="status">{status}</p>}
  <div className="registration-meta"><a href="https://www.buyma.com/my/sell/bulk/" target="_blank" rel="noopener noreferrer">BUYMA 일괄 출품 열기 ↗</a><a href={BUYMA_CSV_MANUAL} target="_blank" rel="noopener noreferrer">공식 매뉴얼 ↗</a><span>사용자 제공 공식 코드표 · {buymaCodes.importedAt}</span></div>
 </fieldset></section></>;
}
