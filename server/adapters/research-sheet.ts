import {FetchError} from '../safe-fetch';

export type ResearchSheetInput={url:string;startRow:number;count:number};
export type ResearchSheetRow={row:number;name:string;brand:string;buymaUrl:string;kreamUrl:string;error:string};
export type ResearchSheetResult={sourceUrl:string;gid:string;startRow:number;rows:ResearchSheetRow[];warnings:string[]};
const MAX_BYTES=1024*1024,TIMEOUT_MS=15000;
const LABELS=['A','B','C','D','E'];
// Fixed labels identify the CSV metadata row. No filtering/sorting may shift sheet rows.
const QUERY="select A,B,C,D,E label A 'A', B 'B', C 'C', D 'D', E 'E'";
const permission=()=>new FetchError('SHEET_PERMISSION','Google 시트를 익명으로 읽을 수 없습니다. 링크 열람 공유 상태를 확인하거나 시트 셀을 복사해 붙여넣어 주세요.');

function sheetSource(input:ResearchSheetInput){
 if(!input||typeof input.url!=='string'||input.url.length>2048)throw new FetchError('SHEET_URL','Google 시트 편집 주소와 탭 번호(gid)를 입력하세요.');
 let url:URL;try{url=new URL(input.url.trim());}catch{throw new FetchError('SHEET_URL','Google 시트 주소가 올바르지 않습니다.');}
 const id=url.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]{20,120})\/edit$/)?.[1];
 if(url.protocol!=='https:'||url.hostname!=='docs.google.com'||url.port||url.username||url.password||!id)throw new FetchError('SHEET_URL','docs.google.com의 HTTPS 시트 편집 주소만 지원합니다.');
 if([...url.searchParams.keys()].some(key=>key!=='gid')||url.searchParams.getAll('gid').length>1)throw new FetchError('SHEET_URL','시트 주소에는 탭 번호(gid)만 지정해 주세요.');
 const queryGid=url.searchParams.get('gid'),hash=url.hash.slice(1);
 if(hash&&!/^gid=\d{1,10}$/.test(hash))throw new FetchError('SHEET_URL','시트 주소의 탭 번호(gid)를 확인하세요.');
 const hashGid=hash?hash.slice(4):null,gid=queryGid??hashGid;
 if(!gid||!/^\d{1,10}$/.test(gid)||(queryGid!==null&&hashGid!==null&&queryGid!==hashGid))throw new FetchError('SHEET_URL','시트 주소의 탭 번호(gid)가 없거나 서로 다릅니다.');
 if(!Number.isInteger(input.startRow)||input.startRow<1||input.startRow>10000||!Number.isInteger(input.count)||input.count<1||input.count>50)throw new FetchError('SHEET_RANGE','시작 행은 1~10000, 행 수는 1~50 사이의 정수로 입력하세요.');
 const sourceUrl=`https://docs.google.com/spreadsheets/d/${id}/edit?gid=${gid}#gid=${gid}`;
 const requestUrl=new URL(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq`);
 requestUrl.search=new URLSearchParams({gid,range:`A${input.startRow}:E${input.startRow+input.count-1}`,headers:'0',tqx:'out:csv',tq:QUERY}).toString();
 return {sourceUrl,gid,requestUrl};
}

function csvRows(text:string):string[][]{
 const rows:string[][]=[];let row:string[]=[],cell='',quoted=false,closed=false,started=false;
 const invalid=()=>new FetchError('SHEET_CSV','시트 CSV 형식이 올바르지 않습니다. 행을 잘못 연결하지 않도록 가져오기를 중단했습니다.');
 const field=()=>{row.push(cell);cell='';started=false;closed=false;if(row.length>5)throw invalid();};
 const line=()=>{field();if(row.length!==5)throw invalid();rows.push(row);row=[];if(rows.length>51)throw invalid();};
 text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){
  const char=text[i];
  if(quoted){if(char==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=char;}
  else if(char===',')field();
  else if(char==='\n'||char==='\r'){if(char==='\r'&&text[i+1]==='\n')i++;line();}
  else if(char==='"'){if(started||closed)throw invalid();quoted=true;started=true;}
  else{if(closed)throw invalid();cell+=char;started=true;}
  if(cell.length>8192)throw new FetchError('SHEET_CELL_LIMIT','시트 셀 내용이 너무 깁니다. 상품명·브랜드·상품 URL만 포함해 주세요.');
 }
 if(quoted)throw invalid();
 if(started||closed||row.length||cell)line();
 return rows;
}

function productLink(value:string,market:'BUYMA'|'KREAM'){
 let raw=value.trim();
 if(!raw)throw Error(`${market} URL이 비어 있습니다.`);
 if(raw.startsWith('=')){
  // Only literal HYPERLINK URLs are read; formulas/references are never evaluated.
  const formula=raw.match(/^=\s*HYPERLINK\s*\(\s*"((?:[^"]|"")*)"\s*(?:[,;]\s*"(?:[^"]|"")*"\s*)?\)$/i);
  if(!formula)throw Error(`${market} 하이퍼링크의 실제 URL을 읽지 못했습니다. URL 문자열을 붙여넣어 주세요.`);
  raw=formula[1].replace(/""/g,'"');
 }
 if(!/^https:\/\//i.test(raw)||/[\u0000-\u0020\u007f]/.test(raw))throw Error(`${market} 하이퍼링크의 실제 URL을 읽지 못했습니다. 표시문구 대신 URL 문자열을 붙여넣어 주세요.`);
 let url:URL;try{url=new URL(raw);}catch{throw Error(`${market} 상품 URL 형식을 확인하세요.`);}
 const host=market==='BUYMA'?'buyma.com':'kream.co.kr';
 const id=url.pathname.match(market==='BUYMA'?/^\/item\/(\d{5,12})\/?$/:/^\/products\/(\d{1,12})\/?$/)?.[1];
 if(raw.length>2048||url.protocol!=='https:'||url.port||url.username||url.password||![host,'www.'+host].includes(url.hostname)||!id)throw Error(`${market}의 정확한 상품 상세 URL만 지원합니다.`);
 return market==='BUYMA'?`https://www.buyma.com/item/${id}/`:`https://kream.co.kr/products/${id}`;
}

