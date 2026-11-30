import {Fragment} from 'react';
import {BatchSupplierSearch} from './BatchSupplierSearch';
import {batchSupplierSizes} from '../core/batch-supplier-cost';
import {useSupplierOffers,useSupplierQueueArrival} from '../supplier-offer-inbox';
import {BatchKreamRecheck} from './BatchKreamRecheck';
import {issueTarget,removeBatchEntries,restoreRemovedBatch,readyForBatchSelection,type RemovedBatchEntry,type RegistrationTarget} from '../core/batch-actions';
import {useBatchPhotoCounts} from './useBatchPhotoCounts';
import {themeLabel} from '../core/buyma-themes';
import {FixedExportDefaults} from './FixedExportDefaults';
import {purchaseDeadline} from '../core/buyma-defaults';
import {ListingErrorCheck,emptyListingCheck,type ListingCheckSession} from './ListingErrorCheck';
import type {Dispatch,SetStateAction} from 'react';
import {useEffect,useMemo,useRef,useState} from 'react';
import {prepareCsvPhotoExports,csvPhotoProgressText} from '../core/csv-photo-export';
import {batchEntryPrice,batchEntryResult,buildBatchCsv,BATCH_LIMIT,type BatchEntry,type BatchQueue} from '../core/batch-listing';
import {listingBasePrice} from '../core/listing-pricing';
import {loadBuymaBrands,type BuymaBrand} from '../core/buyma-catalog';
import {csvZip,resolveCsvListing,DEFAULT_DELIVERY_METHOD_ID,BUYMA_SIZE_LIMIT} from '../core/buyma-csv';
import {brandLabel} from '../core/brands';
import {safeImageUrl} from '../core/research';
import './batch-listing.css';

type Props={allEntries?:BatchEntry[];checkSession?:ListingCheckSession;setCheckSession?:Dispatch<SetStateAction<ListingCheckSession>>;queue?:BatchQueue;totalCount?:number;entries:BatchEntry[];notice:string;error:string;onChange:(entries:BatchEntry[],message?:string)=>boolean;onEdit:(entry:BatchEntry,target?:RegistrationTarget)=>void;onRegistration:()=>void};

function PriceEditor({entry,onPending,onSave}:{entry:BatchEntry;onPending:(pending:boolean)=>void;onSave:(price:number)=>boolean}){
 const saved=entry.draft.basePriceJpy?.toString()??'';
 const [text,setText]=useState(saved),[error,setError]=useState('');
 const normalized=text.trim().replace(/^(\d{1,3}(?:,\d{3})+)$/,value=>value.replace(/,/g,''));
 const price=/^\d+$/.test(normalized)?Number(normalized):NaN;
 const effective=listingBasePrice(price,entry.draft.pricingOptions),changed=text!==saved;
 const name=entry.draft.title||entry.workspace.product.name;
 return <form className="batch-inline-price" onSubmit={event=>{
  event.preventDefault();
  if(!changed)return;
  if(effective===null){setError('반올림 후에도 1엔 이상인 정수 금액을 입력하세요.');return;}
  if(!onSave(price)){setError('기본가를 저장하지 못했습니다. 다시 저장해 주세요.');return;}
  setText(String(price));setError('');onPending(false);
 }}>
  <label><span>기본가 (엔)</span><input type="text" inputMode="numeric" autoComplete="off" placeholder="금액 입력" value={text} aria-label={name+' 기본가 (엔)'} aria-invalid={!!error} onChange={event=>{
   const value=event.target.value;setText(value);setError('');if((value!==saved)!==changed)onPending(value!==saved);
  }}/></label>
  <button type="submit" disabled={!changed} aria-label={name+' 기본가 저장'}>기본가 저장</button>
  {error?<small role="alert" className="batch-price-error">{error}</small>:<small>{changed?(effective===null?'저장 전':('저장 시 단가 ¥'+effective.toLocaleString('ja-JP'))):effective===null?'가격 입력 대기':('저장된 단가 ¥'+effective.toLocaleString('ja-JP'))}{entry.draft.pricingOptions?.roundTo===100&&effective!==null?' · 100엔 반올림':''}</small>}
 </form>;
}

