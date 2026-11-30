import {useEffect,useMemo,useRef,useState} from 'react';
import type {Dispatch,SetStateAction} from 'react';
import type {RegistrationTarget} from '../core/batch-actions';
import type {BatchEntry,batchEntryResult} from '../core/batch-listing';
import type {BuymaBrand} from '../core/buyma-catalog';
import {inspectBatchListings} from '../core/batch-preflight';
import {readBuymaErrorReport,type BuymaErrorReport} from '../core/buyma-error-report';
import './listing-error-check.css';

export type ListingCheckSession={
 mode:'before'|'report'|null;
 report:{name:string;data:BuymaErrorReport}|null;
};
export const emptyListingCheck:ListingCheckSession={mode:null,report:null};
type Edit=(entry:BatchEntry,target?:RegistrationTarget)=>void;
type Props={
 entries:BatchEntry[];allEntries:BatchEntry[];brands:BuymaBrand[]|null;brandError:string;
 results:ReturnType<typeof batchEntryResult>[];photoCounts:Record<string,number>;onEdit:Edit;
 session:ListingCheckSession;setSession:Dispatch<SetStateAction<ListingCheckSession>>;
};
const titleOf=(entry:BatchEntry)=>entry.draft.title||entry.workspace.product.name||'상품명 미입력';

function SavedListingCheck({entries,brands,brandError,photoCounts,results,onEdit}:Props){
 const rows=useMemo(()=>brands?inspectBatchListings(entries,brands,photoCounts,results):[],[entries,brands,photoCounts,results]);
 const [filter,setFilter]=useState('all');
 if(!entries.length)return <p>이 탭에 담긴 상품이 없습니다.</p>;
 if(!brands)return <p role="status">{brandError?'브랜드 코드표를 불러오지 못해 목록 검사를 완료할 수 없습니다. 아래에서 다시 불러오기를 눌러주세요.':'브랜드 코드표를 불러오는 중입니다…'}</p>;
 const hasError=rows.filter(row=>row.issues.some(issue=>issue.severity==='error')).length;
 const warningOnly=rows.filter(row=>row.issues.length&&row.issues.every(issue=>issue.severity==='warning')).length;
 const visible=rows.map((row,i)=>({...row,index:i+1,issues:row.issues.filter(issue=>filter==='all'||issue.severity===filter)})).filter(row=>row.issues.length);
 return <>
  <p role="status">이 탭의 저장 상품 {rows.length}개 중 오류 {hasError}개 · 주의만 있는 상품 {warningOnly}개{entries.some(entry=>photoCounts[entry.id]===undefined)&&' · 등록 사진 수 확인 중…'}</p>
  {hasError+warningOnly>0&&<label className="lc-filter">표시할 항목 <select value={filter} onChange={event=>setFilter(event.target.value)}><option value="all">오류와 주의</option><option value="error">오류만</option><option value="warning">주의만</option></select></label>}
  {!visible.length&&<p>{hasError+warningOnly?'선택한 조건에 해당하는 항목이 없습니다.':'저장된 출품 정보에서 검사 대상 오류나 주의 항목을 발견하지 못했습니다.'}</p>}
  {visible.map(({entry,index,issues})=><details className="lc-product" key={entry.id}><summary><b>목록 {index}번</b> {titleOf(entry)} <span>· {issues.length}건</span></summary>
   <ul>{issues.map(issue=><li key={issue.severity+issue.message}>
    <div className="lc-issue"><div><strong className={'lc-'+issue.severity}>{issue.severity==='error'?'오류':'주의'}</strong> {issue.message}
     {!!issue.sizes.length&&<p>해당 사이즈 · {issue.sizes.join(', ')}</p>}</div>
     <button type="button" onClick={()=>onEdit(entry,issue.target)}>바로 수정</button></div>
   </li>)}</ul>
  </details>)}
 </>;
}

