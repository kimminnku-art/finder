import {useEffect,useRef,useState} from 'react';

const engineStorageKey='pf.supplierGoogleEngineId';
const enginePattern=/^[A-Za-z0-9_-]{4,64}(?::[A-Za-z0-9_-]{2,40})?$/;

function validEngineId(value:unknown):string {
 return typeof value==='string'&&enginePattern.test(value.trim())?value.trim():'';
}

const defaultEngine=validEngineId(typeof document==='undefined'?'':document.querySelector<HTMLMetaElement>('meta[name="supplier-google-engine"]')?.content)
 ||validEngineId(import.meta.env.VITE_GOOGLE_SEARCH_ENGINE_ID);

function savedEngine(){
 try{return validEngineId(localStorage.getItem(engineStorageKey))||defaultEngine;}
 catch{return defaultEngine;}
}

export function GoogleSupplierResults({query,onUrls}:{query:string;onUrls?:(urls:string[])=>void}){
 const [engine,setEngine]=useState(savedEngine);
 const [input,setInput]=useState(engine),[message,setMessage]=useState('');
 const frame=useRef<HTMLIFrameElement>(null);
 useEffect(()=>{
  if(!engine||!query||!onUrls)return;
  function receive(event:MessageEvent){
   const data=event.data;
   if(!frame.current||event.source!==frame.current.contentWindow||event.origin!=='null'||
    data?.type!=='pf-supplier-google-links'||data.query!==query||data.engine!==engine||!Array.isArray(data.urls))return;
   const urls=data.urls.slice(0,8).filter((url:unknown):url is string=>typeof url==='string'&&url.startsWith('https://')&&url.length<=2048);
   if(urls.length)onUrls?.(urls);
  }
  window.addEventListener('message',receive);
  return ()=>window.removeEventListener('message',receive);
 },[engine,query,onUrls]);
 if(!query)return null;
 const parameters=new URLSearchParams({q:query,hl:'ko',gl:'kr'});
 const frameParams=new URLSearchParams({q:query,cx:engine});
 function saveEngine(){
  const value=input.trim();
  if(value&&!validEngineId(value)){
   setMessage('구글 설정에 표시된 검색엔진 ID를 확인하세요.');
   return;
  }
  try{
   if(value)localStorage.setItem(engineStorageKey,value);
   else localStorage.removeItem(engineStorageKey);
  }catch{
   setMessage('브라우저에 설정을 저장할 수 없습니다.');
   return;
  }
  const next=value||defaultEngine;
  setEngine(next);setInput(next);
  setMessage(next?'이 브라우저에 검색엔진 설정을 저장했습니다.':'검색엔진 연결을 해제했습니다.');
 }
 return <section className="supplier-web bs-google" aria-label="구글 검색 결과">
  <div className="bs-heading"><h4>구글 검색 결과</h4>
   <a href={'https://www.google.com/search?'+parameters} target="_blank" rel="noopener noreferrer">구글에서 전체 결과 보기</a>
  </div>
  {engine?<iframe ref={frame} key={engine+' '+query} title="구글 판매처 검색 결과" src={'/supplier-google.html#'+frameParams}
   sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer"/>:
   <p>전체 결과는 바로 열 수 있습니다. 이곳에서 판매처 결과를 보려면 구글 검색엔진을 연결하세요.</p>}
  <details><summary>{engine?'구글 검색엔진 설정':'구글 검색엔진 연결'}</summary>
   <p><a href="https://programmablesearchengine.google.com/controlpanel/all" target="_blank" rel="noopener noreferrer">구글 검색엔진 관리</a>에서 구매처 사이트를 등록하고 검색엔진 ID를 복사하세요.</p>
   <label>검색엔진 ID <input value={input} autoComplete="off" spellCheck={false} maxLength={110} onChange={event=>{setInput(event.target.value);setMessage('');}}/></label>
   <button type="button" onClick={saveEngine}>설정 저장</button>
   {message&&<p role="status">{message}</p>}
  </details>
 </section>;
}
