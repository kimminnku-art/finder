import {useEffect,useRef,useState} from 'react';
import {browserStorage} from '../core/storage';
import {DEFAULT_WRITING_PROMPT,loadWritingPrompt,saveWritingPrompt} from '../core/ai-writing-preferences';
import {buymaTextLength} from '../core/buyma-description';
import {productBrands} from '../core/brands';
import {reviewedFacts,type DescriptionLength,type ListingFact} from '../core/listing';
import type {WritingSource} from '../core/listing-handoff';
import type {Product} from '../core/types';
import {AI_DESCRIPTION_LIMIT,parseAiListingOutput,type AiListingInput,type AiListingResult,type AiListingStatus} from '../core/ai-listing';

type Props={product:Product;model:string;original:string;sources:WritingSource[];facts:ListingFact[];length:DescriptionLength;titleLimit:number;onApply:(value:{title?:string;description?:string;basis:string})=>void;fetcher?:typeof fetch};
type Preview={data:AiListingResult;context:string;title:string;description:string};
type Reply={ok?:boolean;status?:AiListingStatus;data?:AiListingResult;error?:{message?:string}};
const endpoint='/api/ai-listing';
class GenerationError extends Error {}

export function aiWritingMaterial({product,model,original,sources,facts,length,titleLimit}:Omit<Props,'onApply'>):Omit<AiListingInput,'requestId'|'request'>{
 const selected=reviewedFacts(facts),included=new Set(selected.map(f=>f.key+'|'+f.source+'|'+f.sourceUrl));
 return {product:{name:product.name,brands:productBrands(product).map(b=>b.name),model,color:product.color,category:product.category,url:product.url},original,
  sources:sources.filter(s=>s.description.trim()).map(s=>({title:s.title,description:s.description,sourceUrl:s.sourceUrl})),
  facts:selected.map(f=>({label:f.label,value:f.value,evidence:f.evidence,sourceUrl:f.sourceUrl})),
  excludedFacts:facts.filter(f=>!f.selected||!included.has(f.key+'|'+f.source+'|'+f.sourceUrl)).map(f=>({label:f.label,value:f.value})),
  length,titleLimit:Math.min(60,Math.max(10,titleLimit||60))};
}
function validStatus(value:unknown):value is AiListingStatus {
 if(!value||typeof value!=='object')return false;const s=value as AiListingStatus;
 return typeof s.enabled==='boolean'&&typeof s.reason==='string'&&Number.isFinite(s.remainingRequests)&&Number.isFinite(s.budgetUsd)&&typeof s.expiresAt==='string';
}
function validResult(value:unknown,limit:number):value is AiListingResult {
 if(!value||typeof value!=='object')return false;const r=value as AiListingResult;
 try{parseAiListingOutput(r,limit);return typeof r.basis==='string'&&r.searchVolume==='unverified';}catch{return false;}
}
function expiryLabel(value:string){const date=new Date(value);return Number.isNaN(date.valueOf())?'설정 확인 필요':new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(date)+' (한국 시간)';}

