import {load} from 'cheerio/slim';
import {emptyProduct,type Product} from '../../src/core/types';
import {rankSearchCandidates,searchPlan,searchRelevance} from '../../src/core/search';
import {FetchError} from '../safe-fetch';
export interface NaverEnv{NAVER_CLIENT_ID?:string;NAVER_CLIENT_SECRET?:string}
export function naverCandidates(items:unknown,checkedAt=new Date().toISOString()):Product[]{
 if(!Array.isArray(items))return [];
 const seen=new Set<string>();
 const clean=(s:unknown)=>typeof s==='string'?load(s).text().replace(/\s+/g,' ').trim().slice(0,350):'';
 return items.slice(0,100).flatMap(item=>{try{
  const u=new URL(item.link);
  if(u.protocol!=='https:'||u.username||u.password||u.port||!['kream.co.kr','www.kream.co.kr'].includes(u.hostname)||!/^\/products\/\d+\/?$/.test(u.pathname))return [];
  const url='https://kream.co.kr'+u.pathname.replace(/\/$/,'');
  const name=clean(item.title);if(!name||seen.has(url))return [];seen.add(url);
  return [{...emptyProduct(),platform:'naver-search',url,name,fetchedAt:checkedAt,
   searchEvidence:{snippet:clean(item.description),matchedTerms:[]},
   provenance:{name:'네이버 검색 결과 · KREAM 상세 미확인',url:'네이버 웹문서 검색',sizes:'미확인'}}];
 }catch{return []}});
}

async function requestCandidates(query:string,id:string,secret:string,fetcher:typeof fetch,siteRestricted:boolean){
 const u=new URL('https://naverapihub.apigw.ntruss.com/search/v1/webkr');u.searchParams.set('query',query+(siteRestricted?' site:kream.co.kr':/(?:^|\s)크림$/.test(query)?'':' 크림'));u.searchParams.set('display','100');
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);
 try{
  const r=await fetcher(u,{redirect:'manual',headers:{'X-NCP-APIGW-API-KEY-ID':id,'X-NCP-APIGW-API-KEY':secret,'Accept':'application/json'},signal:controller.signal});
  if(!r.ok){await r.body?.cancel();
   if(r.status===401)throw new FetchError('NAVER_AUTH_FAILED','네이버 인증 실패 (HTTP 401). 같은 애플리케이션의 현재 Client ID·Secret과 검색 API 사용 설정을 확인하세요.');
   if(r.status===403)throw new FetchError('NAVER_PERMISSION','네이버 검색 API 권한이 없습니다 (HTTP 403). 애플리케이션의 검색 API 사용 설정을 확인하세요.');
   if(r.status===429)throw new FetchError('NAVER_QUOTA','네이버 요청 한도에 도달했습니다. 자동 재시도하지 않습니다.');
   throw new FetchError('NAVER_HTTP_'+r.status,`네이버 검색 서버 응답 오류 (${r.status})`);
  }
  const reader=r.body?.getReader();if(!reader)throw new FetchError('NAVER_RESPONSE','네이버 응답이 비어 있습니다.');
  let text='',size=0;const decoder=new TextDecoder();
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;
   if(size>1000000)throw new FetchError('NAVER_RESPONSE','네이버 검색 응답 크기 제한을 초과했습니다.');
   text+=decoder.decode(value,{stream:true});}text+=decoder.decode();
  }finally{await reader.cancel();}
  let data:any;try{data=JSON.parse(text)}catch{throw new FetchError('NAVER_RESPONSE','네이버 검색 응답을 해석하지 못했습니다.')}
  if(!Array.isArray(data?.items))throw new FetchError('NAVER_RESPONSE','네이버 검색 결과 형식이 예상과 다릅니다.');
  return naverCandidates(data.items);
 }catch(e){
  if(e instanceof FetchError)throw e;
  throw new FetchError(controller.signal.aborted?'NAVER_TIMEOUT':'NAVER_NETWORK',controller.signal.aborted?'네이버 검색 요청이 12초를 초과했습니다.':'네이버 검색 서버에 연결하지 못했습니다.');
 }finally{clearTimeout(timer);}
}

export async function naverSearch(query:string,env:NaverEnv,fetcher:typeof fetch=fetch,alternatives:string[]=[]){
 const id=env.NAVER_CLIENT_ID?.trim(),secret=env.NAVER_CLIENT_SECRET?.trim();
 if(!id||!secret)throw new FetchError('NAVER_NOT_CONFIGURED','네이버 검색 인증정보가 서버에 설정되지 않았습니다.');
 const found=new Map<string,Product>();
 const attempts:{query:string;count:number;error?:string}[]=[];
 const warnings=['네이버 검색 결과입니다. 상품 동일 여부·현재 가격·재고는 확인되지 않았습니다.'];
 let incomplete=false;
 for(const attemptQuery of searchPlan(query,alternatives)){
  try{
   const batch=await requestCandidates(attemptQuery,id,secret,fetcher,attempts.length===0);
   attempts.push({query:attemptQuery,count:batch.length});
   for(const product of batch){
    // A sparse alternate-query result can omit the model from its snippet.
    // Keep it explicitly unverified, below candidates with textual evidence.
    if(attempts.length>1&&batch.length<=3)product.searchEvidence={snippet:product.searchEvidence?.snippet||'',matchedTerms:[],query:attemptQuery};
    const previous=found.get(product.url);
    if(!previous||searchRelevance(product,query).score>searchRelevance(previous,query).score||(product.searchEvidence?.query&&!previous.searchEvidence?.query))found.set(product.url,product);
   }
   if([...found.values()].some(p=>searchRelevance(p,query).strong))break;
  }catch(error){
   if(!attempts.length)throw error;
   const failure=error as FetchError;incomplete=true;
   attempts.push({query:attemptQuery,count:0,error:failure.code});
   warnings.push(`추가 검색 중단: ${failure.message} 앞서 조회된 후보는 유지합니다.`);
   break;
  }
 }
 const candidates=rankSearchCandidates([...found.values()],query);
 if(found.size>candidates.length)warnings.push('검색어와 관련된 상품명·품번이 없는 결과는 제외했습니다. 검색 결과에 정보가 부족하면 실제 상품도 누락될 수 있습니다.');
 return {candidates,warnings,attempts,incomplete,provider:'naver',status:candidates.length?'candidates-found':incomplete?'search-incomplete':'no-indexed-candidates'};
}
