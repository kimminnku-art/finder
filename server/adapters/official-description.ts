import verifiedCache from '../data/official-cache.json';
import {load} from 'cheerio/slim';
import {brandCatalog,productBrands} from '../../src/core/brands';
import {productEvidence,productQuery,type ProductContext} from '../../src/core/product-context';
import type {NaverEnv} from './naver';
import {naverMediaRequest} from './naver-media';
import {FetchError,publicHtml,safeFetch,robotsAllowed} from '../safe-fetch';
import {extractText,getDocumentProxy} from 'unpdf';
export type OfficialSource={title:string;model:string;description:string;sourceUrl:string;checkedAt:string;contentType:'html'|'pdf';retrieval?:'live'|'verified-cache';refreshError?:string;status:string;match?:ReturnType<typeof productEvidence>;accepted?:boolean};
export type OfficialDiscovery={sources:OfficialSource[];attempts:{url:string;status:string}[];queries:string[];warnings:string[];checkedAt:string;status:string};
const groupDomains:Record<string,string[]>={'Stone Island':['monclergroup.com']};
export function officialDomains(p?:ProductContext){return [...new Set((p?productBrands(p).flatMap(b=>[...(brandCatalog.find(x=>x.name===b.name)?.domains||[]),...(groupDomains[b.name]||[])]):[...brandCatalog.flatMap(b=>b.domains),...Object.values(groupDomains).flat()]))];}
export function officialUrl(value:string,allowed=officialDomains()){
 let u:URL;try{u=new URL(value);}catch{throw new FetchError('INVALID_URL','공식 상품 페이지의 HTTPS 주소를 입력하세요.');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||!allowed.includes(u.hostname.replace(/^www\./,'')))throw new FetchError('UNSUPPORTED_URL','참여 브랜드의 확인된 공식 도메인이 아닙니다.');
 u.hash='';return u;
}
export function parseOfficialDescription(html:string,url:string):OfficialSource{
 const $=load(html),items:any[]=[];function visit(v:any,depth=0){if(!v||typeof v!=='object'||depth>6)return;if(Array.isArray(v)){v.forEach(x=>visit(x,depth+1));return;}if(['Product','ProductGroup'].includes(v['@type']))items.push(v);if(v['@graph'])visit(v['@graph'],depth+1);}
 $('script[type="application/ld+json"]').each((_,el)=>{try{visit(JSON.parse($(el).text()));}catch{}});
 const clean=(v:unknown)=>typeof v==='string'?load(v.replace(/<br\s*\/?\s*>/gi,'\n')).text().replace(/[ \t]+/g,' ').trim():'';
 const p=items.find(p=>String(p.url||'').replace(/\/$/,'')===url.replace(/\/$/,''))||items.find(p=>p['@type']==='ProductGroup')||items[0];
 $('script,style,nav,header,footer,aside,[class*=recommend],[class*=related],[class*=cookie]').remove();
 let description=clean(p?.description)||$('[itemprop="description"],.product-description,.product__description,#product-description,.product-detail-description,.pdp-description').first().text().trim();
 if(!description){const scope=$('main,article,[role="main"]').first();description=scope.find('h1,h2,p,li').map((_,el)=>$(el).text().trim()).get().filter(t=>t.length>15).join('\n').slice(0,16000);}
 if(!description||description.length<15)throw new FetchError('NO_DESCRIPTION','공식 페이지에서 상품 설명 본문을 찾지 못했습니다.');
 return {title:clean(p?.name)||$('h1').first().text()||$('title').text(),model:clean(p?.mpn)||clean(p?.sku),description:description.slice(0,16000),sourceUrl:url,checkedAt:new Date().toISOString(),contentType:'html',retrieval:'live',status:'공식 페이지 본문 추출 · 동일 모델·색상 직접 확인 가능'};
}
async function officialPdf(url:string):Promise<OfficialSource>{
 const u=officialUrl(url);const robots=await safeFetch(u.origin+'/robots.txt',fetch,200000,officialUrl);if(!robotsAllowed(robots,u.pathname+u.search))throw new FetchError('ROBOTS_DENIED','공식 사이트에서 자동 조회를 허용하지 않습니다.');
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);let pdf:Awaited<ReturnType<typeof getDocumentProxy>>|undefined;
 try{let target=u;let response:Response|undefined;for(let i=0;i<3;i++){response=await fetch(target,{redirect:'manual',signal:ctrl.signal,headers:{'User-Agent':'ProductFinder/1.0',Accept:'application/pdf'}});if(response.status>=300&&response.status<400){await response.body?.cancel();const next=officialUrl(new URL(response.headers.get('location')||'',target).href);if(next.hostname.replace(/^www\./,'')!==u.hostname.replace(/^www\./,''))throw new FetchError('REDIRECT','다른 도메인의 PDF 이동은 지원하지 않습니다.');target=next;response=undefined;continue;}break;}
 if(!response?.ok)throw new FetchError('PDF_HTTP','공식 PDF 서버에서 응답을 받지 못했습니다.');if(!/application\/pdf/i.test(response.headers.get('content-type')||''))throw new FetchError('PDF_TYPE','PDF 응답이 아닙니다.');
 const reader=response.body?.getReader();if(!reader)throw new FetchError('PDF_EMPTY','빈 PDF입니다.');let size=0;const chunks:Uint8Array[]=[];try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>2500000)throw new FetchError('PDF_LIMIT','공식 PDF의 2.5MB 크기 제한을 초과했습니다.');chunks.push(r.value);}}finally{await reader.cancel();}
 const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}pdf=await getDocumentProxy(bytes,{maxImageSize:1000000,useSystemFonts:false,disableFontFace:true});if(pdf.numPages>12)throw new FetchError('PDF_LIMIT','12페이지를 초과하는 자료는 자동 처리하지 않습니다.');
 const result=await extractText(pdf,{mergePages:true});const text=result.text.slice(0,18000);if(text.trim().length<30)throw new FetchError('PDF_TEXT','텍스트가 없는 PDF입니다.');return {title:text.split('\n').filter(s=>s.trim()).slice(0,2).join(' ').slice(0,250),model:'',description:text,sourceUrl:url,checkedAt:new Date().toISOString(),contentType:'pdf',retrieval:'live',status:'브랜드 공식 PDF 본문 자동 추출'};
 }finally{clearTimeout(timer);await pdf?.loadingTask.destroy();}
}
export async function officialDescription(value:string,reader=(url:string)=>publicHtml(url,officialUrl)):Promise<OfficialSource>{const url=officialUrl(value).href;try{return /\.pdf(?:\?|$)/i.test(url)?await officialPdf(url):parseOfficialDescription(await reader(url),url);}catch(error){const previous=verifiedCache.find(source=>source.sourceUrl===url);if(!previous)throw error;return {...previous,contentType:previous.contentType as 'pdf',retrieval:'verified-cache',refreshError:(error as Error).message,status:'공식 원문 확인본 사용 · 실시간 재조회 제한'};}}

