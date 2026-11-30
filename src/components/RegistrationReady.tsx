import {SupplierCostComparison} from './SupplierCostComparison';
import {commonListingSupplier,supplierComparisonProduct} from '../core/supplier-cost';
import {JapanTaxEstimate} from './JapanTaxEstimate';
import type {TaxPreference} from '../core/customs-settings';
import {linkedPurchaseUrl} from '../core/purchase-source';
import type {RegistrationTarget} from '../core/batch-actions';
import {ColorVariantPanel} from './ColorVariantPanel';
import {RegistrationSidebar} from './RegistrationSidebar';
import type {BatchWorkspace,BatchEntry,BatchSaveAction} from '../core/batch-listing';
import type {PreparedColorListing} from '../core/color-listing';
import {initialSplitComment,editedSplitComment} from '../core/split-comment-links';
import {batchProductId,batchSplitSiblings,BATCH_LIMIT,type SplitBatchDraft} from '../core/batch-listing';
import {PriceGroupEditor} from './PriceGroupEditor';
import {SizeTreatmentSelect} from './SizeTreatmentSelect';
import {BUYMA_DELIVERY_METHODS} from '../core/buyma-delivery';
import {ProductPhotos} from './ProductPhotos';
import {useEffect,useRef,useState} from 'react';
import {kreamProductUrl} from '../core/sheet-import';
import {browserStorage} from '../core/storage';
import {listingStorageKey,registrationStorageKey,registrationBasePriceKey,readRegistrationBasePrice,registrationPricingKey,readRegistrationPricing,readListingRecord,listingText,patchListingText,registrationOffers,registrationOfferText,registrationCopyText,type RegistrationCopy,type RegistrationCosts} from '../core/registration';
import {listingOffers,listingShippingGroups,offerSizeKey,BUYMA_EXTRA_FEE_GUIDE,discountConsultationRule,type DiscountConsultationRule,type ListingPricingOptions,type SizeChargeRule} from '../core/listing-pricing';
import {analysisReferencePrice} from '../core/reference-price';
import {PricePlanComparison} from './PricePlanComparison';
import type {Product,Price} from '../core/types';
import './registration-ready.css';
import {BuymaCsvExport} from './BuymaCsvExport';
import {BUYMA_SIZE_LIMIT,buymaSizeLimitError,type DraftCsvInput} from '../core/buyma-csv';
import {FIXED_PURCHASE_NOTICE,buymaTextLength,PRODUCT_COMMENT_LIMIT} from '../core/buyma-description';