function FileResults({report,allEntries,onEdit}:{report:NonNullable<ListingCheckSession['report']>;allEntries:BatchEntry[];onEdit:Edit}){
 const {data,name}=report;
 const failures=data.products.filter(product=>product.status==='failed');
 const successes=data.products.filter(product=>product.status==='success').length;
 const unknown=data.products.length-failures.length-successes;
 if(!data.hasResult)return <p role="status"><b>{name}</b>에는 BUYMA 처리 결과 열이 없습니다. BUYMA에서 내려받은 처리 결과 파일을 선택하세요.</p>;
 return <><p role="status"><b>{name}</b> · 실패 상품 {failures.length}개{successes>0&&' · 성공 표시 '+successes+'개'}{unknown>0&&' · 결과 미표시 '+unknown+'개'}</p>
  {failures.map((product,i)=>{
   const matches=product.managementId?allEntries.filter(entry=>entry.draft.settings.managementNumber.trim()===product.managementId):[];
   const repeatedInFile=!!product.managementId&&data.products.some(other=>other!==product&&other.managementId===product.managementId);
   const entry=matches.length===1&&!repeatedInFile?matches[0]:undefined;
   return <details key={i} className="lc-product" open={failures.length===1?true:undefined}>
    <summary><strong className="lc-error">실패</strong> {product.title||(entry&&titleOf(entry))||product.managementId||product.productId||'상품 식별 정보 없음'} <span>· 오류 {product.issues.length}종</span></summary>
    <p>{[product.managementId&&'관리번호 '+product.managementId,product.productId&&'BUYMA 상품 ID '+product.productId].filter(Boolean).join(' · ')}</p>
    {!entry&&<p>{matches.length>1||repeatedInFile?'같은 관리번호가 여러 상품에 쓰였습니다. 파일과 목록의 관리번호를 확인하세요.':'이 상품과 관리번호가 일치하는 항목이 일괄 출품·미계산 목록에 없습니다.'}</p>}
    <ul>{product.issues.map(issue=><li key={issue.message}><div className="lc-issue"><b>{issue.advice}</b>
     {entry&&<button type="button" onClick={()=>onEdit(entry,issue.target)}>바로 수정</button>}</div>
     <details className="lc-source"><summary>BUYMA 원문 · 해당 CSV {issue.locations.length}행</summary>
      <p lang="ja">{issue.message}</p><ul>{issue.locations.map((loc,index)=><li key={index}>{loc.file} · {loc.row}행{loc.color&&' · '+loc.color}{loc.size&&' · '+loc.size}</li>)}</ul>
     </details>
    </li>)}</ul>
   </details>;
  })}
 </>;
}

export function ListingErrorCheck(props:Props){
 const {session,setSession}=props;
 const [busy,setBusy]=useState(false),[failure,setFailure]=useState('');
 const request=useRef(0);
 useEffect(()=>()=>{request.current++;},[]);
 async function read(file:File){
  const id=++request.current;
  setBusy(true);setFailure('');setSession(current=>({...current,report:null}));
  try{
   const data=await readBuymaErrorReport(file);
   if(request.current===id)setSession(current=>({...current,report:{name:file.name,data}}));
  }catch(error){
   if(request.current===id)setFailure(error instanceof Error?error.message:'파일을 읽을 수 없습니다. BUYMA 결과 파일을 다시 선택하세요.');
  }finally{if(request.current===id)setBusy(false);}
 }
 function toggle(mode:'before'|'report'){
  setSession(current=>({...current,mode:current.mode===mode?null:mode}));
 }
 return <section className="listing-check" aria-label="출품 오류 검사">
  <div className="lc-heading"><h3>출품 오류 검사</h3><div>
   <button type="button" aria-expanded={session.mode==='before'} onClick={()=>toggle('before')}>목록 사전 검사</button>
   <button type="button" aria-expanded={session.mode==='report'} onClick={()=>toggle('report')}>BUYMA 결과 파일 검사</button>
  </div></div>
  {session.mode==='before'&&<div className="lc-panel"><SavedListingCheck {...props}/></div>}
  {session.mode==='report'&&<div className="lc-panel">
   <label className="lc-file">BUYMA에서 받은 처리 결과 ZIP 또는 CSV<input type="file" accept=".zip,.csv" onChange={event=>{
    const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void read(file);
   }}/></label><p>ZIP은 압축을 풀지 않고 선택하세요. 파일은 현재 브라우저에서 읽습니다.</p>
   {busy&&<p role="status">결과 파일을 읽고 있습니다…</p>}{failure&&<p className="lc-error" role="alert">{failure}</p>}
   {session.report&&<FileResults report={session.report} allEntries={props.allEntries} onEdit={props.onEdit}/>}
  </div>}
 </section>;
}