export function BatchListing({entries,allEntries=entries,checkSession,setCheckSession,queue='listing',totalCount=entries.length,notice,error,onChange,onEdit,onRegistration}:Props){
 const [localCheck,setLocalCheck]=useState(emptyListingCheck);
 const unpriced=queue==='unpriced',queueName=unpriced?'미계산 상품':'일괄 출품';
 const offers=useSupplierOffers();
 const [compareId,setCompareId]=useState(''),[arrivalNote,setArrivalNote]=useState('');
 useSupplierQueueArrival(queue,offer=>{
  const matches=entries.filter(entry=>batchSupplierSizes(entry,[offer]).some(size=>size.candidates.some(c=>c.id===offer.id)));
  const target=matches.find(entry=>entry.id===compareId)??(matches.length===1?matches[0]:null);
  if(target){
   setCompareId(target.id);
   requestAnimationFrame(()=>document.getElementById('batch-compare-'+target.id)?.scrollIntoView({block:'center'}));
  }
  setArrivalNote(target?offer.shopName+' · '+offer.size+' 가격을 받았습니다. 적용할 사이즈를 확인하세요.':matches.length?'가격을 받았습니다. 같은 상품의 묶음 중 비교할 행에서 최저가 찾기를 누르세요.':'가격을 받았습니다. 이 탭에서 품번·색상·사이즈가 일치하는 상품을 찾지 못했습니다.');
 });
 const [pendingPrices,setPendingPrices]=useState<string[]>([]);
 const [brands,setBrands]=useState<BuymaBrand[]|null>(null),[brandError,setBrandError]=useState(''),[attempt,setAttempt]=useState(0),[downloadStatus,setDownloadStatus]=useState('');
 const [exporting,setExporting]=useState(false),exportRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>{exportRequest.current?.abort();exportRequest.current=null;},[]);
 const [removed,setRemoved]=useState<RemovedBatchEntry[]>([]);
 const {counts:photoCounts,refresh:refreshPhotos}=useBatchPhotoCounts(entries);
 const [failedProduct,setFailedProduct]=useState('');
 useEffect(()=>{let active=true;setBrandError('');void loadBuymaBrands().then(b=>{if(active)setBrands(b);}).catch(()=>{if(active)setBrandError('공식 브랜드 코드표를 불러오지 못했습니다.');});return()=>{active=false;};},[attempt]);
 useEffect(()=>setDownloadStatus(''),[entries]);
 const results=useMemo(()=>entries.map(e=>batchEntryResult(e,brands||[])),[entries,brands]);
 const selectable=useMemo(()=>new Set(entries.filter(e=>!unpriced||batchEntryPrice(e.draft)!==null&&!pendingPrices.includes(e.id)).map(e=>e.id)),[entries,unpriced,pendingPrices]);
 const exportEntries=useMemo(()=>entries.map(entry=>entry.included&&!selectable.has(entry.id)?{...entry,included:false}:entry),[entries,selectable]);
 const selected=exportEntries.filter(e=>e.included),result=useMemo(()=>buildBatchCsv(exportEntries,brands||[]),[exportEntries,brands]);
 const oversized=entries.flatMap((entry,i)=>{
  const count=results[i].colorsizes.rows.length;
  return exportEntries[i].included&&count>BUYMA_SIZE_LIMIT?[{entry,count}]:[];
 });
 const publishCount=selected.filter(e=>resolveCsvListing(e.draft).mode==='publish').length;
 const duplicates=new Set(entries.filter(e=>entries.some(other=>other.id!==e.id&&other.draft.settings.managementNumber.trim()===e.draft.settings.managementNumber.trim())).map(e=>e.id));
 const readyIds=new Set(entries.filter((entry,i)=>selectable.has(entry.id)&&readyForBatchSelection(results[i].errors,duplicates.has(entry.id),photoCounts[entry.id])).map(e=>e.id));
 const ready=readyIds.size;
 const fieldReady=results.filter((r,i)=>!r.errors.length&&!duplicates.has(entries[i].id)).length;
 function remove(ids:string[]){const change=removeBatchEntries(entries,ids);if(onChange(change.entries,change.removed.length+'개 상품을 목록에서 뺐습니다. 사진·설명·분석 자료는 보관됩니다.')){setRemoved(change.removed);setPendingPrices(current=>current.filter(id=>!ids.includes(id)));}}
 function savePrice(entry:BatchEntry,price:number){
  return onChange(entries.map(item=>item.id===entry.id?{...item,included:false,updatedAt:new Date().toISOString(),draft:{...item.draft,basePriceJpy:price}}:item),'기본가를 저장했습니다. ZIP에 담으려면 해당 상품을 체크하세요.');
 }
 function undo(){try{if(onChange(restoreRemovedBatch(entries,removed),'선택한 상품을 원래 순서로 되돌렸습니다.'))setRemoved([]);}catch(e){setDownloadStatus((e as Error).message);}}
 function selectReady(){onChange(entries.map(e=>({...e,included:readyIds.has(e.id)})),'필수 입력과 선택 사진이 준비된 '+ready+'개를 선택했습니다. 실제 가격·사진 내용·배송은 마지막으로 확인하세요.');}
 async function download(){
  if(!brands||result.errors.length||exportRequest.current)return;
  const snapshot=structuredClone(selected),controller=new AbortController();exportRequest.current=controller;setExporting(true);setFailedProduct('');setDownloadStatus('선택한 상품의 최신 사진을 확인하고 있습니다…');
  try{
   const photos=await prepareCsvPhotoExports(snapshot.map(entry=>({managementNumber:entry.draft.settings.managementNumber,product:entry.workspace.product,label:entry.draft.title||entry.workspace.product.name})),{signal:controller.signal,onProgress:progress=>{if(exportRequest.current===controller){setFailedProduct(snapshot[progress.productIndex-1]?.id||'');setDownloadStatus(csvPhotoProgressText(progress));}}});
   if(controller.signal.aborted||exportRequest.current!==controller)return;
   const prepared=buildBatchCsv(snapshot.map(entry=>({...entry,draft:{...entry.draft,imageUrls:photos.imageUrlsByManagementNumber.get(entry.draft.settings.managementNumber.trim())||[]}})),brands);
   const bytes=csvZip(prepared),blob=new Blob([new Uint8Array(bytes)],{type:'application/zip'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=(snapshot.some(e=>resolveCsvListing(e.draft).mode==='publish')?'BUYMA-listings-':'BUYMA-drafts-')+snapshot.length+'-'+new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'.zip';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
   setFailedProduct('');setDownloadStatus(snapshot.length+'개 상품 · 상품 사진 '+photos.total+'장과 공통 안내 이미지가 포함된 ZIP을 준비했습니다. '+(photos.reused?'변경 없는 '+photos.reused+'장 주소를 재사용했습니다. ':'')+(photos.emptyProducts.length?'선택 사진 없는 '+photos.emptyProducts.length+'개 상품은 안내 이미지만 포함합니다. ':'')+'압축을 풀지 않고 BUYMA에 ZIP 그대로 올리세요. 바로 출품으로 선택한 상품은 초안을 거치지 않고 공개됩니다.');
  }catch(error){if(!controller.signal.aborted&&exportRequest.current===controller){const message=(error as Error).message||'사진과 ZIP을 준비하지 못했습니다. 다시 시도하세요.';const failed=snapshot.find(e=>message.startsWith((e.draft.title||e.workspace.product.name)+':'));if(failed)setFailedProduct(failed.id);setDownloadStatus(message);}}
  finally{if(exportRequest.current===controller){exportRequest.current=null;setExporting(false);}}
 }
 function exportControls(){
  const first=oversized[0];
  return <>
   {first&&<div className="batch-size-warning" role="status">
    <strong>ZIP 다운로드 불가 · 사이즈 초과 상품 {oversized.length}개</strong>
    <div><span>{first.entry.draft.title||first.entry.workspace.product.name} · {first.count} / {BUYMA_SIZE_LIMIT}개</span>
    <button type="button" onClick={()=>onEdit(first.entry,'sizes')}>사이즈 수정</button></div>
    <p>{first.count-BUYMA_SIZE_LIMIT}개 이상을 제외하거나, 이 상품의 체크를 해제하고 다른 상품만 내려받으세요.</p>
   </div>}
   <div className="batch-export"><div><b>{selected.length}개 상품 선택 · 초안 {selected.length-publishCount}개 / 바로 출품 {publishCount}개</b><p>items.csv {result.items.rows.length}행 + colorsizes.csv {result.colorsizes.rows.length}행</p></div><button className="primary" disabled={exporting||!brands||!!result.errors.length||!!error} onClick={download}>{exporting?'사진 포함 ZIP 준비 중…':'선택한 '+selected.length+'개 출품 ZIP 다운로드'}</button></div></>;}
 return <section className="batch-listing" aria-label={queueName+' 목록'}><fieldset disabled={exporting} aria-label={queueName+' 내보내기 설정'} style={{border:0,padding:0,margin:0,minWidth:0}}>
  <div className="batch-intro"><div><span className="csv-draft-badge">신규 출품 · 상품별 방식 선택</span><h2>{unpriced?'미계산 상품':'준비한 상품을 모아, 한 번에'}</h2><p>{unpriced?'표에서 기본가를 저장한 뒤, ZIP에 담을 상품만 체크하세요. 가격을 입력한 상품도 이 탭에 남습니다.':'등록 준비에서 담은 상품 중 기본가가 있는 상품입니다. 확인이 끝난 상품을 선택해 하나의 ZIP으로 내려받으세요.'}</p></div><button onClick={onRegistration}>등록 준비로 이동 →</button></div>
  {!unpriced&&entries.length>0&&<BatchKreamRecheck entries={entries} onChange={onChange}/>}
  <ListingErrorCheck entries={entries} allEntries={allEntries} session={checkSession??localCheck} setSession={setCheckSession??setLocalCheck} brands={brands} brandError={brandError} photoCounts={photoCounts} results={results} onEdit={onEdit}/>
  <div className="batch-stats"><div><span>이 탭에 담은 상품</span><strong>{entries.length}<small>개</small></strong><small>두 탭 합계 {totalCount} / {BATCH_LIMIT}개</small></div><div><span>입력·사진 준비</span><strong>{brands?ready:'—'}<small>개</small></strong></div><div><span>선택한 상품</span><strong>{selected.length}<small>개</small></strong></div></div>
  {(notice||removed.length>0)&&<div className="batch-notice" role="status"><span>{notice}</span>{removed.length>0&&<button className="text-button" disabled={totalCount+removed.length>BATCH_LIMIT||removed.some(r=>entries.some(e=>e.id===r.entry.id))} onClick={undo}>목록 빼기 취소 ({removed.length}개)</button>}</div>}
  {error&&<p className="alert" role="alert">{error}</p>}
  {brandError&&<p className="alert" role="alert">{brandError} <button onClick={()=>setAttempt(n=>n+1)}>다시 불러오기</button></p>}
  {entries.length?<>
   <div className="batch-export-top" role="group" aria-label="목록 상단 ZIP 다운로드">{exportControls()}{downloadStatus&&<p className="batch-notice">{downloadStatus}</p>}</div>
   <div className="batch-toolbar"><label><input type="checkbox" aria-label={queueName+' 전체 선택'} disabled={!selectable.size} checked={selectable.size>0&&selected.length===selectable.size} onChange={e=>onChange(entries.map(item=>({...item,included:e.target.checked&&selectable.has(item.id)})))}/>{unpriced?'가격 입력 완료 전체 선택':'전체 선택'}</label><div className="batch-toolbar-actions"><button disabled={!selected.length} onClick={()=>onChange(entries.map(item=>({...item,included:false})),'모든 상품의 선택을 해제했습니다. 상품은 목록에 그대로 보관됩니다.')}>선택 해제</button><button disabled={!brands||!ready} onClick={selectReady}>준비 완료만 선택 ({ready}개)</button><button disabled={!selected.length} onClick={()=>remove(selected.map(e=>e.id))}>선택한 상품 목록에서 빼기 ({selected.length}개)</button><button onClick={refreshPhotos}>사진 상태 새로 확인</button></div></div>
   <p className="batch-status-help">필수 입력 완료 {fieldReady}개 · ‘준비 완료만 선택’은 필수 입력에 오류가 없고 상품 사진이 1~19장 선택된 상품을 고릅니다. 사진이 없는 상품도 직접 선택해 안내 이미지만 포함하여 내보낼 수 있습니다. 가격·배송·사진 내용의 최종 검수는 직접 해주세요.</p>
   {arrivalNote&&<p className="batch-notice" role="status">{arrivalNote}</p>}
   <div className="batch-table-wrap" tabIndex={0} role="region" aria-label={queueName+' 표'}><table><thead><tr><th><span className="sr-only">선택</span></th><th>상품 · 브랜드</th><th>색상 · 테마</th><th>사이즈</th><th>상품 기본가 · 예상 이익</th><th>출품 방식</th><th>준비 상태</th><th>관리</th></tr></thead><tbody>{entries.map((entry,index)=>{
    const p=entry.workspace.product,d=entry.draft,r=results[index],canSelect=selectable.has(entry.id),checked=canSelect&&entry.included,photoCount=photoCounts[entry.id],problems=[...r.errors,...(duplicates.has(entry.id)?['다른 상품과 관리번호가 같습니다.']:[])];
    return <Fragment key={entry.id}><tr className={!checked?'batch-unselected':''}><td><input type="checkbox" aria-label={`${d.title||p.name} ${queueName}에 포함`} disabled={!canSelect} title={!canSelect?'기본가를 저장하면 선택할 수 있습니다.':undefined} checked={checked} onChange={e=>onChange(entries.map(item=>item.id===entry.id?{...item,included:e.target.checked}:item))}/></td><td><div className="batch-product">{safeImageUrl(p.image)?<img src={p.image} alt="" loading="lazy"/>:<span className="batch-image-placeholder" aria-hidden="true">▧</span>}<div><small>목록 {index+1}번{entry.split?` · 가격 묶음: ${entry.split.label}`:""}</small><b lang="ja">{d.title||p.name||'상품명 입력 필요'}</b><small>{brandLabel(p)}</small>{safeImageUrl(p.url)&&<a href={p.url} target="_blank" rel="noopener noreferrer">원본 상품 ↗</a>}<button type="button" className="bs-open" aria-expanded={compareId===entry.id} onClick={()=>{setArrivalNote('');setCompareId(compareId===entry.id?'':entry.id);}}>{compareId===entry.id?'후보 접기':'최저가 찾기'}</button></div></div></td><td>{d.settings.colorName||'입력 필요'}<small>테마: {themeLabel(d.settings.themeId)}</small></td><td><details><summary>{r.colorsizes.rows.length}개</summary><div className="batch-size-list">{r.colorsizes.rows.map((row,i)=><span key={i}>{row[3]}{row[8]==='0'?' · 재고 없음':''}</span>)}</div></details>
     {r.colorsizes.rows.length>BUYMA_SIZE_LIMIT&&<button type="button" className="batch-size-fix" onClick={()=>onEdit(entry,'sizes')} aria-label={(d.title||p.name)+' 사이즈 수정'}>{r.colorsizes.rows.length-BUYMA_SIZE_LIMIT}개 초과 · 사이즈 수정</button>}
    </td><td className="batch-price">
     {unpriced?<PriceEditor key={d.basePriceJpy??'empty'} entry={entry} onPending={pending=>setPendingPrices(ids=>pending?[...ids,entry.id]:ids.filter(id=>id!==entry.id))} onSave={price=>savePrice(entry,price)}/>:<>{r.minPrice===null?'미계산':'¥'+r.minPrice.toLocaleString('ja-JP')}<small>{d.basePriceJpy===undefined?'이전 방식 · 확인·수정 필요':'추가요금은 사이즈명에 표시'}</small></>}<small className={'batch-profit'+(r.profitRange&&r.profitRange.min<0?' loss':'')}>{r.profitRange?'예상 이익 '+r.profitRange.min.toLocaleString('ko-KR')+(r.profitRange.min===r.profitRange.max?'':' ~ '+r.profitRange.max.toLocaleString('ko-KR'))+'원':'예상 이익 계산 대기'}</small>{r.profitRange&&<small>수입세 ⅓ 반영 · 가격 확정 {r.profitRange.count}개 사이즈</small>}</td><td><label className="field"><span className="sr-only">{d.title||p.name} 출품 방식</span><select aria-label={(d.title||p.name)+' 출품 방식'} value={d.settings.listingMode??'draft'} onChange={event=>onChange(entries.map(item=>item.id===entry.id?{...item,draft:{...item.draft,settings:{...item.draft.settings,listingMode:event.target.value==='auto'?'auto':event.target.value==='publish'?'publish':'draft'}},updatedAt:new Date().toISOString()}:item),'상품의 출품 방식을 저장했습니다.')}><option value="auto">배송방법 자동 선택</option><option value="draft">초안</option><option value="publish">바로 출품</option></select></label><small>{resolveCsvListing(d).mode==='publish'?'파일: 바로 출품':'파일: 초안'}</small>{resolveCsvListing(d).reasons.map(reason=><small key={reason} className="profit-warning">{reason}</small>)}</td><td>{!brands?<span>확인 중…</span>:problems.length?<><span className="batch-status review">확인 필요</span><details className="batch-issues"><summary>{problems.length}개 항목 보완</summary><ul>{problems.map((msg,i)=><li key={i}>{msg} <button className="text-button" onClick={()=>onEdit(entry,issueTarget(msg))}>바로 수정</button></li>)}</ul></details></>:<span className="batch-status ready">필수 입력 완료</span>}<div className="batch-readiness"><span>상품명 {d.title.trim()?'입력됨':'미입력'}</span><span>설명 {d.description.trim()?'입력됨':'미입력'}</span><span>기본가 {r.minPrice===null?'미입력':'입력됨'}</span><button className="text-button" onClick={()=>onEdit(entry,'photos')}>{photoCount===undefined?'사진 확인 중':photoCount<0?'사진 확인 실패':photoCount===0?'사진 없음 · 나중에 추가':'등록 사진 '+photoCount+'장'+(photoCount>19?' · 19장 이하로 선택':'')}</button><span>{resolveCsvListing(d).reasons.length?'배송방법 확인 필요':'배송 ID 연결됨 · 최종 검수 필요'}</span></div></td><td><div className="batch-row-actions"><button onClick={()=>onEdit(entry)} aria-label={`${d.title||p.name}${entry.split?" · "+entry.split.label:""} 확인·수정`}>확인·수정</button><button className="text-button" onClick={()=>remove([entry.id])} aria-label={`${d.title||p.name}${entry.split?" · "+entry.split.label:""} 목록에서 빼기`}>목록에서 빼기</button></div><small>{new Date(entry.updatedAt).toLocaleString('ko-KR')} 목록 반영</small></td></tr>{compareId===entry.id&&<tr id={'batch-compare-'+entry.id}><td colSpan={8} className="bs-cell"><BatchSupplierSearch entry={entry} inbox={offers} onSave={updated=>onChange(entries.map(item=>item.id===entry.id?updated:item),'선택한 사이즈의 구매 원가를 저장했습니다.')}/></td></tr>}</Fragment>;
   })}</tbody></table></div>
   {exportControls()}
   {!!selected.length&&!!brands&&!!result.errors.length&&<details className="batch-export-errors"><summary>ZIP을 만들기 전에 {result.errors.length}개 항목을 확인하세요.</summary><ul>{selected.flatMap(entry=>{const problems=[...batchEntryResult(entry,brands||[]).errors,...(duplicates.has(entry.id)?['상품관리번호가 중복됩니다.']:[])];return problems.map((message,i)=><li key={entry.id+i}><b>{entry.draft.title||entry.workspace.product.name||entry.draft.settings.managementNumber}</b>: {message} <button className="text-button" onClick={()=>onEdit(entry,issueTarget(message))}>바로 수정</button></li>);})}</ul></details>}
   {!!result.warnings.length&&brands&&<details className="batch-export-errors"><summary>BUYMA에서 확인할 참고 사항</summary><ul>{result.warnings.map((message,i)=><li key={i}>{message}</li>)}</ul></details>}
   {downloadStatus&&<div className="batch-notice" role="status"><span>{downloadStatus}</span>{!exporting&&failedProduct&&entries.some(e=>e.id===failedProduct)&&<button onClick={()=>onEdit(entries.find(e=>e.id===failedProduct)!,'photos')}>이 상품 사진 확인</button>}</div>}
   <p className="batch-status-help">선택한 상품 중 사진 없음 {selected.filter(e=>photoCounts[e.id]===0).length}개 · 사진 확인 실패 {selected.filter(e=>photoCounts[e.id]===-1).length}개. 상품명·가격·설정은 목록에 반영한 시점, 사진은 다운로드 시점 기준입니다.</p>
  </>:<div className="batch-empty"><span aria-hidden="true">▤</span><h3>{unpriced?'미계산 상품이 없습니다.':'아직 담은 상품이 없습니다.'}</h3><p>{unpriced?'등록 준비에서 기본가를 비워 둔 채 ‘출품 목록에 담기’를 누르면 이곳에 표시됩니다.':'등록 준비에서 기본가를 정한 뒤 ‘출품 목록에 담기’를 누르세요.'}</p><button className="primary" onClick={onRegistration}>등록 준비로 이동</button></div>}
  {publishCount>0&&<p className="batch-notice" role="status">바로 출품 {publishCount}개는 ZIP을 BUYMA에 업로드하면 공개됩니다. 초안 {selected.length-publishCount}개는 초안으로 저장됩니다.</p>}
  <FixedExportDefaults/>
  <div className="batch-footnote"><b>상품별 초안·바로 출품 · 구매 가능 수량 10 · 재고 상태 구매 가능 (1) · 한국 구매·발송 · 관세 선불</b><p>이 브라우저에 저장됩니다. 다른 상품을 분석해도 목록은 유지됩니다. 등록 준비에서 수정한 내용은 ‘{queueName} 내용 업데이트’를 눌러 반영하세요.</p><p><b>구매기한 90일 고정</b> · 오늘 다운로드 시 {purchaseDeadline()}까지. 기존에 담은 상품도 다운로드 날짜 기준으로 갱신됩니다.</p><p>상품별 설명 → 商品コメント · 고정 구매 전 주의사항 → 色サイズ補足. 이전에 담아 둔 상품도 동일하게 적용됩니다.</p><p>입력한 기본가는 상품 단가로, 사이즈별 차액은 사이즈명에 표시됩니다. 배송방법 ID {DEFAULT_DELIVERY_METHOD_ID} (사가와익스프레스·배송비 ¥0·한국 발송·추적 있음·6~14일)를 모든 상품에 적용합니다. 추가금액에 맞는 배송방법 ID도 자동 포함합니다. 자동 선택에서는 필요한 배송방법이 모두 있으면 바로 출품, 없는 금액이나 10개 초과가 있으면 초안으로 준비합니다. 상품 사진은 다운로드 시점에 등록 준비에서 체크한 최신 사진·순서로 포함하며 안내 이미지는 마지막에 넣습니다. <b>ZIP은 압축을 풀지 않고 그대로 업로드하세요.</b> <a href="https://www.buyma.com/my/sell/bulk/" target="_blank" rel="noopener noreferrer">BUYMA 일괄 출품 열기 ↗</a></p></div>
 </fieldset></section>;
}