export function AiListingWriting(props:Props){
 const fetcher=props.fetcher||fetch;
 const [request,setRequest]=useState(()=>loadWritingPrompt(browserStorage)),[savedRequest,setSavedRequest]=useState(()=>loadWritingPrompt(browserStorage)),[promptMessage,setPromptMessage]=useState('');
 const [status,setStatus]=useState<AiListingStatus|null>(null),[statusBusy,setStatusBusy]=useState(true),[statusError,setStatusError]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[preview,setPreview]=useState<Preview|null>(null);
 const active=useRef(false),inFlight=useRef<AbortController|null>(null),statusFlight=useRef<AbortController|null>(null),generation=useRef(0);
 const material=aiWritingMaterial(props),context=JSON.stringify([material,request]),latestContext=useRef(context);latestContext.current=context;
 const stale=!!preview&&preview.context!==context,limit=material.titleLimit||60;
 const titleValid=!!preview?.title.trim()&&[...preview.title.trim()].length<=limit;
 const bodyValid=!!preview?.description.trim()&&buymaTextLength(preview.description.trim())<=AI_DESCRIPTION_LIMIT;
 async function refreshStatus(){
  statusFlight.current?.abort();const controller=new AbortController();statusFlight.current=controller;
  setStatusBusy(true);setStatusError('');const timer=setTimeout(()=>controller.abort(),15000);
  try{const response=await fetcher(endpoint,{credentials:'same-origin',cache:'no-store',signal:controller.signal});const reply=await response.json() as Reply;
   if(!active.current||statusFlight.current!==controller)return;
   if(!response.ok||!reply.ok||!validStatus(reply.status))throw new Error('status');setStatus(reply.status);
  }catch{if(active.current&&statusFlight.current===controller){setStatus(null);setStatusError('GPT 연결 상태를 확인하지 못했습니다. 잠시 후 상태를 다시 확인하세요.');}}
  finally{clearTimeout(timer);if(active.current&&statusFlight.current===controller){statusFlight.current=null;setStatusBusy(false);}}
 }
 useEffect(()=>{active.current=true;void refreshStatus();return()=>{active.current=false;generation.current++;inFlight.current?.abort();statusFlight.current?.abort();}},[]);
 useEffect(()=>{if(inFlight.current){generation.current++;inFlight.current.abort();inFlight.current=null;setBusy(false);setError('작성 자료가 바뀌어 결과 적용을 중단했습니다. 이미 전송된 요청은 사용량에 포함될 수 있습니다.');void refreshStatus();}},[context]);
 async function generate(){
  if(inFlight.current||!status?.enabled||statusBusy)return;
  const id=++generation.current,atStart=context,controller=new AbortController();inFlight.current=controller;setBusy(true);setError('');setMessage('상품 자료를 바탕으로 일본어 상품명과 설명을 작성하고 있습니다.');
  const timer=setTimeout(()=>controller.abort(),75000);
  try{const input:AiListingInput={...material,requestId:crypto.randomUUID(),request};
   const response=await fetcher(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal:controller.signal});const reply=await response.json() as Reply;
   if(!active.current||id!==generation.current||atStart!==latestContext.current)return;
   if(validStatus(reply.status))setStatus(reply.status);
   if(!response.ok||!reply.ok)throw new GenerationError(reply.error?.message||'GPT 생성에 실패했습니다. 연결 상태와 사용 한도를 확인하세요.');
   if(!validResult(reply.data,limit))throw new GenerationError('생성된 결과가 상품명·설명 형식 또는 글자 수 기준에 맞지 않습니다. 기존 등록문은 유지했습니다.');
   setPreview({data:reply.data,context:atStart,title:reply.data.titles[0].trim(),description:reply.data.description.trim()});setMessage('결과를 확인하고 필요한 부분을 수정한 뒤 적용하세요. 기존 등록문은 아직 변경하지 않았습니다.');
  }catch(e){if(active.current&&id===generation.current){setMessage('');setError(controller.signal.aborted?'응답 대기를 종료했습니다. 이미 전송된 요청은 사용량에 포함될 수 있습니다. 상태 확인 후 필요할 때 다시 생성하세요.':e instanceof GenerationError?e.message:'GPT 응답을 받지 못했습니다. 연결 상태를 확인한 뒤 필요할 때 다시 생성하세요.');}}
  finally{clearTimeout(timer);if(active.current&&id===generation.current){inFlight.current=null;setBusy(false);void refreshStatus();}}
 }
 function stop(){generation.current++;inFlight.current?.abort();inFlight.current=null;setBusy(false);setMessage('');setError('응답 대기를 중단했습니다. 서버에서 이미 시작한 생성은 계속될 수 있으며 사용량에 포함될 수 있습니다.');void refreshStatus();}
 function apply(part:'title'|'description'|'both'){
  if(!preview||stale||busy||(part!=='description'&&!titleValid)||(part!=='title'&&!bodyValid))return;
  props.onApply({...(part!=='description'?{title:preview.title.trim()}:{}),...(part!=='title'?{description:preview.description.trim()}:{}),basis:preview.data.basis});
  setMessage(part==='both'?'상품명과 설명을 등록문에 적용했습니다.':part==='title'?'선택한 상품명을 등록문에 적용했습니다.':'설명을 등록문에 적용했습니다.');
 }
 return <section className="gpt-writing" aria-label="사이트에서 GPT로 상품명·설명 작성" aria-busy={busy}>
  <h3>GPT로 상품명·설명 생성</h3>
  <p className="muted">상품 본문과 선택한 공식 설명을 참고해 상품명 후보 3개와 일본어 설명을 만듭니다. 공식 설명이 없으면 상품 본문을 사용합니다. 결과는 검토 후 적용하세요.</p>
  <p className="muted">상품명은 최대 {limit}자 · 설명은 BUYMA 기준 2,000자 이내 · 검색량 미확인. 실제 Google 검색량이나 순위를 조회하는 기능은 아닙니다.</p>
  {statusBusy?<p role="status">GPT 연결 상태 확인 중…</p>:statusError?<p className="error-text" role="alert">{statusError}</p>:status&&<div className="description-basis" role="status"><p>{status.enabled?'자동 생성 사용 가능':status.reason}</p><small>초기 사용 한도 US${status.budgetUsd.toFixed(2)} · 남은 생성 {Math.max(0,status.remainingRequests)}회 · 중단 시각 {expiryLabel(status.expiresAt)}</small></div>}
  <label className="field"><span>GPT 작성 프롬프트 · 직접 수정</span><textarea rows={10} maxLength={2000} value={request} onChange={e=>{setRequest(e.target.value);setPromptMessage('');}}/></label>
  <p className="muted">현재 입력한 지시가 다음 생성에 반영됩니다. 공통 프롬프트로 저장하면 이 브라우저에서 다른 상품을 열어도 사용할 수 있습니다. 상품별 사실은 아래 자동 전달 자료로 구분하세요.</p>
  <div className="inline"><button onClick={()=>{if(saveWritingPrompt(browserStorage,request)){setSavedRequest(request);setPromptMessage('공통 프롬프트를 저장했습니다. 다음 상품에도 불러옵니다.');}else setPromptMessage('프롬프트를 저장하지 못했습니다. 내용을 복사해 보관하세요.');}}>공통 프롬프트 저장</button><button onClick={()=>{setRequest(DEFAULT_WRITING_PROMPT);setPromptMessage('기본 프롬프트를 불러왔습니다. 계속 사용하려면 공통 프롬프트로 저장하세요.');}}>기본 프롬프트 불러오기</button><small>{request.length} / 2,000자 · {request===savedRequest?'저장된 설정과 같음':'저장하지 않은 변경'}</small></div>
  {promptMessage&&<p className="note" role="status">{promptMessage}</p>}
  <details><summary>자동 전달 자료와 고정 작성 기준 보기</summary><p className="muted">브랜드·모델·색상, 원본 본문, 선택한 공식 설명과 검토한 사양을 함께 전달합니다. 사실을 만들지 않기, 모든 콜라보 브랜드 유지, 설정한 제목 길이와 BUYMA 설명 한도 준수는 공통 기준입니다.</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(material,null,2)}</pre></details>
  <div className="inline"><button className="primary" disabled={busy||statusBusy||!status?.enabled||!props.product.name.trim()} onClick={generate}>{busy?'GPT가 작성 중…':'GPT로 상품명·설명 생성'}</button>{busy?<button onClick={stop}>응답 대기 중단</button>:<button disabled={statusBusy} onClick={()=>void refreshStatus()}>연결·사용 한도 확인</button>}</div>
  <small className="muted">생성 요청은 OpenAI API 크레딧을 사용합니다. 오류가 나도 자동으로 재시도하지 않습니다.</small>
  {error&&<p className="error-text" role="alert">{error}</p>}{message&&<p className="note" role="status">{message}</p>}
  {preview&&<div>
   <h3>생성 결과 검토</h3><p className="muted">작성 자료: {preview.data.basis}</p>
   {stale&&<p className="error-text" role="alert">작성 자료·분량·요청이 바뀌었습니다. 아래는 이전 결과이며 현재 등록문에는 적용할 수 없습니다. 새로 생성하세요.</p>}
   <div className="title-candidates" role="group" aria-label="GPT 상품명 후보">{preview.data.titles.map((title,i)=><button key={i} className="title-option" aria-pressed={preview.title===title} disabled={busy||stale} onClick={()=>setPreview(p=>p?{...p,title}:p)}><strong>{title}</strong><span>후보 {i+1} · {[...title].length}자 · 검색량 미확인</span></button>)}</div>
   <label className="field"><span>GPT 상품명 · 적용 전 수정</span><input lang="ja" disabled={busy} value={preview.title} onChange={e=>setPreview(p=>p?{...p,title:e.target.value}:p)}/></label>
   <div className="search-bottom"><small className={titleValid?'':'error-text'}>{[...preview.title.trim()].length} / {limit}자</small><button disabled={busy||stale||!titleValid} onClick={()=>apply('title')}>상품명만 적용</button></div>
   <label className="field"><span>GPT 일본어 상품 설명 · 적용 전 수정</span><textarea rows={12} lang="ja" disabled={busy} value={preview.description} onChange={e=>setPreview(p=>p?{...p,description:e.target.value}:p)}/></label>
   <div className="search-bottom"><small className={bodyValid?'':'error-text'}>{buymaTextLength(preview.description.trim()).toLocaleString()} / {AI_DESCRIPTION_LIMIT.toLocaleString()}자 (BUYMA 반각 기준)</small><div className="inline"><button disabled={busy||stale||!bodyValid} onClick={()=>apply('description')}>설명만 적용</button><button className="primary" disabled={busy||stale||!titleValid||!bodyValid} onClick={()=>apply('both')}>상품명·설명 함께 적용</button></div></div>
  </div>}
 </section>;
}