function resultRows(cells:string[][],input:ResearchSheetInput){
 const header=cells.shift();
 if(!header||!LABELS.every((label,i)=>header[i]===label))throw new FetchError('SHEET_CSV','시트 CSV 열 A:E를 확인하지 못했습니다. 첫 상품을 제목 행으로 처리하지 않고 중단했습니다.');
 if(cells.length!==input.count)throw new FetchError('SHEET_RANGE_RESPONSE','요청한 행 수와 시트 응답이 다릅니다. 마지막 데이터 행과 가져올 행 수를 확인하세요.');
 const warnings:string[]=[],completed:number[]=[];
 const rows=cells.map((values,index):ResearchSheetRow=>{
  const row=input.startRow+index,errors:string[]=[],name=values[1].trim(),brand=values[2].trim();
  if(/^o$/i.test(values[0].trim()))completed.push(row);
  if(!name)errors.push('상품명이 비어 있습니다.');
  if(name.length>600)errors.push('상품명은 600자 이하여야 합니다.');
  if(brand.length>200)errors.push('브랜드는 200자 이하여야 합니다.');
  let buymaUrl='',kreamUrl='';
  try{buymaUrl=productLink(values[3],'BUYMA');}catch(e){errors.push((e as Error).message);}
  try{kreamUrl=productLink(values[4],'KREAM');}catch(e){errors.push((e as Error).message);}
  return {row,name:name.slice(0,600),brand:brand.slice(0,200),buymaUrl,kreamUrl,error:errors.join(' · ')};
 });
 const byBuyma=new Map<string,ResearchSheetRow[]>();
 for(const row of rows)if(row.buymaUrl)byBuyma.set(row.buymaUrl,[...(byBuyma.get(row.buymaUrl)||[]),row]);
 for(const group of byBuyma.values())if(group.length>1){
  const conflicting=new Set(group.map(row=>row.kreamUrl).filter(Boolean)).size>1;
  const message=conflicting?'같은 BUYMA 상품에 서로 다른 KREAM URL이 연결되어 있습니다.':'같은 BUYMA URL이 중복되어 있습니다.';
  for(const row of group)row.error=[row.error,message].filter(Boolean).join(' · ');
  warnings.push(`${group.map(row=>row.row).join(', ')}행: ${message}`);
 }
 if(completed.length)warnings.push(`${completed.join(', ')}행은 원본 A열에 등록 완료(O) 표시가 있습니다. 참조만 했으며 원본 시트는 변경하지 않았습니다.`);
 if(rows.some(row=>/하이퍼링크/.test(row.error)))warnings.push('공개 CSV에 표시문구만 있는 하이퍼링크는 실제 주소를 확인할 수 없습니다. 해당 행의 URL을 직접 붙여넣어 주세요.');
 return {rows,warnings};
}

