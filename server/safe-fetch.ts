export class FetchError extends Error{constructor(public code:string,message:string){super(message)}}
const hosts=new Set(['www.buyma.com','buyma.com','kream.co.kr','www.kream.co.kr','salomon.co.kr']);
export function validateUrl(input:string){
 let u:URL;try{u=new URL(input)}catch{throw new FetchError('INVALID_URL','올바른 HTTPS 상품 URL을 입력하세요.')}
 if(u.protocol!=='https:'||u.username||u.password||u.port||!hosts.has(u.hostname))throw new FetchError('UNSUPPORTED_URL','지원하는 HTTPS 공식 도메인만 요청할 수 있습니다.');
 if(!/^\/(?:item\/\d+\/?|products\/[a-zA-Z0-9-]+(?:\/reviews)?\/?|social\/(?:posts\/\d+|products\/\d+(?:\/details)?)\/?|search\/?|robots\.txt)$/.test(u.pathname))throw new FetchError('INVALID_PATH','상품 또는 검색 페이지 주소가 아닙니다.');
 u.hash='';return u;
}
export async function safeFetch(input:string,fetcher:typeof fetch=fetch,limit=1500000,validator=validateUrl){
 let u=validator(input);const origin=u.hostname.replace(/^www\./,'');
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),10000);
 try{for(let i=0;i<4;i++){
 const r=await fetcher(u,{redirect:'manual',signal:controller.signal,headers:{'User-Agent':'ProductFinder/1.0','Accept':'text/html,text/plain'}});
 if(r.status>=300&&r.status<400){await r.body?.cancel();const location=r.headers.get('location');if(!location)throw new FetchError('REDIRECT','잘못된 리다이렉트');u=validator(new URL(location,u).href);if(u.hostname.replace(/^www\./,'')!==origin)throw new FetchError('REDIRECT','다른 도메인으로의 이동을 차단했습니다.');continue;}
 if(!r.ok){await r.body?.cancel();throw new FetchError('HTTP_'+r.status,r.status===403||r.status===429?'접근 제한 또는 요청 제한입니다. 수동 입력을 이용하세요.':`외부 서버 응답 오류 (${r.status})`);}
 if(!/text\/(html|plain)|application\/xhtml/i.test(r.headers.get('content-type')||'')){await r.body?.cancel();throw new FetchError('CONTENT_TYPE','HTML 응답이 아닙니다.');}
 if(Number(r.headers.get('content-length'))>limit){await r.body?.cancel();throw new FetchError('TOO_LARGE','응답 크기 제한을 초과했습니다.');}
 const reader=r.body?.getReader();if(!reader)throw new FetchError('EMPTY','응답이 비어 있습니다.');
 const chunks:Uint8Array[]=[];let n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>limit)throw new FetchError('TOO_LARGE','응답 크기 제한을 초과했습니다.');chunks.push(value);}}finally{await reader.cancel();}
 const bytes=new Uint8Array(n);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}return new TextDecoder().decode(bytes);
 }throw new FetchError('REDIRECT_LIMIT','리다이렉트 횟수를 초과했습니다.');
 }catch(e){if(e instanceof FetchError)throw e;throw new FetchError(controller.signal.aborted?'TIMEOUT':'NETWORK',controller.signal.aborted?'외부 페이지 요청이 10초를 초과했습니다.':'외부 페이지 네트워크 연결에 실패했습니다.');}finally{clearTimeout(timer)}
}
// Longest matching REP rule. Robots permission is not a contractual license.
export function robotsAllowed(text:string,path:string){
 const groups:{agents:string[],rules:{allow:boolean,pattern:string}[]}[]=[];let group:{agents:string[],rules:{allow:boolean,pattern:string}[]}|null=null;let rulesStarted=false;
 for(const raw of text.split(/\r?\n/)){const line=raw.split('#')[0].trim();const j=line.indexOf(':');if(j<0)continue;const key=line.slice(0,j).toLowerCase(),value=line.slice(j+1).trim();if(key==='user-agent'){if(!group||rulesStarted){group={agents:[],rules:[]};groups.push(group);rulesStarted=false;}group.agents.push(value.toLowerCase());}else if(group&&(key==='allow'||key==='disallow')){rulesStarted=true;if(value)group.rules.push({allow:key==='allow',pattern:value});}}
 const specific=groups.filter(g=>g.agents.some(a=>a!=='*'&&'productfinder'.includes(a)));
 const chosen=specific.length?specific:groups.filter(g=>g.agents.includes('*'));
 const matched=chosen.flatMap(g=>g.rules).filter(r=>{const regex='^'+r.pattern.split('*').map(s=>s.replace(/[.+?^{}()|[\]\\]/g,'\\$&')).join('.*');try{return new RegExp(regex).test(path)}catch{return false}}).sort((a,b)=>b.pattern.length-a.pattern.length||Number(b.allow)-Number(a.allow));
 return matched[0]?.allow??true;
}
export async function publicHtml(url:string,validator=validateUrl){const u=validator(url);let robots:string;try{robots=await safeFetch(u.origin+'/robots.txt',fetch,200000,validator);}catch{throw new FetchError('ROBOTS_UNVERIFIED','사이트 접근 정책(robots.txt)을 확인하지 못해 자동 요청을 중단했습니다. 원본 링크 또는 수동 입력을 이용하세요.');}if(!robotsAllowed(robots,u.pathname+u.search))throw new FetchError('ROBOTS_DENIED','사이트 접근 정책에서 자동 조회를 허용하지 않습니다.');const html=await safeFetch(url,fetch,1500000,validator);if(/<title[^>]*>[^<]*(?:captcha|access denied|just a moment)/i.test(html))throw new FetchError('ACCESS_RESTRICTED','접근 제한 화면입니다. 우회하지 않고 수동 입력으로 전환합니다.');return html;}
