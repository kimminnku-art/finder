import {useEffect,useMemo,useRef,useState} from 'react';
import {batchSupplierSizes,applyBatchSupplierCosts,cheaperSupplierCandidates} from '../core/batch-supplier-cost';
import {supplierComparisonProduct} from '../core/supplier-cost';
import {supplierSearchTerms} from '../core/supplier-query';
import type {BatchEntry} from '../core/batch-listing';
import {isSupplierOffer,readSupplierOffers,type SupplierOffer} from '../supplier-offer-inbox';
import {GoogleSupplierResults} from './GoogleSupplierResults';
import './batch-supplier-search.css';

const won=(n:number|null)=>n===null?'미확인':n.toLocaleString('ko-KR')+'원';
type VerifiedSearch={key:string;offers:SupplierOffer[];partial:boolean;error:string};
const cachedSearches=new Map<string,{at:number;result:VerifiedSearch}>();

function useVerifiedSearch(key:string){
 const [result,setResult]=useState<VerifiedSearch|null>(null);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!key)return;
  const hit=cachedSearches.get(key);
  if(hit&&Date.now()-hit.at<600000){setResult(hit.result);return;}
  const controller=new AbortController();
  setResult(null);
  void (async()=>{
   try{
    const res=await fetch('/api/supplier-search',{method:'POST',headers:{'Content-Type':'application/json'},body:key,signal:controller.signal});
    const data=await res.json();
    if(!res.ok||!data.ok||!Array.isArray(data.offers))throw Error('판매처 검색을 완료하지 못했습니다.');
    if(controller.signal.aborted)return;
    const next={key,offers:data.offers.filter(isSupplierOffer),partial:data.partial===true,error:''};
    if(!next.partial){
     if(cachedSearches.size>=100)cachedSearches.delete(cachedSearches.keys().next().value!);
     cachedSearches.set(key,{at:Date.now(),result:next});
    }
    setResult(next);
   }catch{
    if(!controller.signal.aborted)setResult({key,offers:[],partial:false,error:'판매처 검색을 완료하지 못했습니다.'});
   }
  })();
  return ()=>controller.abort();
 },[key,attempt]);
 return {result:result?.key===key?result:null,retry:()=>{cachedSearches.delete(key);setResult(null);setAttempt(n=>n+1);}};
}