/** Anonymous, bounded Google Visualization CSV read; no cookies, keys or writes. */
export async function readResearchSheet(input:ResearchSheetInput,fetcher:typeof fetch=fetch):Promise<ResearchSheetResult>{
 const {sourceUrl,gid,requestUrl}=sheetSource(input),controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),TIMEOUT_MS);
 try{
  const response=await fetcher(requestUrl,{method:'GET',redirect:'manual',credentials:'omit',signal:controller.signal,headers:{Accept:'text/csv'}});
  if(controller.signal.aborted){await response.body?.cancel();throw new FetchError('SHEET_TIMEOUT','시트 읽기가 15초를 초과했습니다. 다시 시도해 주세요.');}
  if([401,403].includes(response.status)){await response.body?.cancel();throw permission();}
  if(response.status>=300&&response.status<400||response.redirected){
   await response.body?.cancel();
   let host='';try{host=new URL(response.headers.get('location')||'',requestUrl).hostname;}catch{}
   if(host==='accounts.google.com')throw permission();
   throw new FetchError('SHEET_REDIRECT','시트가 다른 주소로 이동하여 익명 읽기를 중단했습니다. 공유 주소와 열람 권한을 확인하세요.');
  }
  if(!response.ok){await response.body?.cancel();throw new FetchError(response.status===429?'SHEET_RATE_LIMIT':'SHEET_HTTP',response.status===429?'Google 시트 요청 한도에 도달했습니다. 잠시 후 다시 시도하세요.':`Google 시트를 읽지 못했습니다 (HTTP ${response.status}). 주소와 탭 번호를 확인하세요.`);}
  if(response.url&&new URL(response.url).href!==requestUrl.href){await response.body?.cancel();throw new FetchError('SHEET_REDIRECT','요청한 시트와 다른 응답 주소입니다.');}
  const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!['text/csv','application/csv','text/plain'].includes(type)){await response.body?.cancel();if(type==='text/html')throw permission();throw new FetchError('SHEET_CONTENT_TYPE','Google 시트가 CSV 데이터를 반환하지 않았습니다. 공유 설정과 탭 번호를 확인하세요.');}
  if(Number(response.headers.get('content-length'))>MAX_BYTES){await response.body?.cancel();throw new FetchError('SHEET_SIZE','시트 응답이 1MB 제한을 넘었습니다. 행 수를 줄여 주세요.');}
  const reader=response.body?.getReader();if(!reader)throw new FetchError('SHEET_EMPTY','시트 응답이 비어 있습니다.');
  const abort=()=>{void reader.cancel().catch(()=>{});};controller.signal.addEventListener('abort',abort,{once:true});
  const decoder=new TextDecoder('utf-8',{fatal:true});let text='',size=0;
  try{while(true){const next=await reader.read();if(controller.signal.aborted)throw new FetchError('SHEET_TIMEOUT','시트 읽기가 15초를 초과했습니다. 다시 시도해 주세요.');if(next.done)break;size+=next.value.length;if(size>MAX_BYTES)throw new FetchError('SHEET_SIZE','시트 응답이 1MB 제한을 넘었습니다. 행 수를 줄여 주세요.');text+=decoder.decode(next.value,{stream:true});}text+=decoder.decode();}
  finally{controller.signal.removeEventListener('abort',abort);await reader.cancel();}
  return {sourceUrl,gid,startRow:input.startRow,...resultRows(csvRows(text),input)};
 }catch(e){if(e instanceof FetchError)throw e;throw new FetchError(controller.signal.aborted?'SHEET_TIMEOUT':'SHEET_NETWORK',controller.signal.aborted?'시트 읽기가 15초를 초과했습니다. 다시 시도해 주세요.':'Google 시트 응답을 읽지 못했습니다. 연결 상태와 공유 권한을 확인하세요.');}
 finally{clearTimeout(timer);}
}