const copyLabels={title:'상품명',body:'商品コメント',notice:'色・サイズ補足情報 · 고정 주의사항',prices:'기본가·사이즈 추가요금',all:'등록 내용 전체'};
const won=(value:number)=>Math.round(value).toLocaleString('ko-KR')+'원';
const yen=(value:number)=>'¥'+Math.round(value).toLocaleString('ja-JP');
function CopyIcon(){return <span aria-hidden="true" className="registration-copy-icon">⧉</span>;}
type Props=RegistrationCosts&{onSupplierRows?:(next:Price[])=>void;onTaxChange?:(value:TaxPreference)=>void;onListingPriceChange?:(price:number|null,sizeReferences:Record<string,number>)=>void;colorWorkspace?:BatchWorkspace;batchEntries?:BatchEntry[];onColorBatchAdd?:(items:PreparedColorListing[])=>void;onPhotos:(mode?:'single'|'batch',ids?:string[])=>void;candidate:Product|null;kreamUrl?:string;product:Product;rows:Price[];quoteDate:string;onWorkspace:(section?:'listing'|'prices')=>void;onBatchAdd:(draft:DraftCsvInput,action?:BatchSaveAction)=>void;navigation?:{index:number;total:number};focusRequest?:{target:RegistrationTarget;at:number}|null;onOpenBatch:()=>void;batchTab?:'미계산 상품'|'일괄 출품';batchLabel?:string;onSplitBatchAdd?:(groups:SplitBatchDraft[])=>void;batchCount:number;inBatch:boolean};
export function RegistrationReady(p:Props&{onPurchasePrice:(size:string,amount:number|null)=>void;onPurchaseAvailability:(size:string,availability:'available'|'out-of-stock')=>void}){
 const {product}=p,key=listingStorageKey(product),selectionKey=registrationStorageKey(product);
 let kreamLink='';try{kreamLink=kreamProductUrl(p.kreamUrl?.trim()||p.candidate?.url||'');}catch{}
 const [text,setText]=useState(()=>listingText(readListingRecord(browserStorage,key)));
 const [savedAt,setSavedAt]=useState(0),[quickError,setQuickError]=useState('');
 useEffect(()=>{if(!savedAt)return;const timer=window.setTimeout(()=>setSavedAt(0),2500);return()=>window.clearTimeout(timer);},[savedAt]);
 function saveRegistration(draft:DraftCsvInput,action?:BatchSaveAction){
  try{
   p.onBatchAdd(splitEntry&&text.splitCommentManual?{...draft,splitCommentManual:true}:draft,action);
   setQuickError('');setSaveError('');
   if(action==='stay')setSavedAt(Date.now());
  }catch(error){
   const message=(error as Error).message;
   if(action==='stay'){setSavedAt(0);setQuickError(message);}else setSaveError(message);
   throw error;
  }
 }
 const [bodyInput,setBodyInput]=useState<string|null>(null);
 const [colorDraft,setColorDraft]=useState<DraftCsvInput|null>(null);
 const [excluded,setExcluded]=useState<string[]>(()=>{const value=browserStorage.read<unknown>(selectionKey,[]);return Array.isArray(value)?value.filter((v):v is string=>typeof v==='string'):[];});
 const [copied,setCopied]=useState<Partial<Record<RegistrationCopy,string>>>({}),[saveError,setSaveError]=useState('');
 const [basePrice,setBasePrice]=useState<number|null>(()=>readRegistrationBasePrice(browserStorage,product));
 const [pricingOptions,setPricingOptions]=useState(()=>readRegistrationPricing(browserStorage,product));
 const [output,setOutput]=useState<{kind:RegistrationCopy;text:string;status:'pending'|'copied'|'manual'}|null>(null);
 useEffect(()=>{if(!p.focusRequest)return;let frame=0;frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>{const element=document.getElementById('registration-'+p.focusRequest!.target);if(element){for(let parent:HTMLElement|null=element;parent;parent=parent.parentElement)if(parent instanceof HTMLDetailsElement)parent.open=true;element.scrollIntoView({block:p.focusRequest!.target==='sizes'?'start':'center'});const input=element.querySelector<HTMLElement>('input:not([type=hidden]):not(:disabled),textarea:not(:disabled),select:not(:disabled)')??element.querySelector<HTMLElement>('button:not(:disabled)');(input??element).focus({preventScroll:true});}});});return()=>cancelAnimationFrame(frame)},[p.focusRequest?.at]);
 const copyGeneration=useRef(0),outputField=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>()=>{copyGeneration.current++;},[]);
 useEffect(()=>{if(output?.status==='manual'){outputField.current?.focus();outputField.current?.select();}},[output]);
 const rows=registrationOffers(p.rows,p,basePrice,pricingOptions,excluded),selected=rows.filter(row=>!row.unavailable&&!excluded.includes(row.size)),missingPrices=selected.filter(row=>row.saleJpy===null&&row.totalJpy===null).length;
 const pricing=listingOffers(selected.map(row=>({size:row.size,sale:row.saleJpy})),basePrice,pricingOptions),appliedBase=pricing.basePriceJpy;
 const referencePrice=analysisReferencePrice(selected),ready=pricing.ready;
 const csvSizes=rows.filter(row=>!excluded.includes(row.size)).map(row=>({size:row.size,sale:row.saleJpy??0,discountEligible:row.discountEligible,...(row.unavailable?{availability:'out-of-stock' as const}:{})}));
 const stockRows=rows.filter(row=>row.unavailable);
 const sizeCount=csvSizes.length,sizeLimitError=buymaSizeLimitError(sizeCount);
 function editIncludedSizes(){
  const section=document.getElementById('registration-sizes');
  section?.scrollIntoView({block:'start'});
  section?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus({preventScroll:true});
 }
 const surchargeGroups=listingShippingGroups(selected);
 const splitEntry=product.listingVariantId?p.batchEntries?.find(entry=>entry.id===batchProductId(product)):undefined;
 const siblings=splitEntry?batchSplitSiblings(splitEntry,p.batchEntries):[];
 const exportBody=text.splitCommentManual?text.body:initialSplitComment(text.body,siblings);
 function editBody(value:string){
  if(!splitEntry){edit('body',value);return;}
  const change=editedSplitComment(value,bodyInput??exportBody,siblings,!!text.splitCommentManual);
  const fields={body:change.body,splitCommentManual:change.manual};
  setBodyInput(value);setText(old=>({...old,...fields}));
  setSaveError(patchListingText(browserStorage,key,fields)?'':'상품 설명을 저장하지 못했습니다. 입력 내용을 복사해 보관하세요.');
 }
 const prices=registrationOfferText(rows,excluded,basePrice,pricingOptions),bodyLength=buymaTextLength(exportBody.trim()),titleLength=[...text.title].length,overlong=bodyLength>PRODUCT_COMMENT_LIMIT;
 function commitBatchPrice(value:number|null){
  if(value===null||(Number.isSafeInteger(value)&&value>0))p.onListingPriceChange?.(value,Object.fromEntries(rows.filter(row=>!row.unavailable).map(row=>[offerSizeKey(row.size),row.saleJpy??0])));
 }
 function editBasePrice(value:number|null,commit=true){setBasePrice(value);if(commit)commitBatchPrice(value);setSaveError(browserStorage.write(registrationBasePriceKey(product),value)?'':'상품 기본 판매가를 저장하지 못했습니다. 화면을 떠나기 전에 입력값을 보관하세요.');}
 function editPricing(change:Partial<ListingPricingOptions>){const next={...pricingOptions,...change};setPricingOptions(next);setSaveError(browserStorage.write(registrationPricingKey(product),next)?'':'가격 적용 옵션을 저장하지 못했습니다. 현재 화면의 값을 보관하세요.');}
 function editCharge(size:string,rule:SizeChargeRule){editPricing({overrides:{...pricingOptions.overrides,[offerSizeKey(size)]:rule}});}
 function editDiscount(size:string,rule:DiscountConsultationRule){editPricing({discountOverrides:{...pricingOptions.discountOverrides,[offerSizeKey(size)]:rule}});}
 function editManualExtra(size:string,value:string){
  const key=offerSizeKey(size),manualExtras={...pricingOptions.manualExtras},overrides={...pricingOptions.overrides};
  if(value===''){delete manualExtras[key];overrides[key]='auto';}
  else {const amount=Number(value);if(!Number.isSafeInteger(amount)||amount<0){setSaveError('수동 추가요금은 0엔 이상의 정수로 입력하세요.');return;}manualExtras[key]=amount;overrides[key]='manual';}
  editPricing({manualExtras,overrides});
 }
 const content=(kind:RegistrationCopy)=>registrationCopyText(kind,text.title,exportBody,prices);
 function edit(field:'title'|'body',value:string){setText(old=>({...old,[field]:value}));if(!patchListingText(browserStorage,key,{[field]:value}))setSaveError('편집 내용을 저장하지 못했습니다. 다른 탭으로 이동하기 전에 복사해 보관하세요.');else setSaveError('');}
 function exclude(size:string,checked:boolean){const next=checked?excluded.filter(x=>x!==size):[...new Set([...excluded,size])];setExcluded(next);if(!browserStorage.write(selectionKey,next))setSaveError('사이즈 선택을 저장하지 못했습니다. 현재 화면에서는 선택이 유지됩니다.');else setSaveError('');}
 async function copy(kind:RegistrationCopy){const value=content(kind);if(!value)return;const id=++copyGeneration.current;setOutput({kind,text:value,status:'pending'});try{if(!navigator.clipboard?.writeText)throw new Error('clipboard');await navigator.clipboard.writeText(value);if(id===copyGeneration.current){setCopied(previous=>({...previous,[kind]:value,...(kind==='all'?{title:content('title'),body:content('body'),notice:content('notice'),prices:content('prices')}:{})}));setOutput({kind,text:value,status:'copied'});}}catch{if(id===copyGeneration.current)setOutput({kind,text:value,status:'manual'});}}
 const done=(kind:RegistrationCopy)=>!!content(kind)&&copied[kind]===content(kind)?<span className="registration-done">복사됨</span>:null;
 if(!product.name&&!product.url)return <section className="panel registration-empty"><h2>등록할 상품을 먼저 준비하세요.</h2><p>상품 분석 후 이곳에서 상품명·설명·기본가와 사이즈 추가요금을 모아 복사할 수 있습니다.</p><button className="primary" onClick={()=>p.onWorkspace()}>상품 분석으로 이동</button></section>;
 return <div className="registration-layout">
  <div className="registration-side-rail">
  <RegistrationSidebar product={product} kreamLink={kreamLink} rows={p.rows} costs={p} onPrice={p.onPurchasePrice} onAvailability={p.onPurchaseAvailability}>
   {p.onTaxChange&&<JapanTaxEstimate sidebar settings={p.settings} price={appliedBase} onChange={p.onTaxChange}/>}
  </RegistrationSidebar>
   <div className="registration-quick-actions" role="group" aria-label="등록 준비 빠른 작업">
    <button type="button" onClick={()=>p.onPhotos()}>이미지 편집</button>
    <button type="submit" form="batch-add-form" name="action" value={p.inBatch?'stay':undefined} className="primary" aria-live="polite">{savedAt?'저장 완료':p.inBatch?'업데이트':'출품 목록에 담기'}</button>
    <button type="submit" form="batch-add-form" name="action" value="previous" disabled={!p.navigation||p.navigation.index<=0}>저장하고 이전 상품</button>
    <button type="submit" form="batch-add-form" name="action" value="next" disabled={!p.navigation||p.navigation.index>=p.navigation.total-1}>저장하고 다음 상품</button>
    {quickError&&<p className="registration-quick-error" role="alert">{quickError}</p>}
   </div>
  </div>
  <section className="registration-ready" aria-label="BUYMA 등록 준비">
  <div className="registration-route"><button className="text-button" onClick={()=>p.onWorkspace()}>상품 분석</button><span aria-hidden="true">›</span><b>등록 준비</b><span aria-hidden="true">›</span><span>복사 또는 초안·바로 출품 CSV 만들기</span></div>
  {sizeLimitError&&<div className="registration-size-alert" role="alert">
   <div><strong>등록할 사이즈 {sizeCount} / {BUYMA_SIZE_LIMIT}개 · {sizeCount-BUYMA_SIZE_LIMIT}개 초과</strong><p>재고 없는 사이즈도 포함됩니다. 사이즈 {sizeCount-BUYMA_SIZE_LIMIT}개를 제외한 뒤 ZIP을 내려받으세요.</p></div>
   <button type="button" onClick={editIncludedSizes}>사이즈 수정</button>
  </div>}
  {colorDraft&&p.colorWorkspace&&p.batchEntries&&p.onColorBatchAdd&&<ColorVariantPanel workspace={p.colorWorkspace} entries={p.batchEntries} draft={colorDraft} onSave={p.onColorBatchAdd} onUpdate={p.onBatchAdd}/>}
  {p.batchLabel&&<p className="registration-hint"><b>가격 묶음: {p.batchLabel}</b> · 이 묶음의 상품명·설명·가격·사이즈를 수정합니다. 사진은 같은 원본 상품의 사진 보관함을 함께 사용합니다.</p>}
  {p.navigation&&<div className="registration-sequence"><span>상품 {p.navigation.index+1} / {p.navigation.total} · 저장하면 일괄 출품에도 반영됩니다.</span><div><button type="submit" form="batch-add-form" name="action" value="previous" disabled={p.navigation.index===0}>저장하고 이전 상품</button><button className="primary" type="submit" form="batch-add-form" name="action" value="next" disabled={p.navigation.index>=p.navigation.total-1}>저장하고 다음 상품</button></div></div>}
  <div id="registration-photos"><ProductPhotos product={product} candidate={p.candidate} compact onEdit={p.onPhotos}/></div>
  <div className="registration-batch-bar"><div><b>{p.inBatch?(p.batchTab??'일괄 출품')+'에 담긴 상품입니다.':'여러 상품을 준비하고 한 번에 출품하세요.'}</b><p>현재 내용과 선택한 사이즈·판매가를 저장합니다. 입력이 부족해도 담아 두고 수정할 수 있습니다.</p></div><div><button onClick={p.onOpenBatch}>{p.batchTab??'일괄 출품'} 열기</button><button className="primary" type="submit" form="batch-add-form">{p.inBatch?(p.batchTab??'일괄 출품')+' 내용 업데이트':'출품 목록에 담기'}</button></div></div>

  {saveError&&<p className="alert" role="alert">{saveError}</p>}
  <section id="registration-title" className="registration-section" aria-labelledby="registration-title-heading">
   <div className="registration-section-head"><div><span className="registration-step">1</span><h2 id="registration-title-heading">일본어 상품명</h2>{done('title')}</div><button disabled={!text.title.trim()} onClick={()=>void copy('title')}><CopyIcon/>상품명 복사</button></div>
   <label className="field"><span className="sr-only">등록 준비 상품명</span><input lang="ja" value={text.title} onChange={e=>edit('title',e.target.value)} placeholder="작성한 일본어 상품명을 입력하세요."/></label>
   <div className="registration-meta"><span>{titleLength}자</span></div>
  </section>
  <section id="registration-body" className="registration-section" aria-labelledby="registration-body-heading">
   <div className="registration-section-head"><div><span className="registration-step">2</span><h2 id="registration-body-heading">상품 설명 · 商品コメント</h2>{done('body')}</div><button disabled={!text.body.trim()||overlong} onClick={()=>void copy('body')}><CopyIcon/>상품 설명 복사</button></div>
   <p className="registration-hint">{siblings.length?'다른 묶음의 사이즈를 안내하는 일본어 문구를 여기서 확인하고 수정하세요. 이 내용이 商品コメント에 들어갑니다.':'작성한 상품별 설명은 BUYMA의 商品コメント에 들어갑니다.'}</p>
   <label className="field"><span className="sr-only">등록 준비 상품 설명</span><textarea rows={9} lang="ja" value={bodyInput??exportBody} onChange={e=>editBody(e.target.value)} onBlur={()=>setBodyInput(null)} placeholder="작성한 일본어 상품 설명을 입력하세요. 여기에서 바로 수정할 수 있습니다."/></label>
   <div className="registration-meta"><span>편집 내용은 일본어 등록문 작성실과 함께 저장됩니다.</span><span className={overlong?'error-text':''}>{bodyLength.toLocaleString()} / 3,000자 (반각 기준)</span></div>{overlong&&<p className="error-text" role="alert">商品コメント는 반각 3,000자까지 입력할 수 있습니다. 일본어 전각 문자는 2자로 계산합니다. 원문은 보존하며, 내용을 줄인 뒤 복사·다운로드하세요.</p>}
  </section>
  <section className="registration-section registration-fixed-notice" aria-labelledby="registration-notice-heading">
   <div className="registration-section-head"><div><span className="registration-step">3</span><h2 id="registration-notice-heading">色・サイズ補足情報 · 고정 주의사항</h2>{done('notice')}</div><button onClick={()=>void copy('notice')}><CopyIcon/>주의사항 복사</button></div>
   <p className="registration-hint">요청하신 문구가 모든 상품의 色・サイズ補足情報에 항상 적용됩니다. 개별·일괄 CSV의 色サイズ補足 열에 자동으로 들어갑니다.</p>
   <details><summary>고정 문구 보기 · 【ご購入前の注意事項】</summary><label className="field"><span className="sr-only">고정 색·사이즈 보충 정보</span><textarea aria-label="고정 색·사이즈 보충 정보" lang="ja" rows={12} readOnly value={FIXED_PURCHASE_NOTICE}/></label></details>
  </section>
  <section className="registration-section" aria-labelledby="registration-prices-heading">
   <div className="registration-section-head"><div><span className="registration-step">4</span><h2 id="registration-prices-heading">상품 기본가 · 사이즈 추가요금</h2>{done('prices')}</div><button disabled={!ready} onClick={()=>void copy('prices')}><CopyIcon/>기본가·사이즈 복사</button></div>
   {p.onSupplierRows&&<SupplierCostComparison product={supplierComparisonProduct(product,p.candidate,p.kreamUrl?.trim()||product.url)} rows={p.rows} costs={p} current={rows} basePrice={appliedBase} onSave={p.onSupplierRows}/>}
   <div className="registration-price-tools">
    <PricePlanComparison rows={p.rows} costs={p} basePrice={basePrice} options={pricingOptions} excluded={excluded} onApply={editBasePrice}/>
    {p.onSplitBatchAdd&&!product.listingVariantId&&<button onClick={()=>{const panel=document.getElementById('registration-price-groups');if(panel instanceof HTMLDetailsElement){panel.open=true;panel.scrollIntoView({block:'start',behavior:'smooth'});}}}>가격대별 나눠 담기 열기</button>}
    <details className="registration-rule-disclosure"><summary>가격 적용 옵션</summary>
     <p className="registration-hint">선택한 구매 가능 사이즈의 분석 판매가로 (최저가 + 중앙값) ÷ 2를 계산합니다. 중앙값은 가격순으로 가운데 값이며, 짝수 개면 가운데 두 값의 평균입니다. {referencePrice?`${referencePrice.count}개 가격 기준 ${yen(referencePrice.priceJpy)} · 소수는 1엔 단위 반올림 후 기본가 반올림 설정을 적용합니다.`:'계산할 분석 판매가가 없습니다. 재고 없음·가격 미입력 사이즈는 계산에서 제외합니다.'}</p>
     <p className="registration-hint">기본가를 입력하면 바로 반영됩니다. 반올림·면제 설정을 적용한 차액을 사이즈명에 붙이며, 분석표의 원래 가격은 유지합니다.</p>
     <p className="registration-hint">예: 기본가 45,000엔 · 23 사이즈 분석가 58,300엔 → <b lang="ja">23 +13000円</b> · 합계 58,000엔</p>
     <div className="registration-pricing-rules" aria-label="이 상품의 가격 적용 옵션">
      <label><input type="checkbox" aria-label="상품 기본가 100엔 반올림" checked={pricingOptions.roundTo===100} onChange={e=>editPricing({roundTo:e.target.checked?100:1})}/>상품 기본가를 100엔 단위로 반올림</label>
      <p><b>자동 추가요금은 1,000엔 단위 반올림</b> · 위 기본가 옵션과 별도로 적용됩니다. 예: +13,302엔 → +13,000엔, +13,500엔 → +14,000엔. 같은 추가요금은 배송방법 하나로 묶습니다.</p>
      <label><input type="checkbox" aria-label="2000엔 이하 추가요금 면제" checked={pricingOptions.waiveSmallExtra} onChange={e=>editPricing({waiveSmallExtra:e.target.checked})}/>반올림 후 2,000엔 이하 추가요금 면제 · 기본가 적용</label>
      <label><input type="checkbox" aria-label="절반 이상 추가요금 문의 표시" checked={pricingOptions.autoInquiry} onChange={e=>editPricing({autoInquiry:e.target.checked})}/>숫자 추가금 표시가 절반 이상이면, 높은 순으로 お問い合わせ 표시</label>
      <p>이 상품에만 저장됩니다. 아래 ‘사이즈별 처리’에서 특정 사이즈를 자동 적용에서 제외하거나 직접 면제·문의로 바꿀 수 있습니다. 같은 금액은 작은 사이즈부터 처리합니다.</p><p><b>수동 추가요금</b> 칸에 0엔 이상의 금액을 입력하면 그대로 적용합니다. 수동 금액에는 자동 반올림·2,000엔 이하 면제·자동 문의를 적용하지 않습니다. 칸을 비우면 자동 계산으로 돌아갑니다.</p>
      {appliedBase!==null&&appliedBase!==basePrice&&<p>입력 {yen(basePrice!)} → 실제 출품 단가 <b>{yen(appliedBase)}</b></p>}
     </div>
    </details>
   </div>
   {pricing.halfOrMore&&<p className="registration-policy-note">추가요금 대상 <b>{pricing.actualExtraCount}/{pricing.total}개</b> (문의 포함) · 절반 이상입니다. 기본가 또는 포함 사이즈를 확인하세요. <a href={BUYMA_EXTRA_FEE_GUIDE} target="_blank" rel="noopener noreferrer">BUYMA 공식 기준 ↗</a></p>}
   {pricingOptions.autoInquiry&&pricing.numericHalfOrMore&&<p className="error-text">‘추가요금 유지’ 또는 ‘수동 입력’으로 고정한 사이즈 때문에 숫자 추가금이 절반 이상입니다. 사이즈별 처리를 자동·면제·문의 중에서 변경할 수 있습니다.</p>}
   <div id="registration-price" className="registration-price-entry">
    <label className="field"><span>상품 기본 판매가 (엔)</span><input aria-label="등록 준비 상품 기본 판매가 (엔)" type="number" min="1" step="1" value={basePrice??''} placeholder={referencePrice===null?'예: 45000':String(referencePrice.priceJpy)} aria-invalid={basePrice!==null&&appliedBase===null} onChange={e=>editBasePrice(e.target.value===''?null:Number(e.target.value),false)} onBlur={()=>commitBatchPrice(basePrice)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>
    <button disabled={referencePrice===null} onClick={()=>editBasePrice(referencePrice?.priceJpy??null)}>최저가·중앙값 평균 사용</button>
    <div className="registration-price-summary"><small>실제 출품 단가</small><strong aria-label="등록 준비 출품 단가">{appliedBase===null?'기본가 입력 필요':yen(appliedBase)}</strong></div>
   </div>
   <div id="registration-sizes" className="registration-size-selection">
    <div className={'registration-size-count'+(sizeLimitError?' over':'')} role="status">
     <strong>등록할 사이즈 {sizeCount} / {BUYMA_SIZE_LIMIT}개</strong>
     <span>{sizeLimitError?`${sizeCount-BUYMA_SIZE_LIMIT}개 초과 · 출품에서 제외할 사이즈의 체크를 풀어주세요.`:sizeCount?'사이즈 한도 충족':'출품에 포함할 사이즈를 선택하세요.'}</span>
    </div>
    {p.inBatch&&rows.length>BUYMA_SIZE_LIMIT&&sizeCount>0&&!sizeLimitError&&<button className="text-button" type="submit" form="batch-add-form">수정 내용 저장하고 {p.batchTab??'일괄 출품'}으로</button>}
    {rows.length>BUYMA_SIZE_LIMIT&&stockRows.length>0&&<fieldset className="registration-stock-selection">
     <legend>재고 없는 사이즈</legend><p>체크한 사이즈는 BUYMA에 ‘재고 없음’으로 등록됩니다.</p>
     <div>{stockRows.map(row=><label key={row.size}><input type="checkbox" aria-label={row.size+' 재고 없음으로 포함'} checked={!excluded.includes(row.size)} onChange={e=>exclude(row.size,e.target.checked)}/>{row.label}</label>)}</div>
    </fieldset>}
    <div className="registration-table-wrap"><table className="registration-offer-table" aria-label="등록 준비 기본가와 사이즈 추가요금"><thead><tr><th>포함 · BUYMA 사이즈명</th><th>분석 판매가</th><th>추가요금 / 합계</th><th>사이즈별 처리</th><th>수동 추가요금 (엔)</th><th>예상 이익<small>내부 참고</small></th></tr></thead><tbody>{rows.map(row=><tr key={row.size} className={excluded.includes(row.size)?'registration-excluded':''}><td><label><input type="checkbox" aria-label={row.size+' 등록에 포함'} checked={!excluded.includes(row.size)} onChange={e=>exclude(row.size,e.target.checked)}/><b lang="ja">{row.label}</b></label>{row.unavailable&&<small>재고 없음 · 구매입찰</small>}</td><td>{row.unavailable?'재고 없음':row.saleJpy===null?'분석 가격 없음':yen(row.saleJpy)}</td><td>{row.unavailable?(excluded.includes(row.size)?'출품에서 제외':'BUYMA 재고 없음으로 등록'):row.totalJpy===null?'계산 대기':row.inquiry?<><strong className="registration-inquiry">문의</strong><small>참고 차액 +{row.extraJpy!.toLocaleString('ja-JP')}円</small><small>견적 합계 {yen(row.totalJpy)}</small></>:<><strong>{row.extraJpy?'+'+row.extraJpy.toLocaleString('ja-JP')+'円':'추가요금 없음'}</strong><small>합계 {yen(row.totalJpy)}</small>{row.waived&&<small>{row.rule==='waive'?'직접 면제':'2,000엔 이하 면제'}</small>}</>}</td><td><SizeTreatmentSelect disabled={row.unavailable} label={row.size+' 추가요금 처리'} chargeRule={pricingOptions.overrides[offerSizeKey(row.size)]??'auto'} discountRule={discountConsultationRule(pricingOptions,row.size)} onChargeChange={rule=>editCharge(row.size,rule)} onDiscountChange={rule=>editDiscount(row.size,rule)}/></td><td><input disabled={row.unavailable} className="registration-manual-extra" type="number" min="0" step="1" aria-label={row.size+' 수동 추가요금 (엔)'} placeholder="자동 계산" value={row.rule==='manual'?(pricingOptions.manualExtras?.[offerSizeKey(row.size)]??''):''} onChange={e=>editManualExtra(row.size,e.target.value)}/>{row.rule==='manual'&&<small>{row.extraJpy===null?'금액을 입력하세요.':'입력 금액 그대로 적용'}</small>}</td><td>{row.profit?<><b className={row.profit.profit<0?'error-text':''}>{won(row.profit.profitKrw)}</b><small>마진율 {row.profit.marginPercent.toFixed(2)}%</small>{row.profit.dutyJpy!==null&&row.profit.consumptionJpy!==null&&<small>관세 {yen(row.profit.dutyJpy)} · 소비세 {yen(row.profit.consumptionJpy)} · 원가 반영 {yen(row.profit.appliedImportTaxJpy)} (⅓)</small>}<small>정액 수수료 {yen(row.profit.fixedFee)} 포함</small>{row.inquiry&&<small>문의 견적 기준</small>}<small className={row.profit.minimumMet?'profit-ok':'profit-warning'}>{(p.settings.minProfitKrw??0)>0?(row.profit.minimumMet?'최소 이익 충족':'최소 이익 미달'):''}</small></>:<span>계산 대기</span>}</td></tr>)}</tbody></table></div>
   </div>
   {pricing.ready&&<div className="registration-charge-count" role="status"><b>선택 {pricing.total}개</b><span>숫자 추가금 {pricing.numericExtraCount}개 / 문의 {pricing.inquiryCount}개</span><span>자동 문의 기준: 숫자 추가금 최대 {pricing.maxNumericCount}개</span></div>}
   {stockRows.length>0&&<p className="registration-hint">구매입찰 사이즈는 기본으로 포함되며 BUYMA에서 재고 없음으로 표시됩니다. 체크를 풀면 이번 출품에서 제외됩니다.</p>}
   {!rows.length&&<p className="registration-no-prices">아직 사이즈가 없습니다. 분석 화면에서 사이즈와 가격을 준비하세요.</p>}
   <div className="registration-meta"><button className="text-button" onClick={()=>p.onWorkspace('prices')}>분석 가격·사이즈 수정하기 →</button><span>구매 가능 {selected.length}개 선택{stockRows.length>0?` · 재고 없음 ${sizeCount-selected.length}개 포함`:""} / 전체 {rows.length}개 사이즈</span></div>
   {surchargeGroups.length>0&&<div className="registration-surcharges" aria-label="추가요금별 배송방법 목록"><b>추가요금별 배송방법 · {surchargeGroups.length}종</b><p>같은 추가요금을 받는 사이즈끼리 묶었습니다. 연결된 배송방법은 CSV에 자동으로 넣습니다. 없는 금액은 초안에서 수정하세요. 문의·면제·제외 사이즈는 이 목록에 포함하지 않습니다.</p><ul>{surchargeGroups.map(group=><li key={group.extraJpy}><strong>+{group.extraJpy.toLocaleString('ja-JP')}円</strong><span>{BUYMA_DELIVERY_METHODS.find(method=>method.amountJpy===group.extraJpy)?.id?'배송 ID '+BUYMA_DELIVERY_METHODS.find(method=>method.amountJpy===group.extraJpy)!.id:'연결된 배송방법 없음 · 초안에서 수정'}</span><span>{group.sizes.join(', ')} · {group.sizes.length}개 사이즈</span></li>)}</ul></div>}
   {pricing.inquiryCount>0&&<p className="registration-hint">문의 사이즈: {selected.filter(row=>row.inquiry).map(row=>row.sourceLabel).join(', ')}. 가격 확정 전이므로 문의 후 금액을 안내하세요. CSV에서는 구매 가능 상태가 유지되며, 문의 표시가 자동으로 주문을 막지는 않습니다.</p>}
   <p className="registration-hint">예상 이익은 기본가와 추가요금을 합한 금액으로 계산합니다.{p.quoteDate?' · '+p.quoteDate+' 환율 기준':''}{p.inBatch?' · 수정한 기본가·추가요금을 일괄 출품에도 반영하려면 ‘내용 업데이트’를 눌러주세요.':''}</p>
   {appliedBase===null&&<p className="registration-hint" role="status">상품 기본 판매가를 입력하세요. 반올림 후에도 0엔보다 커야 합니다.</p>}
   {!!missingPrices&&<p className="error-text" role="alert">선택한 {missingPrices}개 사이즈의 가격이 없어 추가요금을 계산할 수 없습니다. 수동 추가요금을 입력하거나 분석 가격을 입력하고, 판매하지 않는 사이즈는 포함 체크를 해제하세요.</p>}
  </section>
  <p className="registration-hint">BUYMA 정액 수수료는 입력한 상품 기본 출품가 기준으로 예상 이익에 자동 반영합니다. 배송 추가금의 가격대 포함 여부는 공지에 명시되지 않았습니다. 직접 입력한 기본 판매가는 자동으로 올리지 않습니다.</p>
  <BuymaCsvExport supplierPurchase={commonListingSupplier(p.rows,csvSizes)} excludedStockSizes={excluded} onEditSizes={editIncludedSizes} purchaseUrl={linkedPurchaseUrl({product,kurl:p.kreamUrl,candidate:p.candidate})} onDraftChange={setColorDraft} renderPriceGroups={p.onSplitBatchAdd?draft=><PriceGroupEditor product={product} rows={p.rows} costs={p} options={pricingOptions} excluded={excluded} draft={draft} onSave={p.onSplitBatchAdd!} batchCount={p.batchCount}/>:undefined} product={product} title={text.title} description={text.body} exportDescription={exportBody} basePriceJpy={basePrice} pricingOptions={pricingOptions} sizes={csvSizes} onBatchAdd={saveRegistration} inBatch={p.inBatch} batchTab={p.batchTab}/>
  <div className="registration-actions"><span>복사한 항목을 BUYMA의 해당 입력칸에 붙여넣으세요.</span><button className="primary" disabled={!text.title.trim()||!text.body.trim()||overlong||!ready} onClick={()=>void copy('all')}><CopyIcon/>등록 내용 전체 복사</button></div>
  {output&&<section className="registration-output" aria-label="복사할 내용 확인"><div className="registration-section-head"><h3>{copyLabels[output.kind]} · 복사할 내용</h3><button className="text-button" onClick={()=>{copyGeneration.current++;setOutput(null);}}>닫기</button></div><textarea ref={outputField} aria-label="복사할 텍스트" rows={7} readOnly value={output.text}/><p role="status">{output.status==='copied'?'복사했습니다. BUYMA의 해당 입력칸에 붙여넣으세요.':output.status==='pending'?'복사 중…':'자동 복사를 사용할 수 없어 텍스트를 선택했습니다. Ctrl+C 또는 기기의 복사 메뉴를 사용하세요.'}</p></section>}
 </section></div>;
}
