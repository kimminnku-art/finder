import {ExperimentalSettings} from './components/ExperimentalSettings';
import {replaceBatchQueue,adjacentQueueId,type RegistrationTarget} from './core/batch-actions';
import {BATCH_LIMIT,batchQueue,type BatchQueue,type BatchSaveAction} from './core/batch-listing';
import {ProductPhotos} from './components/ProductPhotos';
import {workspaceTab,workspaceHash,editorLeaveMessage,idleEditorState,type EditorState,type PhotoLaunch} from './core/studio-navigation';
import {ImportedProducts,useImportedProducts} from './components/ImportedProducts';
import {useImportAnalysis} from './components/useImportAnalysis';
import {analyzeSheetItem} from './core/analyze-sheet-item';
import {collectImportDetailPhotos} from './core/import-detail-photos';
import {seedImportListing} from './core/seed-import-listing';
import {analysisWorkspace,analyzeKreamImport,restoreAnalysis,saveAnalyzedWorkspace,productImportId,readAnalysis} from './core/import-analysis';
import {emptyListingCheck} from './components/ListingErrorCheck';
import {BatchListing} from './components/BatchListing';
import {batchRegistrationCosts,batchSourceId,readBatch,saveBatch,upsertBatch,upsertSplitBatch,type SplitBatchDraft,restoreBatchEditor,batchProductId,BATCH_STORAGE_KEY,type BatchEntry,type BatchWorkspace} from './core/batch-listing';
import type {DraftCsvInput} from './core/buyma-csv';
import {appendColorListings,type PreparedColorListing} from './core/color-listing';
import {RegistrationReady} from './components/RegistrationReady';
import {productSaleSettings,scopedSaleSettings,taxPreferenceKey,type TaxPreference} from './core/customs-settings';
import {registrationBasePriceKey,listingStorageKey,registrationSizeLabel,registrationStorageKey,registrationPricingKey,readRegistrationPricing} from './core/registration';
import {remapSizeState,renamedSize,type SizeRowChange} from './core/size-rows';
import {remapPricingOptions} from './core/listing-pricing';
import {ProductComparison} from './components/ProductComparison';
import {PackingPresets} from './components/PackingPresets';
import {CollapsiblePanel} from './components/CollapsiblePanel';
import {repairSavedCategory} from './core/category';
import {SizePriceTable,manualStockChange} from './components/SizePriceTable';
import {purchasePriceRows,updateBatchPurchaseRows} from './core/purchase-edit';
import {PriceImageImport} from './components/PriceImageImport';
import {InternationalCosts} from './components/InternationalCosts';
import {CostSummary} from './components/CostSummary';
import {shippingDefaults,saleDefaults,jkShipping,type ShippingSettings,type SaleSettings} from './core/sales';
import type {ExchangeQuote} from './core/exchange';
import {brandLabel,productBrands,manualBrands} from './core/brands';
import {searchQueries} from './core/search';
import referenceResearch from './data/reference-research.json';
import type {ResearchData} from './core/research';
import {ResearchPanel,HistoryPanel,addHistory} from './components/ResearchPanel';
import {browserStorage} from './core/storage';
import React,{useMemo,useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {rowCost} from './core/supplier-cost';
import {useSupplierOfferReceiver} from './supplier-offer-inbox';
import {defaults,packingDefaults,weight,match,premiumEligible} from './core/calculations';
import {emptyProduct,type Product,type Price,type Settings,type Packing,type Category} from './core/types';
import './style.css';
const sample='https://www.buyma.com/item/137718102/?cp=35';
const categories:Category[]=['의류','신발','가방','모자','액세서리','기타'];
const won=(n:number|null|undefined)=>n==null?'—':new Intl.NumberFormat('ko-KR').format(n)+'원';
const kg=(n:number|undefined)=>n==null?'—':n.toFixed(3)+' kg';
const stamp=(s:string|null)=>s?new Date(s).toLocaleString('ko-KR'):'확인 시각 없음';
const blankRow=(size:string,url=''):Price=>({size,amount:null,kind:'instant-buy',source:'unavailable',sourceUrl:url,observedAt:null,note:'조회 불가'});
function restore(){try{
 const p=JSON.parse(localStorage.getItem('pf.workspace.v1')||'null');
 const validProduct=(v:any)=>v&&['platform','url','brand','name','originalName','model','color','image','fetchedAt'].every(k=>typeof v[k]==='string')&&categories.includes(v.category)&&Array.isArray(v.sizes)&&v.sizes.every((x:any)=>typeof x==='string')&&v.provenance&&typeof v.provenance==='object';
 const base=packingDefaults('의류');
 if(p?.version===1&&validProduct(p.product)&&(!p.candidate||validProduct(p.candidate))&&Array.isArray(p.rows)&&p.rows.every((r:any)=>r&&typeof r.size==='string'&&(r.amount===null||(Number.isFinite(r.amount)&&r.amount>=0))&&['manual','public','unavailable','image'].includes(r.source))&&p.settings&&Object.keys(defaults).every(k=>typeof p.settings[k]===typeof (defaults as any)[k])&&['floor','ceil','round'].includes(p.settings.rounding)&&p.packing&&Object.keys(base).every(k=>typeof p.packing[k]===typeof (base as any)[k])&&typeof p.selected==='string'&&['auto','regular','premium'].includes(p.feeMode)){p.product=repairSavedCategory(p.product);if(p.candidate)p.candidate=repairSavedCategory(p.candidate);return p;}
 }catch{}return null;}
const saved=restore();
const generalPhotoProduct:Product={...emptyProduct(),name:'일반 사진 보관함'};
const savedAnalysis=(()=>{try{return saved?.product&&!saved.product.listingVariantId?readAnalysis(browserStorage,productImportId(saved.product)):null;}catch{return null;}})();
function Field({label,value,onChange,type='text',hint,min=0}:{label:string,value:string|number,onChange:(v:string)=>void,type?:string,hint?:string,min?:number}){return <label className="field"><span>{label}</span><input type={type} value={value} min={type==='number'?min:undefined} step={type==='number'?'any':undefined} onChange={e=>onChange(e.target.value)}/>{hint&&<small>{hint}</small>}</label>}
function Link({href,children}:{href:string,children:React.ReactNode}){return /^https:\/\//.test(href)?<a href={href} target="_blank" rel="noopener noreferrer">{children} ↗</a>:null}
const queueTab=(queue:BatchQueue)=>queue==='unpriced'?'미계산 상품':'일괄 출품';
function App(){
 useSupplierOfferReceiver();
 const [batchLoaded]=useState(()=>readBatch(browserStorage));
 const [checkSession,setCheckSession]=useState(emptyListingCheck);
 const [batchEntries,setBatchEntries]=useState<BatchEntry[]>(batchLoaded.entries),[batchError,setBatchError]=useState(batchLoaded.error),[batchNotice,setBatchNotice]=useState('');
 useEffect(()=>{const sync=(event:StorageEvent)=>{if(event.key!==BATCH_STORAGE_KEY)return;const current=readBatch(browserStorage);setBatchError(current.error);if(!current.error)setBatchEntries(current.entries);};window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);},[]);
 const [searchText,setSearchText]=useState('');
 const [registrationQueue,setRegistrationQueue]=useState<{kind:'batch'|'import';ids:string[]}|null>(null);
 const [registrationFocus,setRegistrationFocus]=useState<{target:RegistrationTarget;at:number}|null>(null);
 const batchScroll=useRef({listing:0,unpriced:0});
 const [product,setProduct]=useState<Product>(saved?.product||emptyProduct());const [candidate,setCandidate]=useState<Product|null>(saved?.candidate||null);const [candidates,setCandidates]=useState<Product[]>(savedAnalysis?.result?.candidates||[]);const openedAnalysis=useRef(savedAnalysis?.status==='ready'?savedAnalysis.id:'');
 const [url,setUrl]=useState(saved?.url||'');const [kurl,setKurl]=useState(saved?.kurl||'');const [rows,setRows]=useState<Price[]>(saved?.rows||[]);const [selected,setSelected]=useState(saved?.selected||'');
 const [settings,setSettings]=useState<Settings>(saved?.settings||defaults);const [packing,setPacking]=useState<Packing>(saved?.packing||packingDefaults('의류'));const [extra,setExtra]=useState(saved?.extra||0);const [fast,setFast]=useState(saved?.fast||false);const [feeMode,setFeeMode]=useState<'auto'|'regular'|'premium'>(saved?.feeMode||'auto');
 const [internationalShipping,setInternationalShipping]=useState<ShippingSettings>({...shippingDefaults,...saved?.internationalShipping});
 const [rawSaleSettings,setSaleSettings]=useState<SaleSettings>(()=>scopedSaleSettings(product,{...saleDefaults,...saved?.saleSettings},browserStorage)),[salePrices,setSalePrices]=useState<Record<string,number|null>>(saved?.salePrices||{});
 const saleSettings=useMemo(()=>scopedSaleSettings(product,rawSaleSettings,browserStorage),[product,rawSaleSettings]);
 const pricedSettings=useMemo(()=>productSaleSettings(product,candidate,saleSettings),[product,candidate,saleSettings]);
 const [fx,setFx]=useState<ExchangeQuote|null>(saved?.fx||null),[fxBusy,setFxBusy]=useState(false),[fxError,setFxError]=useState('');const fxGeneration=useRef(0);
 const [tab,setTabState]=useState(workspaceTab(location.hash));
 const editorGuard=useRef<EditorState>({...idleEditorState});
 const [photoLaunch,setPhotoLaunch]=useState<PhotoLaunch|null>(null),[photoMode,setPhotoMode]=useState<'product'|'library'>(saved?.product&&(saved.product.name||saved.product.url||saved.product.model)?'product':'library');
 function canLeaveEditor(){if(tab!=='이미지 편집')return true;const state=editorGuard.current,message=editorLeaveMessage(state);if(state.busy||state.saving){alert(message);return false;}if(message&&!confirm(message))return false;editorGuard.current={...idleEditorState};return true;}
 function setTab(next:string){if(next!==tab&&!canLeaveEditor())return;setTabState(next);if(next!=='이미지 편집')setPhotoLaunch(null);if(next==='이미지 편집'&&tab!==next&&(product.name||product.url||product.model))setPhotoMode('product');const hash=workspaceHash(next);if(!(next==='가져온 상품'&&location.hash.startsWith('#buyma-import')))history.replaceState(null,'',hash);}
 function openPhotos(mode:'single'|'batch'='single',ids?:string[]){if(!canLeaveEditor())return;setPhotoMode(product.name||product.url||product.model?'product':'library');setPhotoLaunch(ids?{id:crypto.randomUUID(),mode,photoIds:ids}:null);setTab('이미지 편집');}
 useEffect(()=>{const changed=()=>{const next=workspaceTab(location.hash);if(next!==tab){if(canLeaveEditor()){setTabState(next);setPhotoLaunch(null);}else history.replaceState(null,'',workspaceHash(tab));}};window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed);},[tab]);
 useEffect(()=>{const leaving=(e:BeforeUnloadEvent)=>{if(editorGuard.current.dirty||editorGuard.current.busy||editorGuard.current.saving){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',leaving);return()=>window.removeEventListener('beforeunload',leaving);},[]);const [busy,setBusy]=useState('');const [logs,setLogs]=useState<{stage:string;message:string;time:string}[]>([]);const [notice,setNotice]=useState(saved?'저장된 작업을 복원했습니다. 가격의 확인 시각을 점검하세요.':'URL을 분석하거나 상품 정보를 직접 입력해 시작하세요.');const [sizeInput,setSizeInput]=useState('');const [storageError,setStorageError]=useState('');const [official,setOfficial]=useState<{grams:number;size:string;source:string;checkedAt:string}|null>(saved?.official||null);const generation=useRef(0);
 useEffect(()=>{try{if(!browserStorage.write('pf.workspace.v1',{version:1,product,candidate,url,kurl,rows,selected,settings,packing,extra,fast,feeMode,official,internationalShipping,saleSettings,salePrices,fx}))throw new Error('storage');setStorageError('')}catch{setStorageError('브라우저 저장에 실패했습니다. 저장 공간 또는 개인정보 모드 설정을 확인하세요.')}},[product,candidate,url,kurl,rows,selected,settings,packing,extra,fast,feeMode,official,internationalShipping,saleSettings,salePrices,fx]);
 const imported=useImportedProducts(()=>setTab('가져온 상품'));
 const openedAnalysisVersion=useRef(savedAnalysis?.updatedAt||'');
 function currentWorkspace():BatchWorkspace{return {version:1,product,candidate,url:product.url||url,kurl,rows,selected,settings,packing,extra,fast,feeMode,official,internationalShipping,saleSettings,salePrices,fx};}
 const analysis=useImportAnalysis(imported.items,async (item,{deferPhotos})=>{
  if(item.source==='kream'){
   const result=await analyzeKreamImport(item,currentWorkspace(),url=>api('product',{url}),readAnalysis(browserStorage,item.id)?.result);
   const p=result.workspace.product;
   if(!result.cardOnly)seedImportListing(browserStorage,p);
   addHistory({id:p.url,name:p.name,url:p.url,model:p.model,at:new Date().toISOString()});
   return result;
  }
  if(item.sheet){const result=await analyzeSheetItem(item,readAnalysis(browserStorage,item.id)?.result??null,currentWorkspace(),api,collectImportDetailPhotos,{deferPhotos});seedImportListing(browserStorage,result.workspace.product);return result;}
  const d=await api('analyze',{url:item.url});
  const p=d.product as Product,warnings:string[]=[...(d.warnings||[])];let found:Product[]=[];
  try{const queries=searchQueries(p);if(queries.length){const r=await api('search',{query:queries[0],alternatives:queries.slice(1,3)});found=r.candidates;warnings.push(...(r.warnings||[]));if(r.incomplete)warnings.push('KREAM 후보 검색 일부 실패 · 작업실에서 다시 검색할 수 있습니다.');}}
  catch(e){warnings.push('KREAM 검색: '+(e as Error).message);}
  if(!p.sizes.length)warnings.push('사이즈를 찾지 못했습니다. 등록 전 확인하세요.');
  addHistory({id:p.url,name:p.name,url:p.url,model:p.model,at:new Date().toISOString()});
  return {workspace:analysisWorkspace(p,currentWorkspace()),candidates:found,warnings};
 });
 function saveActiveAnalysis(){if(!product.listingVariantId&&openedAnalysis.current===productImportId(product))saveAnalyzedWorkspace(browserStorage,currentWorkspace(),candidates,openedAnalysisVersion.current);}
 useEffect(()=>{if(busy)return;try{saveActiveAnalysis();}catch(e){setStorageError((e as Error).message);}},[product,candidate,url,kurl,rows,selected,settings,packing,extra,fast,feeMode,official,internationalShipping,saleSettings,salePrices,fx,candidates,busy]);
 function applyWorkspace(w:BatchWorkspace,found:Product[]=[],destination='BUYMA 등록 준비'){
  generation.current++;fxGeneration.current++;setFxBusy(false);setFxError('');setProduct(w.product);setCandidate(w.candidate);setCandidates(found);setUrl(w.url);setKurl(w.kurl);setRows(w.rows);setSelected(w.selected);setSettings(w.settings);setPacking(w.packing);setExtra(w.extra);setFast(w.fast);setFeeMode(w.feeMode);setOfficial(w.official);setInternationalShipping(w.internationalShipping);setSaleSettings(scopedSaleSettings(w.product,w.saleSettings,browserStorage));setSalePrices(w.salePrices);setFx(w.fx);setSearchText('');setLogs([]);setTab(destination);
 }
 function openImported(id:string,destination='BUYMA 등록 준비'){
  if(busy||analysis.progress.running||!canLeaveEditor())return false;
  try{saveActiveAnalysis();setRegistrationQueue({kind:'import',ids:analyzedItems.map(p=>p.id)});setRegistrationFocus(null);const result=restoreAnalysis(browserStorage,id);openedAnalysis.current=id;openedAnalysisVersion.current=readAnalysis(browserStorage,id)?.updatedAt||'';setPhotoMode('product');setPhotoLaunch(null);applyWorkspace(result.workspace,result.candidates,destination);setNotice(result.warnings.join(' ')||'저장된 분석 결과를 불러왔습니다. 등록할 상품명·설명·판매가를 확인하세요.');analysis.setError('');return true;}
  catch(e){analysis.setError((e as Error).message);setStorageError((e as Error).message);return false;}
 }
 useEffect(()=>{if(analysis.progress.running||!openedAnalysis.current||openedAnalysis.current!==productImportId(product))return;const record=analysis.records[openedAnalysis.current];if(record?.status==='ready'&&record.result&&record.updatedAt!==openedAnalysisVersion.current){openedAnalysisVersion.current=record.updatedAt;applyWorkspace(structuredClone(record.result.workspace),record.result.candidates,tab);}},[analysis.progress.running,analysis.records]);
 const analyzedItems=imported.items.filter(p=>analysis.records[p.id]?.status==='ready');
 const [workspaceTarget,setWorkspaceTarget]=useState<'listing'|'prices'|null>(null);
 const isBatchTab=tab==='일괄 출품'||tab==='미계산 상품';
 const viewQueue:BatchQueue=tab==='미계산 상품'?'unpriced':'listing';
 const queues=useMemo(()=>{
  const grouped:Record<BatchQueue,BatchEntry[]>={listing:[],unpriced:[]};
  for(const entry of batchEntries)grouped[batchQueue(entry)].push(entry);
  return grouped;
 },[batchEntries]);
 const productEntry=batchEntries.find(entry=>entry.id===batchProductId(product));
 const productQueue=productEntry?batchQueue(productEntry):'listing';
 useEffect(()=>{window.scrollTo(0,isBatchTab?batchScroll.current[viewQueue]:0)},[tab,isBatchTab,viewQueue]);
 useEffect(()=>{if(tab!=='분석 워크스페이스'||!workspaceTarget)return;const frame=requestAnimationFrame(()=>{const panel=document.getElementById(workspaceTarget==='listing'?'japanese-listing-panel':'price-cost-panel');if(panel instanceof HTMLDetailsElement){panel.open=true;panel.scrollIntoView({block:'start'});}setWorkspaceTarget(null);});return()=>cancelAnimationFrame(frame);},[tab,workspaceTarget]);
 function changeBatch(next:BatchEntry[],message=''){
  try{const current=readBatch(browserStorage);if(current.error)throw new Error(current.error);if(JSON.stringify(current.entries)!==JSON.stringify(batchEntries)){setBatchEntries(current.entries);throw new Error('다른 탭에서 목록이 변경되어 최신 내용을 불러왔습니다. 다시 시도하세요.');}
   const saved=saveBatch(browserStorage,replaceBatchQueue(current.entries,viewQueue,next));
   setBatchEntries(saved);
   const active=next.find(entry=>entry.id===batchProductId(product));
   const before=active&&current.entries.find(entry=>entry.id===active.id);
   if(active&&before&&JSON.stringify(active.workspace.rows)!==JSON.stringify(before.workspace.rows)&&JSON.stringify(rows)===JSON.stringify(before.workspace.rows))setRows(active.workspace.rows);
   for(const entry of next){
    const prior=current.entries.find(item=>item.id===entry.id);
    if(prior&&prior.draft.basePriceJpy!==entry.draft.basePriceJpy){
     if(!browserStorage.write(registrationBasePriceKey(entry.workspace.product),entry.draft.basePriceJpy??null)){
      setBatchError('목록에 가격을 저장했습니다. 등록 준비에서 최신 가격을 열려면 이 상품의 확인·수정을 누르세요.');
      return true;
     }
    }
   }
   setBatchNotice(message);setBatchError('');return true;}catch(error){setBatchError((error as Error).message);return false;}
 }
 function addToBatch(draft:DraftCsvInput,action?:BatchSaveAction){
  if(busy||((action==='previous'||action==='next')&&analysis.progress.running))throw new Error('현재 상품 분석을 마친 뒤 일괄 출품에 담으세요.');
  const current=readBatch(browserStorage);if(current.error)throw new Error(current.error);
  const workspace:BatchWorkspace={version:1,product,candidate,url,kurl,rows,selected,settings,packing,extra,fast,feeMode,official,internationalShipping,saleSettings,salePrices,fx};
  const exists=current.entries.some(e=>e.id===batchProductId(product));
  const next=saveBatch(browserStorage,upsertBatch(current.entries,workspace,draft));
  const destination=batchQueue(next.find(e=>e.id===batchProductId(product))!);
  setBatchEntries(next);setBatchError('');setBatchNotice(queueTab(destination)+(exists?'에서 상품 내용을 업데이트했습니다.':'에 상품을 담았습니다.'));
  if(action==='stay')return;
  if(action){const queue=registrationQueue??{kind:'batch' as const,ids:next.filter(e=>batchQueue(e)===destination).map(e=>e.id)};const currentId=queue.kind==='batch'?batchProductId(product):productImportId(product);const target=adjacentQueueId(queue.ids,currentId,action);
   if(target){try{if(queue.kind==='batch'){const entry=next.find(e=>e.id===target);if(!entry)throw Error('다음 상품이 목록에서 제외되었습니다.');if(!editBatch(entry,undefined,queue))throw Error('다음 상품을 열지 못했습니다. 목록에서 다시 선택하세요.');}else if(!openImported(target))throw Error('다음 상품을 열지 못했습니다. 가져온 상품에서 다시 선택하세요.');window.scrollTo(0,0);return;}catch(e){setBatchError('현재 상품은 저장했습니다. '+(e as Error).message);}}
  }
  setTab(queueTab(destination));
 }
 function addColorsToBatch(items:PreparedColorListing[]){
  if(busy||analysis.progress.running)throw Error('상품 분석이 끝난 뒤 색상을 담으세요.');
  const current=readBatch(browserStorage);if(current.error)throw Error(current.error);
  const next=saveBatch(browserStorage,appendColorListings(current.entries,items));
  setBatchEntries(next);setBatchError('');
  const unpriced=next.slice(current.entries.length).filter(e=>batchQueue(e)==='unpriced').length;
  setBatchNotice('추가한 색상 '+items.length+'개 중 일괄 출품 '+(items.length-unpriced)+'개, 미계산 상품 '+unpriced+'개에 담았습니다.');
  setRegistrationQueue(null);setTab(queueTab(unpriced===items.length?'unpriced':'listing'));
 }
 function addSplitToBatch(groups:SplitBatchDraft[]){
  if(busy||analysis.progress.running)throw new Error('현재 상품 분석을 마친 뒤 묶음을 담으세요.');
  const current=readBatch(browserStorage);if(current.error)throw new Error(current.error);
  if(JSON.stringify(current.entries)!==JSON.stringify(batchEntries)){setBatchEntries(current.entries);throw new Error('다른 탭에서 목록이 변경되어 최신 내용을 불러왔습니다. 묶음을 확인하고 다시 담으세요.');}
  const next=saveBatch(browserStorage,upsertSplitBatch(current.entries,currentWorkspace(),groups));
  setBatchEntries(next);setBatchError('');setBatchNotice(groups.length+'개 가격 묶음을 일괄 출품에 담았습니다. 같은 원본의 기존 항목은 이 묶음들로 교체했습니다. BUYMA에는 아직 전송하지 않았습니다.');
  setRegistrationQueue(null);setTab(queueTab(batchQueue(next.find(e=>e.split?.sourceId===batchSourceId(product))!)));
 }
 function editBatch(entry:BatchEntry,target?:RegistrationTarget,queue?:{kind:'batch'|'import';ids:string[]}){
  if(busy){setBatchError('현재 상품 분석이 끝난 뒤 확인·수정을 눌러주세요.');return false;}
  try{if(isBatchTab)batchScroll.current[viewQueue]=window.scrollY;setRegistrationQueue(queue??{kind:'batch',ids:queues[batchQueue(entry)].map(e=>e.id)});setRegistrationFocus(target?{target,at:Date.now()}:null);const w=restoreBatchEditor(browserStorage,entry);openedAnalysis.current='';openedAnalysisVersion.current='';generation.current++;fxGeneration.current++;setFxBusy(false);setFxError('');setProduct(w.product);setCandidate(w.candidate);setCandidates([]);setUrl(w.url);setKurl(w.kurl);setRows(w.rows);setSelected(w.selected);setSettings(w.settings);setPacking(w.packing);setExtra(w.extra);setFast(w.fast);setFeeMode(w.feeMode);setOfficial(w.official);setInternationalShipping(w.internationalShipping);setSaleSettings(scopedSaleSettings(w.product,w.saleSettings,browserStorage));setSalePrices(w.salePrices);setFx(w.fx);setSearchText('');setLogs([]);setBatchError('');setTab('BUYMA 등록 준비');return true;}catch(error){setBatchError((error as Error).message);return false;}
 }
 const activeQueue=registrationQueue??{kind:'batch' as const,ids:queues[productQueue].map(e=>e.id)};
 const queueIndex=activeQueue.ids.indexOf(activeQueue.kind==='batch'?batchProductId(product):productImportId(product));
 function openWorkspace(section?:'listing'|'prices'){setWorkspaceTarget(section||null);setTab('분석 워크스페이스');}
 const log=(stage:string,message:string)=>setLogs(old=>[{stage,message,time:new Date().toISOString()},...old].slice(0,30));
 async function api(action:string,body:unknown){const ctrl=new AbortController();const t=setTimeout(()=>ctrl.abort(),65000);try{const r=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:ctrl.signal});let d;try{d=await r.json()}catch{throw new Error('서버 기능에 연결되지 않았습니다. Pages Functions 실행 여부를 확인하세요.')}if(!d.ok)throw new Error(`${d.error?.code||'ERROR'}: ${d.error?.message||'조회 실패'}`);return d;}catch(e){if(ctrl.signal.aborted)throw new Error('TIMEOUT: 조회 시간이 초과되었습니다. 수동 입력은 계속 사용할 수 있습니다.');throw e}finally{clearTimeout(t)}}
 async function loadFx(){const id=++fxGeneration.current;setFxBusy(true);setFxError('');try{const result=await api('exchange-rate',{});if(id===fxGeneration.current)setFx(result.data);}catch(e){if(id===fxGeneration.current)setFxError((e as Error).message);}finally{if(id===fxGeneration.current)setFxBusy(false);}}
 const manualFx=fx?.method==='manual';useEffect(()=>{if(manualFx)return;void loadFx();const timer=setInterval(()=>void loadFx(),30*60000);return()=>clearInterval(timer);},[manualFx]);
 function applyFx(quote:ExchangeQuote){fxGeneration.current++;setFx(quote);setFxBusy(false);setFxError('');}
 function syncListingPricing(change:{basePriceJpy?:number|null;sizeReferences?:Record<string,number>;tax?:TaxPreference;analysis?:Pick<BatchWorkspace,'saleSettings'|'salePrices'>}){
  try {
   const current=readBatch(browserStorage);if(current.error)throw Error(current.error);
   const sourceId=batchSourceId(product),id=batchProductId(product),now=new Date().toISOString();
   let changed=false;
   const next=current.entries.map(entry=>{
    if(change.tax&&batchSourceId(entry.workspace.product)===sourceId){
     changed=true;
     const w={...entry.workspace,saleSettings:{...entry.workspace.saleSettings,...change.tax,customsProductKey:sourceId}};
     if(w.saleSettings.mode==='margin')return updateBatchPurchaseRows([entry],w,batchRegistrationCosts(w),now)[0];
     return {...entry,workspace:w,updatedAt:now};
    }
    if(entry.id===id&&change.analysis){
     changed=true;
     const w={...entry.workspace,...change.analysis};
     return updateBatchPurchaseRows([entry],w,batchRegistrationCosts(w),now)[0];
    }
    if('basePriceJpy' in change&&entry.id===id){
     changed=true;
     const sizes=entry.draft.sizes.map(row=>({...row,sale:change.sizeReferences?.[registrationSizeLabel(row.size)]??row.sale}));
     return {...entry,draft:{...entry.draft,basePriceJpy:change.basePriceJpy,sizes},updatedAt:now};
    }
    return entry;
   });
   if(changed){setBatchEntries(saveBatch(browserStorage,next));setBatchError('');}
  }catch(error){setBatchError((error as Error).message);setNotice('일괄 출품 반영 실패 · '+(error as Error).message);}
 }
 function changeTax(change:TaxPreference){
  if(!browserStorage.write(taxPreferenceKey(product),change)){setNotice('상품별 관세 설정을 저장하지 못했습니다.');return;}
  setSaleSettings({...saleSettings,...change,customsProductKey:batchSourceId(product)});
  syncListingPricing({tax:change});
 }
 function changeSale(change:Partial<SaleSettings>,size:string=selected){
  const {saleJpy,...other}=change;
  const nextSettings={...saleSettings,...other};
  const nextPrices='saleJpy' in change?{...salePrices,[size]:saleJpy??null}:salePrices;
  setSaleSettings(nextSettings);setSalePrices(nextPrices);
  syncListingPricing({analysis:{saleSettings:nextSettings,salePrices:nextPrices}});
 }
 function applySizeRows(change:SizeRowChange){
  const key=registrationStorageKey(product),savedSelection=browserStorage.read<unknown>(key,[]),excluded=Array.isArray(savedSelection)?savedSelection.filter((s):s is string=>typeof s==='string'):[];
  const next=remapSizeState(change,selected,salePrices,excluded),referenceSize=renamedSize(packing.referenceSize,change.renames);
  if(!browserStorage.write(key,next.excluded))throw new Error('사이즈 선택을 저장하지 못했습니다. 브라우저 저장 공간을 확인한 뒤 다시 시도하세요.');
  const pricingKey=registrationPricingKey(product),beforePricing=readRegistrationPricing(browserStorage,product);
  if(!browserStorage.write(pricingKey,remapPricingOptions(beforePricing,change.renames,change.rows.map(r=>r.size)))){browserStorage.write(key,savedSelection);throw new Error('사이즈별 가격 처리 옵션을 저장하지 못했습니다. 다시 시도하세요.');}
  setRows(change.rows);setSelected(next.selected);setSalePrices(next.prices);setPacking(p=>({...p,referenceSize}));
  return ()=>{const pricingSaved=browserStorage.write(pricingKey,beforePricing);if(!browserStorage.write(key,savedSelection)||!pricingSaved)throw new Error('사이즈 선택 복원에 실패했습니다. 다시 시도하세요.');setRows(rows);setSelected(selected);setSalePrices(salePrices);setPacking(p=>({...p,referenceSize:packing.referenceSize}));};
 }
 function editProduct(key:keyof Product,value:any){setProduct(p=>({...p,[key]:value,...(key==='brand'?{brands:manualBrands(value)}:{}),provenance:{...p.provenance,[key]:'수동 입력'}}));if(key==='model'||key==='brand'){setOfficial(null);setPacking(p=>({...p,basis:'추정값',source:'상품 변경 후 재확인 필요',referenceSize:''}));}if(key==='category')setPacking(packingDefaults(value));}
 async function analyze(analyzeUrl:string=url){if(busy||analysis.progress.running)return;openedAnalysis.current='';setSalePrices({});const id=++generation.current;setBusy('01 · BUYMA 상품 분석 중');setLogs([]);setCandidates([]);setSearchText('');setKurl('');setCandidate(null);setRows([]);setSelected('');setOfficial(null);setProduct(emptyProduct());setPacking(packingDefaults('의류'));try{const d=await api('analyze',{url:analyzeUrl});if(id!==generation.current)return;setProduct(d.product);addHistory({id:d.product.url,name:d.product.name,url:d.product.url,model:d.product.model,at:new Date().toISOString()});setPacking(packingDefaults(d.product.category));setRows(d.product.sizes.map((s:string)=>blankRow(s)));setSelected(d.product.sizes[0]||'');log('BUYMA',`상품 분석 성공 · ${d.product.model||'모델번호 없음'}`);setNotice(d.warnings?.join(' ')||'상품 분석 성공. KREAM 후보를 확인합니다.');await search(d.product,id);}catch(e){setNotice((e as Error).message);log('BUYMA',(e as Error).message)}finally{setBusy('')}}
 async function search(p=product,id=generation.current,override=''){
  setBusy('02 · 네이버에서 KREAM 후보 검색 중');setCandidates([]);
  try{
   const queries=searchQueries(p),query=override||queries[0]||'';
   setSearchText(query);
   const d=await api('search',{query,alternatives:override?[]:queries.slice(1,3)});
   if(id!==generation.current)return;
   setCandidates(d.candidates);
   const msg=d.candidates.length
    ?`네이버 검색에서 ${d.candidates.length}개 후보를 찾았습니다. 검색어 관련도 순으로 표시하며 동일 여부는 직접 확인하세요.`
    :d.incomplete?'추가 검색이 중단되어 후보를 확인하지 못했습니다. 조회 기록을 확인하거나 URL을 직접 입력하세요.'
    :'네이버 검색에서 KREAM 상품 후보를 찾지 못했습니다. KREAM 전체에 상품이 없다는 뜻은 아닙니다. 검색어를 바꾸거나 URL을 직접 입력하세요.';
   setNotice(msg+(d.incomplete&&d.candidates.length?' 일부 검색이 실패해 앞서 찾은 후보를 표시합니다.':''));log('KREAM 검색',msg);
   d.attempts?.forEach((a:{query:string;count:number;error?:string})=>log('검색어',a.query+' · '+(a.error?'중단: '+a.error:a.count+'개 후보')));
   d.warnings?.forEach((s:string)=>log('후보 조회',s));
  }catch(e){if(id!==generation.current)return;setNotice((e as Error).message);log('KREAM 검색',(e as Error).message);}
  finally{if(id===generation.current)setBusy('');}
 }

 function choose(p:Product){setCandidate(p);setKurl(p.url);const sizes=p.sizes.length?p.sizes:product.sizes;setRows(sizes.map(s=>blankRow(s,p.url)));setSelected(sizes[0]||'');setNotice('상품 선택 완료. 사이즈별 즉시 구매가는 조회 불가입니다. 확인한 가격을 직접 입력하세요.');log('구매가격','조회 불가 · 공개 연동에서 현재 사이즈별 구매가를 검증하지 못했습니다.');}
 async function loadKream(){if(busy)return;setBusy('03 · KREAM 상품 확인 중');setCandidate(null);setRows([]);setSelected('');try{const d=await api('product',{url:kurl.trim()});choose(d.product);log('상품 확인',d.product.model||'모델번호 미확인');}catch(e){const u=kurl.trim();if(/^https:\/\/(www\.)?kream\.co\.kr\/products\/\d+\/?$/.test(u)){setCandidate({...emptyProduct(),platform:'manual',url:u,provenance:{url:'사용자가 지정한 링크 · 상세정보 미확인'}});setRows(product.sizes.map(s=>blankRow(s,u)));setSelected(product.sizes[0]||'');}setNotice((/^https:\/\/(www\.)?kream\.co\.kr\/products\/\d+\/?$/.test(u)?'KREAM URL은 후보로 보관했습니다. 상세 조회 실패로 동일 상품은 미확인입니다. 아래 직접 입력에서 상품명·모델번호를 보완하세요. ':'올바른 KREAM 상품 URL을 입력하세요. ')+(e as Error).message);log('상품 확인',(e as Error).message)}finally{setBusy('')}}
 async function loadWeight(){setBusy('04 · 브랜드 공식 무게 확인 중');try{const d=await api('weight',{brand:product.brand,model:product.model});setOfficial(d.weight);setNotice(`공식 ${d.weight.size} 사이즈 ${d.weight.grams}g 확인. 아래 적용 버튼으로 반영하세요.`);log('공식 무게',`${d.weight.size} · ${d.weight.grams}g`)}catch(e){setNotice((e as Error).message);log('공식 무게',(e as Error).message)}finally{setBusy('')}}
 function reference(){setSalePrices({});generation.current++;const p:Product={...emptyProduct(),research:referenceResearch.buyma as ResearchData,referenceOfficial:referenceResearch.official as ResearchData,platform:'reference',url:sample,brand:'Salomon',name:'UNI Cross Insulation Jacket Light Grey',originalName:'Salomon UNI Cross Insulation Jacket Light Grey ★人気',model:'LD0274200',color:'Light Grey',category:'의류',image:'https://cdn-images.buyma.com/imgdata/item/260914/0137718102/827668889/428.jpg',sizes:['XS','S','M','L','XL','XXL'],fetchedAt:'2026-10-21T13:00:00Z',provenance:Object.fromEntries(['brand','name','originalName','model','color','image','sizes','category'].map(k=>[k,'2026-10-21 검증 참고자료 · 실시간 조회 아님']))};setProduct(p);setUrl(sample);const c={...p,image:'',research:undefined,referenceOfficial:undefined,platform:'reference',url:'https://kream.co.kr/products/1068133',name:'살로몬 UNI 크로스 인슐레이션 자켓 라이트 그레이',originalName:'Salomon UNI Cross Insulation Jacket Light Grey'};setCandidates([]);choose(c);setSelected('L');setPacking(packingDefaults('의류'));setOfficial({grams:517,size:'L',source:'https://salomon.co.kr/products/ld0274200',checkedAt:'2026-10-21T13:00:00Z'});setNotice('2026-10-21 공개 페이지로 검증한 참고정보입니다. 현재 검색 결과가 아니며 가격은 포함하지 않습니다.');log('참고자료','사용자가 검증 참고정보를 불러왔습니다. 가격 없음.');}
 function addSize(){const names=sizeInput.split(/[,\s]+/).map(s=>s.trim().toUpperCase()).filter(Boolean);setRows(old=>[...old,...[...new Set(names)].filter(s=>!old.some(r=>r.size===s)).slice(0,50).map(s=>blankRow(s,candidate?.url))]);if(!selected&&names.length)setSelected(names[0]);setSizeInput('')}
 const premium=feeMode==='premium'||(feeMode==='auto'&&premiumEligible(product));const chosen=rows.find(r=>r.size===selected);const costs=rowCost(chosen,settings,premium,fast,extra);
 const effectivePacking=(packing.basis==='공식 자료'||packing.basis==='실측값')&&packing.referenceSize&&packing.referenceSize!==selected?{...packing,basis:'추정값' as const,source:`${packing.referenceSize} 사이즈 무게를 참고한 추정 · ${selected||'미선택'} 실제 무게 미확인`}:packing;
 const weights=weight(effectivePacking);
 const shippingKg=internationalShipping.basis==='manual'?internationalShipping.manualKg:internationalShipping.basis==='actual'?weights?.actual:weights?.comparison;
 const internationalCost=jkShipping(shippingKg,internationalShipping.surcharge),activeSale={...pricedSettings,saleJpy:salePrices[selected]??null};

 function savePurchaseRows(nextRows:Price[]){
  if(busy||analysis.progress.running)throw new Error('상품 분석이 끝난 뒤 구매 원가를 수정하세요.');
  const current=readBatch(browserStorage);
  if(current.error)throw new Error(current.error);
  if(JSON.stringify(current.entries)!==JSON.stringify(batchEntries)){
   setBatchEntries(current.entries);
   throw new Error('다른 화면에서 일괄 출품 목록이 변경되었습니다. 해당 상품을 다시 열고 수정하세요.');
  }
  const next=updateBatchPurchaseRows(current.entries,{...currentWorkspace(),rows:nextRows},{costs:settings,premium,fast,extra,shippingKrw:internationalCost?.total??null,rate:fx?.krwPer100Jpy??null,settings:pricedSettings,prices:salePrices},undefined,nextRows.filter((row,index)=>row!==rows[index]).map(row=>row.size));
  if(next!==current.entries){setBatchEntries(saveBatch(browserStorage,next));}
  setRows(nextRows);
 }
 const changePurchasePrice=(size:string,amount:number|null)=>savePurchaseRows(purchasePriceRows(rows,size,amount));
 const changePurchaseAvailability=(size:string,availability:'available'|'out-of-stock')=>savePurchaseRows(manualStockChange(rows,size,availability).rows);

 const query=searchText||searchQueries(product)[0]||'';
 return <><aside className="sidebar"><a className="brand" href="#workspace" onClick={e=>{e.preventDefault();setTab('분석 워크스페이스')}}><span className="logo">pf</span>Product Finder<span className="version">1.0</span></a><div className="nav-label">WORKSPACE</div>{['분석 워크스페이스','가져온 상품','이미지 편집','BUYMA 등록 준비','일괄 출품','미계산 상품','검색 기록','수수료 설정','시험 기능','사용 가이드'].map((t,i)=><button className={'nav '+(tab===t?'active':'')} title={t} aria-current={tab===t?'page':undefined} onClick={()=>setTab(t)} key={t}><span>{['▦','⇥','▧','▤','▥','₩','◷','⚙','⚙','ⓘ'][i]}</span>{t}{t==='가져온 상품'&&<span className="batch-nav-count">{imported.items.length}</span>}{(t==='일괄 출품'||t==='미계산 상품')&&<span className="batch-nav-count">{queues[t==='미계산 상품'?'unpriced':'listing'].length}</span>}</button>)}<div className="sidebar-bottom"><span className="dot"/> 로컬 저장 활성화<p>작업 내용은 이 브라우저에 저장됩니다.</p><small>BUYMA → KREAM<br/>PRODUCT RESEARCH TOOL</small></div></aside>
 <main><header><div className="breadcrumb">워크스페이스 <span>/</span> {tab}</div><span className="header-badge">KRW / JPY · 한국어</span></header><div className={'page '+(tab==='이미지 편집'?'studio-page':'')}><div className="heading"><div><div className="eyebrow">PRODUCT INTELLIGENCE</div><h1>{tab==='분석 워크스페이스'?'상품을 찾고, 원가를 확인하세요.':tab}</h1><p>{tab==='이미지 편집'?'상품을 고르고, 사진을 편집한 뒤 등록 준비로 이어가세요.':tab==='BUYMA 등록 준비'?'상품명·설명·판매가를 복사하거나 일괄 출품에 담으세요.':tab==='미계산 상품'?'기본 판매가를 저장한 뒤, ZIP에 담을 상품을 선택하세요.':tab==='일괄 출품'?'출품할 상품을 선택하고 BUYMA용 CSV ZIP을 내려받으세요.':'상품 정보부터 구매 비용, 박스 포장 무게까지 한곳에서.'}</p></div><div><span className="badge neutral">BUYMA → KREAM</span>{tab!=='이미지 편집'&&<button disabled={!!busy||analysis.progress.running} onClick={()=>openPhotos()}>상품 사진 편집 →</button>}</div></div>
 {storageError&&<div className="alert">{storageError}</div>}
 {analysis.progress.running&&tab!=='가져온 상품'&&<div className="import-progress" role="status"><b>선택 상품 분석 중 · {analysis.progress.done+analysis.progress.failed} / {analysis.progress.total}</b><button onClick={()=>setTab('가져온 상품')}>진행 상황 보기</button></div>}
 <div inert={analysis.progress.running&&tab!=='가져온 상품'}>{tab==='이미지 편집'&&<div className="studio-product-bar"><label className="field"><span>편집할 사진</span><select aria-label="이미지 편집할 상품" disabled={!!busy} value={photoMode==='library'?'__library__':analyzedItems.some(p=>p.id===productImportId(product))?productImportId(product):'__current__'} onChange={e=>{const id=e.target.value;if(id==='__library__'||id==='__current__'){if(!canLeaveEditor())return;setPhotoMode(id==='__library__'?'library':'product');setPhotoLaunch(null);}else openImported(id,'이미지 편집');}}><option value="__library__">일반 사진 · 상품 연결 없이 편집</option>{(product.name||product.url||product.model)&&!analyzedItems.some(p=>p.id===productImportId(product))&&<option value="__current__">{product.name||product.model||'현재 상품'}</option>}{analyzedItems.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><p>{photoMode==='library'?'상품 분석 없이 사진 편집·로고·KREAM 수집을 이용할 수 있습니다.':'선택한 상품에 편집본을 저장하고 등록 준비로 바로 이동합니다.'}</p></div>}
 {analysis.photoProgress.running&&tab!=='가져온 상품'&&<div className="import-progress" role="status"><b>상세 사진 수집 중 · {analysis.photoProgress.done+analysis.photoProgress.failed} / {analysis.photoProgress.total}</b><span>상품 편집을 계속할 수 있습니다.</span><button onClick={()=>setTab('가져온 상품')}>사진 수집 확인</button></div>}
 {tab==='BUYMA 등록 준비'&&analyzedItems.length>0&&<div className="import-registration-bar"><label className="field"><span>분석 완료 상품 · {analyzedItems.length}개</span><select aria-label="등록 준비할 분석 완료 상품" disabled={!!busy} value={analyzedItems.some(p=>p.id===productImportId(product))?productImportId(product):''} onChange={e=>openImported(e.target.value)}><option value="" disabled>상품 선택</option>{analyzedItems.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button onClick={()=>setTab('가져온 상품')}>가져온 상품 목록</button><p>상품별 편집 내용은 자동 저장됩니다. 상품명·설명·판매가 확인 후 일괄 출품에 담으세요.</p></div>}
 {tab==='이미지 편집'?<ProductPhotos product={photoMode==='library'?generalPhotoProduct:product} candidate={photoMode==='library'?null:candidate} standalone={photoMode==='library'} launch={photoLaunch} onEditorState={state=>{editorGuard.current=state;}} onRegistration={()=>setTab('BUYMA 등록 준비')}/>:tab==='가져온 상품'?<ImportedProducts data={imported} analysis={analysis} busy={!!busy} onRegistration={openImported}/>:tab==='BUYMA 등록 준비'?<RegistrationReady onSupplierRows={savePurchaseRows} onTaxChange={changeTax} onListingPriceChange={(value,sizeReferences)=>syncListingPricing({basePriceJpy:value,sizeReferences})} colorWorkspace={currentWorkspace()} batchEntries={batchEntries} onColorBatchAdd={addColorsToBatch} navigation={queueIndex<0?undefined:{index:queueIndex,total:activeQueue.ids.length}} focusRequest={registrationFocus} onPhotos={openPhotos} kreamUrl={kurl} candidate={candidate} key={listingStorageKey(product)+'|'+(analysis.records[productImportId(product)]?.updatedAt||'')} product={product} rows={rows} onPurchasePrice={changePurchasePrice} onPurchaseAvailability={changePurchaseAvailability} costs={settings} premium={premium} fast={fast} extra={extra} shippingKrw={internationalCost?.total??null} rate={fx?.krwPer100Jpy??null} settings={pricedSettings} prices={salePrices} quoteDate={fx?.date||''} onWorkspace={openWorkspace} onBatchAdd={addToBatch} onSplitBatchAdd={addSplitToBatch} batchLabel={productEntry?.split?.label} batchTab={queueTab(productQueue)} onOpenBatch={()=>setTab(queueTab(productQueue))} batchCount={batchEntries.length} inBatch={!!productEntry}/>:isBatchTab?<BatchListing allEntries={batchEntries} checkSession={checkSession} setCheckSession={setCheckSession} key={viewQueue} queue={viewQueue} totalCount={batchEntries.length} entries={queues[viewQueue]} notice={batchNotice} error={batchError} onChange={changeBatch} onEdit={editBatch} onRegistration={()=>setTab('BUYMA 등록 준비')}/>:tab==='검색 기록'?<HistoryPanel onSelect={u=>{setUrl(u);setTab('분석 워크스페이스');setNotice('기록의 URL을 불러왔습니다. 상품 분석을 눌러 최신 정보를 조회하세요.')}}/>:tab==='수수료 설정'?<section className="panel"><div className="panel-title"><h2>구매 수수료 및 배송비</h2><button onClick={()=>setSettings(defaults)}>기본값 복원</button></div><p>공식 정책 확인일: 2026-11-05 · 수정일: 2026-06-11. 이 설정은 현재 브라우저에만 적용됩니다.</p><div className="grid3">{([['regular','일반 수수료 (VAT 별도, %)'],['premium','프리미엄 수수료 (VAT 별도, %)'],['vat','VAT (%)'],['cap','수수료 상한 (원)'],['normalShipping','일반 배송비 (원)'],['fastShipping','빠른 배송비 (원)']] as const).map(([key,label])=><Field key={key} label={label} type="number" value={settings[key]} onChange={v=>setSettings(s=>({...s,[key]:Math.max(0,Number(v))}))}/>)}</div><label className="check"><input type="checkbox" checked={settings.capIncludesVat} onChange={e=>setSettings(s=>({...s,capIncludesVat:e.target.checked}))}/> 상한 30만원을 VAT 포함 금액으로 해석</label><label className="field"><span>원 단위 처리 (계산 가정)</span><select value={settings.rounding} onChange={e=>setSettings(s=>({...s,rounding:e.target.value as Settings['rounding']}))}><option value="round">반올림</option><option value="floor">버림</option><option value="ceil">올림</option></select></label><div className="note">공식 안내는 3% / 2% (VAT 별도), 수수료 최대 30만원입니다. 상한의 VAT 포함 여부와 원 단위 처리 기준은 명시되지 않아 기본값은 <b>VAT 적용 전 상한, 원 단위 반올림</b>으로 계산합니다. 실제 결제 내역과 다를 수 있습니다.<br/>프리미엄: Chanel·Hermes 가방, Rolex·Audemars Piguet·Patek Philippe·Vacheron Constantin 시계. 프로모션은 별도 기준을 설정하세요. 실제 결제창 금액이 다르면 사이즈별 표의 ‘실제 수수료 입력’에 VAT 포함 금액을 입력하세요.</div><Link href="https://kream.co.kr/faq/241/">KREAM 공식 정책</Link></section>:tab==='시험 기능'?<ExperimentalSettings/>:tab==='사용 가이드'?<section className="panel prose"><h2>처음부터 끝까지, 확인 가능한 값으로</h2><ol><li>BUYMA 상품 주소를 입력합니다. 추출되지 않은 필드는 직접 수정합니다.</li><li>모델번호로 KREAM을 검색합니다. 자동 검색이 제한되면 검색 페이지를 열고 상품 URL을 붙여넣습니다.</li><li>후보의 모델번호를 확인합니다. 모델번호가 다르면 동일 상품으로 확정하지 않습니다.</li><li>현재 구매 화면의 사이즈별 즉시 구매가를 직접 입력하거나 가격표 이미지로 가져옵니다.</li><li>사이즈를 선택하고 포장 구성과 박스 치수를 조정합니다.</li></ol><h3>데이터와 계산 기준</h3><p>공개 HTML 분석과 네이버 검색 API를 사용합니다. 로그인·CAPTCHA 우회, 비공개 API 호출은 하지 않습니다. 접근 정책 확인 실패도 수동 입력으로 전환합니다. 현재 가격의 직접 입력과 가격표 이미지 인식을 지원하며 이미지 반영 출처를 구분합니다.</p><p>공식 무게와 포장재 추정 무게는 서로 다른 근거입니다. 박스 포장 총중량은 항상 예상값이며, 비교중량은 배송사의 최종 청구 중량이 아닙니다.</p><p>작업 내역은 현재 브라우저에 저장됩니다. 아래 버튼은 현재 작업과 설정을 삭제합니다.</p><button className="danger" onClick={()=>{if(confirm('현재 상품·가격·설정을 모두 초기화할까요?')){localStorage.removeItem('pf.workspace.v1');location.reload()}}}>작업 초기화</button></section>:<>
 <section className="panel search-panel"><label htmlFor="buyma-url" className="input-title">상품 URL 분석</label><div className="search-line"><span className="link-icon">↗</span><input id="buyma-url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="BUYMA 상품 URL을 붙여넣으세요" onKeyDown={e=>e.key==='Enter'&&!busy&&analyze()}/><button className="primary" disabled={!!busy||analysis.progress.running||!url} onClick={()=>void analyze()}>{busy?'분석 중…':'상품 분석 →'}</button></div><div className="search-bottom"><span>지원 사이트 <b>BUYMA</b> <span className="muted">· 로그인 없이 공개된 정보만 조회</span></span><button className="text-button" disabled={!!busy} onClick={()=>setUrl(sample)}>테스트 URL 넣기</button><button className="text-button" disabled={!!busy} onClick={reference}>검증 참고정보 불러오기</button></div></section>
 <div className="steps">{['상품 URL 분석','동일 상품 확인','사이즈별 가격','포장 · 원가 분석'].map((s,i)=><div className={(busy.startsWith('0'+(i+1))?'running ':'')+(i===0&&product.name?'done':'')} key={s}><span>{String(i+1).padStart(2,'0')}</span>{s}</div>)}</div>
 <div className={'notice '+(busy?'loading':'')} role="status" aria-live="polite"><span>{busy?'◌':'ⓘ'}</span><div>{busy||notice}</div></div>
 <div className="dashboard"><div className="main-column"><section className="panel"><div className="panel-title"><h2><span className="section-number">01</span> 상품 정보</h2><span className="badge neutral">{product.platform==='reference'?'검증 참고자료':product.fetchedAt?'공개 페이지 분석':'직접 입력 가능'}</span></div><div className="product-editor"><div className="product-photo">{product.image?<img src={product.image} alt={product.name||'상품 이미지'} onError={e=>{e.currentTarget.style.display='none'}}/>:<div className="placeholder"><span>▧</span><p>상품 이미지</p></div>}</div><div className="product-fields"><div className="grid2"><Field label="참여 브랜드 (× 또는 쉼표로 구분)" value={brandLabel(product)} onChange={v=>editProduct('brand',v)} hint={product.provenance.brand}/><Field label="모델번호 / SKU" value={product.model} onChange={v=>editProduct('model',v)} hint={product.provenance.model}/></div><Field label="상품명 (한국어 / 영어)" value={product.name} onChange={v=>editProduct('name',v)} hint={product.provenance.name}/><div className="grid2"><Field label="색상" value={product.color} onChange={v=>editProduct('color',v)} hint={product.provenance.color}/><label className="field"><span>카테고리</span><select value={product.category} onChange={e=>editProduct('category',e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select><small>{product.provenance.category||'직접 선택 가능'}</small></label></div></div></div><div className="brand-chips">{productBrands(product).map(b=><span className="badge neutral" key={b.name} title={b.evidence}>{b.name}<small>{b.source==='title'?'상품명에서 확인':b.source==='manual'?'직접 입력':'상품 정보'}</small></span>)}</div><details><summary>원본 상품명 · 상품번호 · 출처 보기</summary><Field label="일본어 원본 상품명 (원문 유지)" value={product.originalName} onChange={v=>editProduct('originalName',v)}/><p className="muted">BUYMA 내부 번호: {product.listingId||product.url.match(/item\/(\d+)/)?.[1]||'미확인'} · 제조사 모델번호: {product.model||'미확인'}</p><small>확인: {stamp(product.fetchedAt)} · 사이즈 출처: {product.provenance.sizes||'미확인'}</small><p><Link href={product.url}>BUYMA 상품 보기</Link></p></details>
 </section><CollapsiblePanel title="KREAM 동일 상품 연결"><div className="panel-title"><h3>동일 상품 후보 확인</h3><Link href={'https://kream.co.kr/search?keyword='+encodeURIComponent(query)}>KREAM 검색 열기</Link></div><p className="muted">네이버 검색 API로 최대 3개 검색어를 확인하고, 품번·상품명 관련도 순으로 후보를 표시합니다. <a href="https://developers.naver.com/products/service-api/search/search.md" target="_blank" rel="noopener noreferrer">NAVER 검색 제공</a> · 자동 검색 미확인은 상품 부재를 의미하지 않습니다. 설명에서 찾은 코드 후보는 검색용이며 동일 상품 확정 근거가 아닙니다.</p><div className="inline"><input aria-label="KREAM 검색어" value={query} onChange={e=>setSearchText(e.target.value)} placeholder="브랜드 + 모델명 / 품번"/></div><div className="inline">{searchQueries(product).map(q=><button className="text-button" key={q} onClick={()=>setSearchText(q)}>{q}</button>)}</div><div className="inline"><input aria-label="KREAM 상품 URL" placeholder="https://kream.co.kr/products/..." value={kurl} onChange={e=>setKurl(e.target.value)}/><button disabled={!!busy||!kurl} onClick={loadKream}>URL 확인</button><button disabled={!!busy||!query} onClick={()=>search(product,generation.current,query)}>다시 검색</button></div>
 {candidates.map((c,i)=><div key={c.url+i}><button className="candidate" disabled={!!busy} onClick={()=>choose(c)}>{c.image&&<img src={c.image} alt="후보 상품"/>}<span><b>{c.name}</b><small>{c.model||'모델번호 없음'} · {match(product,c).status}</small>{!!c.searchEvidence?.matchedTerms.length&&<small>검색어 포함: {c.searchEvidence.matchedTerms.join(' · ')}</small>}{c.searchEvidence?.query&&<small>추가 검색: {c.searchEvidence.query} · 품번·동일 여부 확인 필요</small>}</span><span>선택 →</span></button><details className="candidate-preview"><summary>선택 전 상세 비교 · {c.name}</summary><ProductComparison product={product} candidate={c}/></details></div>)}
 {candidate&&<><ProductComparison product={product} candidate={candidate}/><p className="muted">{candidate.platform==='reference'?'2026-10-21 검증 참고자료 · 현재 조회 아님':candidate.platform==='naver-search'?'네이버 검색 후보 · KREAM 상세·가격 미확인':candidate.platform==='manual'?'사용자 지정 URL · 상세정보 수동 입력 / 미확인':'공개 페이지 · '+stamp(candidate.fetchedAt)}</p></>}
 <details><summary>자동 확인 실패 시 KREAM 상품 정보 직접 입력</summary><p className="muted">상품 URL과 원본 페이지에서 확인한 모델번호를 입력하세요. 직접 입력한 정보임을 표시합니다.</p><button onClick={()=>{setCandidate({...emptyProduct(),platform:'manual',url:/^https:\/\/(www\.)?kream\.co\.kr\/products\/\d+\/?$/.test(kurl)?kurl:'',name:'수동 입력 상품',provenance:{model:'수동 입력'}});setRows([]);setSelected('')}}>수동 후보 만들기</button>{candidate?.platform==='manual'&&<div className="grid2">{(['name','originalName','brand','model','color'] as const).map(key=><Field key={key} label={{name:'한국어 상품명',originalName:'영문 상품명',brand:'브랜드',model:'KREAM 모델번호',color:'색상'}[key]} value={candidate[key]} onChange={v=>setCandidate(c=>c?{...c,[key]:v}:c)} hint="수동 입력"/>)}</div>}</details></CollapsiblePanel>
 <ResearchPanel key={product.url+'|'+product.model+'|'+(candidate?.url||'')} product={product} candidate={candidate} kreamUrl={kurl} selected={selected} api={api} onEditPhotos={openPhotos}/>
 <CollapsiblePanel id="price-cost-panel" title="사이즈별 구매 원가" number="02" className="prices" badge={<span className="badge blue">이미지 가격표 지원</span>}><p className="muted">현재 즉시 구매가를 직접 입력하거나 가격표 이미지에서 가져오세요.</p><PriceImageImport key={product.url+'|'+product.model+'|'+kurl} rows={rows} sourceUrl={kurl||product.url} onApply={applySizeRows}/><div className="controls"><label>배송 <select value={fast?'fast':'normal'} onChange={e=>setFast(e.target.value==='fast')}><option value="normal">일반 배송</option><option value="fast">빠른 배송</option></select></label><label>수수료 <select value={feeMode} onChange={e=>setFeeMode(e.target.value as typeof feeMode)}><option value="auto">자동 분류 ({premiumEligible(product)?'프리미엄':'일반'})</option><option value="regular">일반</option><option value="premium">프리미엄 (직접 지정)</option></select></label><label>추가 비용 / 건 <input aria-label="추가 비용" type="number" min="0" value={extra} onChange={e=>setExtra(Math.max(0,Number(e.target.value)))}/></label></div><SizePriceTable onRows={applySizeRows} rows={rows} selected={selected} onSelect={setSelected} costs={settings} premium={premium} fast={fast} extra={extra} shippingKrw={internationalCost?.total??null} quote={fx} settings={pricedSettings} prices={salePrices} onSettings={changeSale} onSalePrice={(size,amount)=>changeSale({saleJpy:amount},size)} onFee={(size,feeOverride)=>setRows(old=>old.map(r=>r.size===size?{...r,feeOverride}:r))} onPrice={(size,amount)=>setRows(old=>purchasePriceRows(old,size,amount))} onRemove={size=>{setRows(old=>old.filter(r=>r.size!==size));setSalePrices(old=>{const next={...old};delete next[size];return next;});if(selected===size)setSelected('');}}/><div className="inline size-add"><input aria-label="사이즈 추가" value={sizeInput} onChange={e=>setSizeInput(e.target.value)} placeholder="사이즈 추가: XS, S, M, L 또는 260, 270" onKeyDown={e=>e.key==='Enter'&&addSize()}/><button onClick={addSize} disabled={!sizeInput.trim()}>사이즈 추가</button></div><small>국내 원가 = 구매가 + VAT 포함 수수료 + 국내 배송비 + 추가 비용. 선택한 사이즈의 상세 계산은 오른쪽 요약에서 확인하세요. 이미지 가격은 촬영 시점 기준입니다.</small></CollapsiblePanel>
 <CollapsiblePanel title="골판지 박스 포장 분석" number="03" badge={<span className="badge warning">포장 후 무게는 예상값</span>}><PackingPresets packing={packing} onApply={setPacking} productName={product.name}/><div className="weight-source"><div><b>상품 무게 근거</b><p>{effectivePacking.basis} · {effectivePacking.source}</p></div><button disabled={!!busy||!product.model} onClick={loadWeight}>공식 무게 조회</button></div>{official&&<div className="note">공식 {official.size} 사이즈: <b>{official.grams}g</b> · 확인 {stamp(official.checkedAt)} <Link href={official.source}>출처</Link><br/><button onClick={()=>setPacking(p=>({...p,product:official.grams,basis:selected===official.size?'공식 자료':'추정값',source:selected===official.size?official.source:`${official.size} 사이즈 공식값 참고 · 선택 사이즈 실제값 미확인`,referenceSize:official.size}))}>{selected||'선택'} 사이즈에 {selected===official.size?'공식값':'참고 추정값'} 적용</button></div>}
 <div className="grid3">{([['product','상품 자체 무게 (g)'],['package','기본 패키지 / 신발 상자 (g)'],['box','외부 골판지 박스 (g)'],['cushion','완충재 (g)'],['tape','테이프 · 기타 포장재 (g)']] as const).map(([key,label])=><Field key={key} label={label} type="number" value={packing[key]} onChange={v=>setPacking(p=>({...p,[key]:Math.max(0,Number(v)),...(key==='product'?{basis:'추정값',source:'사용자 입력 · 근거를 선택하세요',referenceSize:''}:{})}))}/>)}<label className="field"><span>상품 무게 근거 선택</span><select value={effectivePacking.basis} onChange={e=>setPacking(p=>({...p,basis:e.target.value as Packing['basis'],source:'사용자 지정',referenceSize:selected}))}><option>추정값</option><option>실측값</option><option>공식 자료</option></select></label></div><Field label="무게 근거 / 출처 (사용자 기록)" value={packing.source} onChange={v=>setPacking(p=>({...p,source:v}))}/><label className="check"><input type="checkbox" checked={packing.included} onChange={e=>setPacking(p=>({...p,included:e.target.checked}))}/> 상품 무게에 기본 패키지 중량이 이미 포함됨 (중복 합산 제외)</label><div className="divider"/><div className="panel-title"><h3>박스 크기 & 부피무게</h3><select aria-label="추천 박스" defaultValue="" onChange={e=>{const [length,width,height]=e.target.value.split(',').map(Number);if(length)setPacking(p=>({...p,length,width,height}))}}><option value="" disabled>규격 선택</option><option value="30,25,10">소형 · 30 × 25 × 10</option><option value="35,28,12">중형 · 35 × 28 × 12</option><option value="40,30,15">대형 · 40 × 30 × 15</option></select></div><div className="grid4">{([['length','가로 (cm)'],['width','세로 (cm)'],['height','높이 (cm)'],['divisor','환산계수']] as const).map(([key,label])=><Field key={key} label={label} type="number" value={packing[key]} onChange={v=>setPacking(p=>({...p,[key]:Math.max(0,Number(v))}))}/>)}</div>{!weights&&<div className="alert">박스 치수와 환산계수는 0보다 커야 합니다.</div>}<div className="weight-stats"><div><span>포장재 합계</span><b>{weights?.materials??'—'} g</b></div><div><span>포장 후 예상 실제 중량</span><b>{kg(weights?.actual)}</b></div><div><span>부피무게</span><b>{kg(weights?.volumetric)}</b></div></div><p className="muted">부피무게 = 가로 × 세로 × 높이 ÷ {packing.divisor.toLocaleString()}. 기본 무게는 카테고리별 추정치입니다. 배송사의 반올림 및 청구 기준은 반영하지 않습니다.</p></CollapsiblePanel>
 <InternationalCosts weights={weights} shipping={internationalShipping} onShipping={change=>setInternationalShipping(p=>({...p,...change}))} quote={fx} loading={fxBusy} error={fxError} onRefresh={()=>void loadFx()} onQuote={applyFx}/>
 <details className="panel"><summary>조회 단계별 기록 · {logs.length}건</summary>{logs.map((l,i)=><div className="log" key={i}><b>{l.stage}</b><span>{l.message}</span><small>{stamp(l.time)}</small></div>)}{!logs.length&&<p>이번 실행에서 기록된 조회가 없습니다.</p>}</details></div>
 <aside className="summary-column"><CostSummary onTaxChange={changeTax} selected={selected} costs={costs} weights={weights} shipping={internationalCost} quote={fx} settings={activeSale} onSettings={changeSale} source={chosen?.source||'unavailable'}/><section className="help-card"><span>✓</span><h3>출처가 분명한 분석</h3><p>자동 조회, 수동 입력, 추정값을 구분합니다. 확인하지 못한 가격은 채우지 않습니다.</p><button className="text-button" onClick={()=>setTab('수수료 설정')}>수수료 계산 기준 보기 →</button></section></aside></div></>}
 </div><footer>Product Finder 1.0 <span>상품 리서치의 판단을 돕는 워크스페이스</span></footer></div></main></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