export function BatchSupplierSearch({entry,inbox,onSave}:{entry:BatchEntry;inbox:SupplierOffer[];onSave:(entry:BatchEntry)=>boolean}){
 const w=entry.workspace,p=supplierComparisonProduct(w.product,w.candidate,w.kurl.trim()||w.product.url);
 const {identity,query}=supplierSearchTerms(p);
 const sku=p.sku?.trim()||p.model.trim(),color=p.color.trim(),colorCode=p.colorCode?.trim()||'';
 const baseline=useMemo(()=>batchSupplierSizes(entry,inbox),[entry,inbox]);
 const sizes=baseline.filter(row=>row.currentTotal!==null&&row.currentTotal>0).map(({size,currentTotal})=>({size,currentTotal}));
 const key=query&&sku&&(color||colorCode)&&sizes.length
  ?JSON.stringify({query,identity,sku,color,colorCode,category:p.category,brand:p.brand.slice(0,200),
   names:[p.koreanName,p.englishName,p.name,p.originalName].filter((name):name is string=>!!name?.trim()).map(name=>name.slice(0,300)),
   sizes,extra:w.extra}):'';
 const {result,retry}=useVerifiedSearch(key);
 const [googleLinks,setGoogleLinks]=useState<{key:string;urls:string[]}|null>(null);
 const googleKey=key&&googleLinks?.key===key&&googleLinks.urls.length
  ?JSON.stringify({...JSON.parse(key),urls:googleLinks.urls}):'';
 const google=useVerifiedSearch(googleKey);
 const webOffers=useMemo(()=>[...(result?.offers??[]),...(google.result?.offers??[])],[result,google.result]);
 const rows=useMemo(()=>webOffers.length?batchSupplierSizes(entry,[...inbox,...webOffers]):baseline,[entry,inbox,webOffers,baseline]);
 const [manualSearch,setManualSearch]=useState(false);
 const [overrides,setOverrides]=useState<Record<string,string>>({});
 const [checked,setChecked]=useState<Map<string,string>>(new Map()),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const master=useRef<HTMLInputElement>(null);
 const displayed=rows.flatMap(row=>{
  const lower=cheaperSupplierCandidates(row);
  const candidate=lower.find(c=>c.id===overrides[row.size])??lower[0];
  if(!candidate)return [];
  const signature=JSON.stringify([candidate.id,candidate.total,row.currentShop,row.currentTotal]);
  return [{row,lower,candidate,signature,checked:checked.get(row.size)===signature}];
 });
 const selected=displayed.filter(item=>item.checked);
 useEffect(()=>{if(master.current)master.current.indeterminate=selected.length>0&&selected.length<displayed.length;},[selected.length,displayed.length]);
 function clear(){setError('');setNotice('');}
 function apply(){
  try{
   const choices=new Map(selected.map(x=>[x.row.size,x.candidate.id]));
   if(!choices.size)return;
   const offers=[...readSupplierOffers(),...webOffers];
   if(!onSave(applyBatchSupplierCosts(entry,offers,choices)))throw Error('목록을 저장하지 못했습니다. 최신 원가를 확인하고 다시 적용하세요.');
   setChecked(new Map());setNotice([...choices.keys()].join(', ')+' · '+choices.size+'개 사이즈의 구매 원가를 저장했습니다.');setError('');
  }catch(e){setNotice('');setError(e instanceof Error?e.message:'구매 원가를 저장하지 못했습니다.');}
 }
 const loading=(!!key&&!result)||(!!googleKey&&!google.result);
 const failed=result?.error||google.result?.error;
 const partial=result?.partial||google.result?.partial;
 const status=failed||(loading?'판매처의 상품·재고·가격을 확인하고 있습니다…':
  !sizes.length?'비교할 사이즈의 현재 구매 원가를 먼저 입력하세요.':
  partial?'일부 판매처의 가격을 확인하지 못했습니다.':
  !displayed.length?'현재 원가보다 저렴한 동일 상품이 확인되지 않았습니다.':'');
 return <section className="batch-supplier-search" aria-label={(entry.draft.title||p.name)+' 구매처 가격 비교'}>
  <header><h3>최저가 찾기</h3><span>{identity} · {p.color||'색상 미입력'}</span></header>
  {displayed.length>0&&<>
   <label className="bs-all"><input type="checkbox" ref={master} checked={selected.length===displayed.length} onChange={e=>{clear();setChecked(e.target.checked?new Map(displayed.map(x=>[x.row.size,x.signature])):new Map());}}/>저렴한 사이즈 전체 선택 ({displayed.length}개)</label>
   <div className="bs-grid bs-labels" aria-hidden="true"><span>적용 · 사이즈</span><span>현재 구매 원가</span><span>구매처 · 국내 총원가</span><span>절감액</span></div>
   {displayed.map(({row,lower,candidate,signature,checked:isChecked})=><div className={'bs-grid bs-row'+(isChecked?' selected':'')} key={row.size}>
    <label><input type="checkbox" checked={isChecked} onChange={e=>{clear();const next=new Map(checked);if(e.target.checked)next.set(row.size,signature);else next.delete(row.size);setChecked(next);}}/>{row.size}</label>
    <div><b>{won(row.currentTotal)}</b><small>{row.currentShop}</small></div>
    <div><select aria-label={row.size+' 비교할 구매처'} value={candidate.id} onChange={e=>{clear();setOverrides({...overrides,[row.size]:e.target.value});setChecked(prev=>{const next=new Map(prev);next.delete(row.size);return next;});}}>
      {lower.map(c=><option key={c.id} value={c.id}>{c.shopName} · {won(c.total)}</option>)}</select>
     <small>상품 {won(candidate.price)} · 배송 {won(candidate.shipping)} · 수수료 {won(candidate.fee)}{w.extra>0?' · 추가 '+won(w.extra):''}{candidate.url&&<> · <a href={candidate.url} target="_blank" rel="noopener noreferrer">판매처 확인</a></>}</small></div>
    <div><b>{won(row.currentTotal!-candidate.total!)} 절감</b></div>
   </div>)}
   <div className="bs-footer"><span>{displayed.length}개 중 {selected.length}개 선택</span><button type="button" className="primary" disabled={!selected.length} onClick={apply}>선택한 {selected.length}개 사이즈에 원가 적용</button></div>
  </>}
  {status&&<p role="status">{status} {(failed||partial)&&<button type="button" onClick={()=>{if(result?.error||result?.partial)retry();if(google.result?.error||google.result?.partial)google.retry();}}>다시 검색</button>}</p>}
  {query&&<details onToggle={e=>setManualSearch(e.currentTarget.open)}><summary>직접 검색</summary>
   {manualSearch&&<><p>검색어 · {query}</p><a href={'https://search.shopping.naver.com/search/all?query='+encodeURIComponent(query)} target="_blank" rel="noopener noreferrer">네이버 쇼핑에서 찾기</a><GoogleSupplierResults query={query} onUrls={urls=>{
    if(key)setGoogleLinks({key,urls:[...new Set(urls)].slice(0,8)});
   }}/></>}
  </details>}
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}