// Historical official publication locations, not cached product descriptions. Content is fetched and matched on every lookup.
const publicationIndex=[{brands:['New Balance','Stone Island'],terms:['574','ghost'],url:'https://www.monclergroup.com/v3/assets/blt61bda6b71f29a239/blt7deedb2baee83981/69bd2eb9e0c008cf778e6c17/EN_2025.09.16_Stone_Island_New_Balance_574_Ghost_Press_Release_WIP.pdf'}];
export async function discoverOfficial(p:ProductContext,env:NaverEnv,search=(q:string)=>naverMediaRequest('webkr',q,env),reader=officialDescription):Promise<OfficialDiscovery>{
 const domains=officialDomains(p),names=productBrands(p).map(b=>b.name),query=productQuery(p),warnings:string[]=[],attempts:OfficialDiscovery['attempts']=[];
 if(!names.length||(!p.model&&!p.name))throw new FetchError('QUERY','브랜드와 상품명을 먼저 분석하세요.');
 const primary=names.flatMap(n=>[brandCatalog.find(b=>b.name===n)?.domains[0],...(groupDomains[n]||[])]).filter((s):s is string=>!!s).slice(0,4);
 const queries=primary.map(domain=>query+' site:'+domain);const candidates:{url:string;label:string;priority:number}[]=[];
 const historical=publicationIndex.filter(entry=>entry.brands.every(n=>names.includes(n))&&entry.terms.every(t=>query.toLowerCase().includes(t)));
 for(const entry of historical)candidates.push({url:entry.url,label:'브랜드 공식 자료 색인',priority:100});
 if(names.includes('Salomon')&&/^ld\d{7}$/i.test(p.model))candidates.push({url:'https://salomon.co.kr/products/'+p.model.toLowerCase(),label:'공식 모델 경로',priority:100});
 const results=await Promise.allSettled(queries.map(search));results.forEach((r,i)=>{if(r.status==='rejected'){warnings.push('공식 검색: '+(r.reason as Error).message);return;}for(const item of r.value){try{const url=officialUrl(item.link,domains).href,ev=productEvidence(p,String(item.title||'')+' '+String(item.description||''));if(url.endsWith('/robots.txt'))continue;candidates.push({url,label:String(item.title||''),priority:(ev.modelMatched?20:0)+(ev.colorMatched?5:0)+(/\.pdf/i.test(url)?2:0)});}catch{}}});
 const unique=[...new Map(candidates.sort((a,b)=>b.priority-a.priority).map(c=>[c.url,c])).values()].slice(0,5),sources:OfficialSource[]=[];
 for(let start=0;start<unique.length;start+=3){const batch=await Promise.all(unique.slice(start,start+3).map(async c=>{try{const source=await reader(c.url),match=productEvidence(p,source.title+' '+source.model+' '+source.description),wrongSku=source.model&&/[a-z]/i.test(source.model)&&/\d/.test(source.model)&&/[a-z]/i.test(p.model)&&/\d/.test(p.model)&&source.model.toLowerCase()!==p.model.toLowerCase();const accepted=!wrongSku&&match.modelMatched&&(match.sku||match.allBrands)&&match.colorMatched;attempts.push({url:c.url,status:accepted?'공식 본문 추출 · 상품 정보 대조 완료':'본문 확인 · 모델/브랜드/색상 불일치 또는 근거 부족'});return {...source,match,accepted};}catch(e){attempts.push({url:c.url,status:(e as Error).message});return null;}}));sources.push(...batch.filter((s):s is NonNullable<typeof s>=>!!s));if(sources.some(s=>s.accepted))break;}
 return {sources,attempts,queries,warnings,checkedAt:new Date().toISOString(),status:sources.some(s=>s.accepted)?(sources.some(s=>s.accepted&&s.retrieval!=='verified-cache')?'공식 설명 자동 추출 완료':'공식 설명 연결 완료 · 최근 확인한 원문 사용'):unique.length?'공식 설명의 상품 일치를 확인하지 못했습니다.':'공식 상품 설명을 찾지 못했습니다.'};
}
