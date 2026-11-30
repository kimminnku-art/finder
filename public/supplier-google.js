(() => {
 const params=new URLSearchParams(location.hash.slice(1));
 const engine=params.get('cx')||'',query=params.get('q')||'';
 const status=document.getElementById('status');
 if(!/^[A-Za-z0-9_-]{4,64}(?::[A-Za-z0-9_-]{2,40})?$/.test(engine)||!query.trim()||query.length>160){
  status.textContent='검색엔진 ID와 상품 검색어를 확인하세요.';
  return;
 }
 const reportFailure=()=>{
  status.textContent='구글 결과를 불러오지 못했습니다. 위의 ‘구글에서 전체 결과 보기’를 이용하세요.';
 };
 const timeout=setTimeout(reportFailure,15000);
 window.__gcse={
  parsetags:'explicit',
  initializationCallback(){
   const api=window.google.search.cse.element;
   api.render({div:'results',tag:'searchresults-only',gname:'supplier',
    attributes:{autoSearchOnLoad:false,linkTarget:'_blank',gl:'kr',webSearchResultSetSize:4,
     noResultsString:'이 검색엔진에 등록된 사이트에서 일치하는 결과를 찾지 못했습니다.'}});
   api.getElement('supplier').execute(query);
  },
  searchCallbacks:{web:{
   ready(name,search,promos,results){
    if(name!=='supplier'||search!==query||!Array.isArray(results)||window.parent===window)return;
    const urls=results.map(result=>result.url).filter(url=>typeof url==='string'&&url.startsWith('https://')).slice(0,8);
    window.parent.postMessage({type:'pf-supplier-google-links',query,engine,urls},location.origin);
   },
   rendered(){clearTimeout(timeout);status.hidden=true;}
  }}
 };
 const script=document.createElement('script');
 script.src='https://cse.google.com/cse.js?'+new URLSearchParams({cx:engine,hl:'ko'});
 script.async=true;
 script.onerror=()=>{clearTimeout(timeout);reportFailure();};
 document.head.appendChild(script);
})();
